require("dotenv").config()
const express = require("express")
const path = require("path")
const { Cache } = require("./lib/cache")
const { getAllProviders, getProvider } = require("./lib/sp-registry")
const { getEndpoints, gqlFetch } = require("./lib/subgraph")
const {
  queryBetterStack, queryDealbot, validateHours, timeBucket, getDealbotMetrics,
  RECENT_TABLE, HISTORICAL_TABLE, COMMON_COLS, SUPPRESS_FILTER, CID_CONTACT_FILTER,
} = require("./lib/betterstack")

const app = express()
const PORT = parseInt(process.env.PORT, 10) || 3849
const cache = new Cache()

const BS_TTL = 5 * 60 * 1000
const DEALBOT_TTL = 5 * 60 * 1000
const SUBGRAPH_TTL = 5 * 60 * 1000

function shouldRefresh(req) { return req.query.refresh === "1" }
function getCached(req, key) { return shouldRefresh(req) ? null : cache.get(key) }
function parseNetwork(req) { return req.query.network === "calibration" ? "calibration" : "mainnet" }

app.use(express.static(path.join(__dirname, "public")))

// --- Dealbot delta SQL pattern (from pdp-sp-dashboard) ---

function bulkDeltaSql(metricName, checkType, checkTypeFilter, hours, metricsTable, networkFilter, groupByDay) {
  const ctFilter = checkTypeFilter
    ? `AND JSONExtract(tags, 'checkType', 'Nullable(String)') = '${checkTypeFilter}'`
    : ""
  const dayBucket = groupByDay === "day"
    ? "toDate(dt) AS period"
    : groupByDay === "week"
    ? "toStartOfWeek(dt, 1) AS period"
    : ""

  if (dayBucket) {
    return `
      WITH raw AS (
        SELECT toStartOfFiveMinutes(dt) AS time, ${dayBucket},
          JSONExtract(tags, 'providerId', 'Nullable(String)') AS providerId,
          if(startsWith(JSONExtract(tags, 'value', 'Nullable(String)'), 'failure'), 'failure',
            JSONExtract(tags, 'value', 'Nullable(String)')) AS status,
          avgMerge(value_avg) AS inner_value
        FROM ${metricsTable}
        WHERE name = '${metricName}'
          AND dt > now() - INTERVAL ${hours} HOUR
          AND JSONExtract(tags, 'value', 'Nullable(String)') != 'pending'
          ${networkFilter}
          ${ctFilter}
        GROUP BY time, period, providerId, status, series_id
      ),
      series_values AS (
        SELECT time, period, providerId, status, sum(inner_value) AS value
        FROM raw GROUP BY time, period, providerId, status
      ),
      series_deltas AS (
        SELECT period, providerId, status,
          if(isNull(prev_value), 0, greatest(value - prev_value, 0)) AS delta
        FROM (
          SELECT time, period, providerId, status, value,
            lagInFrame(value) OVER (PARTITION BY providerId, status ORDER BY time) AS prev_value
          FROM series_values
        )
      )
      SELECT period, providerId, '${checkType}' AS checkType, status AS value, toUInt64(round(sum(delta))) AS cnt
      FROM series_deltas
      GROUP BY period, providerId, status
      FORMAT JSONEachRow`
  }

  // No time bucketing — aggregate total
  return `
    WITH raw AS (
      SELECT toStartOfFiveMinutes(dt) AS time,
        JSONExtract(tags, 'providerId', 'Nullable(String)') AS providerId,
        if(startsWith(JSONExtract(tags, 'value', 'Nullable(String)'), 'failure'), 'failure',
          JSONExtract(tags, 'value', 'Nullable(String)')) AS status,
        avgMerge(value_avg) AS inner_value
      FROM ${metricsTable}
      WHERE name = '${metricName}'
        AND dt > now() - INTERVAL ${hours} HOUR
        AND JSONExtract(tags, 'value', 'Nullable(String)') != 'pending'
        ${networkFilter}
        ${ctFilter}
      GROUP BY time, providerId, status, series_id
    ),
    series_values AS (
      SELECT time, providerId, status, sum(inner_value) AS value
      FROM raw GROUP BY time, providerId, status
    ),
    series_deltas AS (
      SELECT providerId, status,
        if(isNull(prev_value), 0, greatest(value - prev_value, 0)) AS delta
      FROM (
        SELECT time, providerId, status, value,
          lagInFrame(value) OVER (PARTITION BY providerId, status ORDER BY time) AS prev_value
        FROM series_values
      )
    )
    SELECT providerId, '${checkType}' AS checkType, status AS value, toUInt64(round(sum(delta))) AS cnt
    FROM series_deltas
    GROUP BY providerId, status
    FORMAT JSONEachRow`
}

// --- API Routes ---

// Shared 72h data loader — one pair of Better Stack queries serves summary, SLA, and performance
async function load72hData(network, refresh) {
  const cacheKey = `72h:${network}`
  if (!refresh) {
    const cached = cache.get(cacheKey)
    if (cached) return cached
  }

  const DEALBOT_METRICS = getDealbotMetrics(network)
  const networkFilter = network === "mainnet"
    ? "AND JSONExtract(tags, 'network', 'Nullable(String)') = 'mainnet'" : ""

  const [storageRows, retrievalRows, statusRows, providers] = await Promise.all([
    queryDealbot(bulkDeltaSql("dataStorageStatus", "dataStorage", null, 72, DEALBOT_METRICS, networkFilter, null)),
    queryDealbot(bulkDeltaSql("retrievalStatus", "retrieval", "retrieval", 72, DEALBOT_METRICS, networkFilter, null)),
    queryDealbot(`
      SELECT
        JSONExtract(tags, 'providerId', 'Nullable(String)') AS providerId,
        argMax(JSONExtract(tags, 'providerStatus', 'Nullable(String)'), dt) AS providerStatus
      FROM ${DEALBOT_METRICS}
      WHERE name = 'dataStorageStatus'
        AND dt > now() - INTERVAL 1 DAY
        AND JSONExtract(tags, 'providerId', 'Nullable(String)') IS NOT NULL
        AND JSONExtract(tags, 'providerName', 'Nullable(String)') IS NOT NULL
        AND JSONExtract(tags, 'providerName', 'Nullable(String)') != ''
        ${networkFilter}
      GROUP BY providerId
      FORMAT JSONEachRow`),
    getAllProviders(network),
  ])

  // Build per-provider performance
  const byProvider = {}
  for (var r of [...storageRows, ...retrievalRows]) {
    if (!byProvider[r.providerId]) byProvider[r.providerId] = { ds: 0, dsOk: 0, rt: 0, rtOk: 0 }
    if (r.checkType === "dataStorage") {
      byProvider[r.providerId].ds += r.cnt
      if (r.value === "success") byProvider[r.providerId].dsOk += r.cnt
    } else {
      byProvider[r.providerId].rt += r.cnt
      if (r.value === "success") byProvider[r.providerId].rtOk += r.cnt
    }
  }

  const statusMap = {}
  for (var s of statusRows) statusMap[s.providerId] = s.providerStatus

  // Summary — exclude inactive SPs (0 successes across both deals and retrievals)
  var totalDeals = 0, successDeals = 0, totalRetrievals = 0, successRetrievals = 0
  for (var pid in byProvider) {
    var p = byProvider[pid]
    if (p.dsOk === 0 && p.rtOk === 0) continue
    totalDeals += p.ds; successDeals += p.dsOk
    totalRetrievals += p.rt; successRetrievals += p.rtOk
  }

  const summary = {
    activeSPs: Object.values(byProvider).filter(function(p) { return p.dsOk > 0 || p.rtOk > 0 }).length,
    totalDeals: totalDeals,
    dealSuccessRate: totalDeals > 0 ? Math.round(1000 * successDeals / totalDeals) / 10 : 0,
    retrievalSuccessRate: totalRetrievals > 0 ? Math.round(1000 * successRetrievals / totalRetrievals) / 10 : 0,
  }

  // SLA per provider
  const sla = providers.map(function(prov) {
    var pid = String(prov.id)
    var perf = byProvider[pid] || { ds: 0, dsOk: 0, rt: 0, rtOk: 0 }
    var dsPct = perf.ds > 0 ? perf.dsOk / perf.ds * 100 : null
    var rtPct = perf.rt > 0 ? perf.rtOk / perf.rt * 100 : null
    var dealPass = dsPct !== null && dsPct >= 97 && perf.ds >= 200
    var retPass = rtPct !== null && rtPct >= 97 && perf.rt >= 200
    return {
      id: prov.id, name: prov.name, category: prov.category,
      providerStatus: statusMap[pid] || "unknown",
      dealPct: dsPct !== null ? Math.round(dsPct * 10) / 10 : null,
      dealSamples: perf.ds, dealPass: dealPass,
      retrievalPct: rtPct !== null ? Math.round(rtPct * 10) / 10 : null,
      retrievalSamples: perf.rt, retrievalPass: retPass,
      allPass: dealPass && retPass,
    }
  }).sort(function(a, b) {
    if (a.allPass !== b.allPass) return a.allPass ? -1 : 1
    return ((b.dealPct || 0) + (b.retrievalPct || 0)) - ((a.dealPct || 0) + (a.retrievalPct || 0))
  })

  const result = { providers, summary, sla }
  cache.set(cacheKey, result, DEALBOT_TTL)
  return result
}

// GET /api/providers
app.get("/api/providers", async (req, res) => {
  try {
    const data = await load72hData(parseNetwork(req), shouldRefresh(req))
    res.json(data.providers)
  } catch (err) { console.error("providers error:", err.message); res.status(500).json({ error: err.message }) }
})

// GET /api/summary
app.get("/api/summary", async (req, res) => {
  try {
    const data = await load72hData(parseNetwork(req), shouldRefresh(req))
    res.json(data.summary)
  } catch (err) { console.error("summary error:", err.message); res.status(500).json({ error: err.message }) }
})

// GET /api/sla
app.get("/api/sla", async (req, res) => {
  try {
    const data = await load72hData(parseNetwork(req), shouldRefresh(req))
    res.json(data.sla)
  } catch (err) { console.error("sla error:", err.message); res.status(500).json({ error: err.message }) }
})

// GET /api/daily-scores — per-SP per-day scores for last 7 days
app.get("/api/daily-scores", async (req, res) => {
  const network = parseNetwork(req)
  const cacheKey = `daily-scores:${network}`
  const cached = getCached(req, cacheKey)
  if (cached) return res.json(cached)

  const DEALBOT_METRICS = getDealbotMetrics(network)
  const networkFilter = network === "mainnet"
    ? "AND JSONExtract(tags, 'network', 'Nullable(String)') = 'mainnet'" : ""

  try {
    const [storageRows, retrievalRows] = await Promise.all([
      queryDealbot(bulkDeltaSql("dataStorageStatus", "dataStorage", null, 168, DEALBOT_METRICS, networkFilter, "day")),
      queryDealbot(bulkDeltaSql("retrievalStatus", "retrieval", "retrieval", 168, DEALBOT_METRICS, networkFilter, "day")),
    ])

    const byKey = {}
    for (var r of [...storageRows, ...retrievalRows]) {
      var key = r.period + ":" + r.providerId
      if (!byKey[key]) byKey[key] = { period: r.period, providerId: r.providerId, ds: 0, dsOk: 0, rt: 0, rtOk: 0 }
      if (r.checkType === "dataStorage") {
        byKey[key].ds += r.cnt
        if (r.value === "success") byKey[key].dsOk += r.cnt
      } else {
        byKey[key].rt += r.cnt
        if (r.value === "success") byKey[key].rtOk += r.cnt
      }
    }

    const result = Object.values(byKey).map(function(d) {
      var total = d.ds + d.rt
      var success = d.dsOk + d.rtOk
      return {
        day: d.period, providerId: d.providerId,
        totalDeals: d.ds, successDeals: d.dsOk,
        totalRetrievals: d.rt, successRetrievals: d.rtOk,
        dealPct: d.ds > 0 ? Math.round(1000 * d.dsOk / d.ds) / 10 : null,
        retrievalPct: d.rt > 0 ? Math.round(1000 * d.rtOk / d.rt) / 10 : null,
        overallScore: total > 0 ? Math.round(1000 * success / total) / 10 : 0,
      }
    })

    cache.set(cacheKey, result, DEALBOT_TTL)
    res.json(result)
  } catch (err) {
    console.error("daily-scores error:", err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /api/weekly-scores — per-SP per-week scores
app.get("/api/weekly-scores", async (req, res) => {
  const network = parseNetwork(req)
  const cacheKey = `weekly-scores:${network}`
  const cached = getCached(req, cacheKey)
  if (cached) return res.json(cached)

  const DEALBOT_METRICS = getDealbotMetrics(network)
  const networkFilter = network === "mainnet"
    ? "AND JSONExtract(tags, 'network', 'Nullable(String)') = 'mainnet'" : ""
  const hours = 12 * 7 * 24

  try {
    const [storageRows, retrievalRows] = await Promise.all([
      queryDealbot(bulkDeltaSql("dataStorageStatus", "dataStorage", null, hours, DEALBOT_METRICS, networkFilter, "week")),
      queryDealbot(bulkDeltaSql("retrievalStatus", "retrieval", "retrieval", hours, DEALBOT_METRICS, networkFilter, "week")),
    ])

    const byKey = {}
    for (var r of [...storageRows, ...retrievalRows]) {
      var key = r.period + ":" + r.providerId
      if (!byKey[key]) byKey[key] = { period: r.period, providerId: r.providerId, ds: 0, dsOk: 0, rt: 0, rtOk: 0 }
      if (r.checkType === "dataStorage") {
        byKey[key].ds += r.cnt
        if (r.value === "success") byKey[key].dsOk += r.cnt
      } else {
        byKey[key].rt += r.cnt
        if (r.value === "success") byKey[key].rtOk += r.cnt
      }
    }

    const result = Object.values(byKey).map(function(d) {
      var total = d.ds + d.rt
      var success = d.dsOk + d.rtOk
      return {
        week: d.period, providerId: d.providerId,
        totalDeals: d.ds, successDeals: d.dsOk,
        totalRetrievals: d.rt, successRetrievals: d.rtOk,
        dealPct: d.ds > 0 ? Math.round(1000 * d.dsOk / d.ds) / 10 : null,
        retrievalPct: d.rt > 0 ? Math.round(1000 * d.rtOk / d.rt) / 10 : null,
        overallScore: total > 0 ? Math.round(1000 * success / total) / 10 : 0,
      }
    })

    cache.set(cacheKey, result, DEALBOT_TTL)
    res.json(result)
  } catch (err) {
    console.error("weekly-scores error:", err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /api/weekly-errors — weekly error/warn counts from SP logs (pdp-warp-speed)
app.get("/api/weekly-errors", async (req, res) => {
  const cacheKey = `weekly-errors`
  const cached = getCached(req, cacheKey)
  if (cached) return res.json(cached)

  try {
    const sql = `
      SELECT
        toStartOfWeek(dt, 1) AS period,
        count(*) AS errors
      FROM (
        SELECT ${COMMON_COLS} FROM ${RECENT_TABLE}
        WHERE dt > now() - INTERVAL 4032 HOUR
          AND JSONExtract(raw, 'level', 'Nullable(String)') IN ('error', 'warn')
          ${SUPPRESS_FILTER}
        UNION ALL
        SELECT ${COMMON_COLS} FROM ${HISTORICAL_TABLE}
        WHERE _row_type = 1
          AND dt > now() - INTERVAL 4032 HOUR
          AND JSONExtract(raw, 'level', 'Nullable(String)') IN ('error', 'warn')
          ${SUPPRESS_FILTER}
      )
      GROUP BY period
      ORDER BY period
      FORMAT JSONEachRow`

    const rows = await queryBetterStack(sql)
    cache.set(cacheKey, rows, BS_TTL)
    res.json(rows)
  } catch (err) {
    console.error("weekly-errors error:", err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /api/top-errors — top error messages from SP logs, grouped by normalized pattern
app.get("/api/top-errors", async (req, res) => {
  const cacheKey = `top-errors`
  const cached = getCached(req, cacheKey)
  if (cached) return res.json(cached)

  try {
    // Normalize messages: strip hex values, CIDs, piece numbers, addresses
    // to group similar errors together
    const sql = `
      SELECT
        CASE WHEN ${CID_CONTACT_FILTER} THEN 'cid.contact'
             ELSE JSONExtract(raw, 'level', 'Nullable(String)') END AS errorType,
        replaceRegexpAll(
          replaceRegexpAll(
            replaceRegexpAll(
              replaceRegexpAll(
                JSONExtract(raw, 'msg', 'Nullable(String)'),
                'baga6ea4seaq[a-z0-9]+', 'baga6ea4seaq...'
              ),
              '0x[0-9a-fA-F]{8,}', '0x...'
            ),
            'f0[0-9]{4,}', 'f0...'
          ),
          'piece [0-9]+', 'piece N'
        ) AS errorMessage,
        JSONExtract(raw, 'logger', 'Nullable(String)') AS logger,
        count(*) AS cnt,
        max(dt) AS last_seen
      FROM (
        SELECT ${COMMON_COLS} FROM ${RECENT_TABLE}
        WHERE dt > now() - INTERVAL 168 HOUR
          AND JSONExtract(raw, 'level', 'Nullable(String)') IN ('error', 'warn')
          ${SUPPRESS_FILTER}
        UNION ALL
        SELECT ${COMMON_COLS} FROM ${HISTORICAL_TABLE}
        WHERE _row_type = 1
          AND dt > now() - INTERVAL 168 HOUR
          AND JSONExtract(raw, 'level', 'Nullable(String)') IN ('error', 'warn')
          ${SUPPRESS_FILTER}
      )
      GROUP BY errorType, errorMessage, logger
      ORDER BY cnt DESC
      LIMIT 20
      FORMAT JSONEachRow`

    const rows = await queryBetterStack(sql)
    cache.set(cacheKey, rows, BS_TTL)
    res.json(rows)
  } catch (err) {
    console.error("top-errors error:", err.message)
    res.status(500).json({ error: err.message })
  }
})

// GET /api/health — data source connection status (all checks in parallel)
app.get("/api/health", async (req, res) => {
  async function check(fn) {
    const start = Date.now()
    try {
      await fn()
      return { status: "connected", latencyMs: Date.now() - start }
    } catch (err) {
      return { status: "error", error: err.message }
    }
  }

  const [spLogs, dealbotMetrics, pdpScanMainnet, pdpScanCalibration, filecoinPayMainnet, filecoinPayCalibration] = await Promise.all([
    check(() => queryBetterStack(`SELECT 1 FORMAT JSONEachRow`)),
    check(() => queryDealbot(`SELECT 1 FORMAT JSONEachRow`)),
    check(() => gqlFetch(getEndpoints("mainnet").pdpScan, `{ networkMetrics(first:1) { totalProviders } }`)),
    check(() => gqlFetch(getEndpoints("calibration").pdpScan, `{ networkMetrics(first:1) { totalProviders } }`)),
    check(() => gqlFetch(getEndpoints("mainnet").filecoinPay, `{ paymentsMetrics(first:1) { id } }`)),
    check(() => gqlFetch(getEndpoints("calibration").filecoinPay, `{ paymentsMetrics(first:1) { id } }`)),
  ])

  res.json({ spLogs, dealbotMetrics, pdpScanMainnet, pdpScanCalibration, filecoinPayMainnet, filecoinPayCalibration })
})

// GET /api/refresh — trigger background prewarm (cache stays live until overwritten)
app.get("/api/refresh", (req, res) => {
  // Don't clear cache — stale data served while prewarm refreshes entries
  Promise.all([
    prewarm("mainnet"),
    prewarm("calibration"),
  ])
  res.json({ status: "refreshing" })
})

// --- Prewarm ---

async function prewarm(network) {
  const base = `http://localhost:${PORT}`
  const endpoints = [
    `/api/providers?network=${network}`,
    `/api/summary?network=${network}`,
    `/api/sla?network=${network}`,
    `/api/daily-scores?network=${network}`,
    `/api/weekly-scores?network=${network}`,
    `/api/top-errors`,
    `/api/health`,
  ]
  var failed = []
  for (const ep of endpoints) {
    try {
      const res = await fetch(`${base}${ep}`, { signal: AbortSignal.timeout(60000) })
      if (!res.ok) failed.push(ep)
    } catch { failed.push(ep) }
  }
  // Retry failed endpoints once
  for (const ep of failed) {
    try {
      await fetch(`${base}${ep}`, { signal: AbortSignal.timeout(60000) })
    } catch {}
  }
  if (failed.length > 0) console.log(`Prewarm ${network}: done (${failed.length} retried)`)
  else console.log(`Prewarm ${network}: done`)
}

function startPrewarm() {
  setTimeout(() => {
    // Prewarm both networks in parallel
    Promise.all([prewarm("mainnet"), prewarm("calibration")])
  }, 2000)
  const interval = setInterval(() => {
    Promise.all([prewarm("mainnet"), prewarm("calibration")])
  }, 5 * 60 * 1000)
  interval.unref()
}

// --- Start ---
startPrewarm()
app.listen(PORT, "0.0.0.0", () => {
  console.log(`PDP Main Dashboard running on http://0.0.0.0:${PORT}`)
})
