// SP Registry — discovers providers dynamically from Better Stack dealbot metrics
// Endorsement/approval categories set manually in categories.js

const { queryDealbot, getDealbotMetrics } = require("./betterstack")
const { categorize } = require("./categories")

// Simple in-memory cache (disk persistence handled by server.js cache for load72hData)
var registryCache = {}
var registryExpires = {}
const REGISTRY_TTL = 5 * 60 * 1000

async function getAllProviders(network) {
  var now = Date.now()
  if (registryCache[network] && registryExpires[network] > now) {
    return registryCache[network]
  }

  const DEALBOT_METRICS = getDealbotMetrics(network)
  const networkFilter = network === "mainnet"
    ? "AND JSONExtract(tags, 'network', 'Nullable(String)') = 'mainnet'"
    : ""

  const sql = `
    SELECT
      JSONExtract(tags, 'providerId', 'Nullable(String)') AS providerId,
      argMax(JSONExtract(tags, 'providerName', 'Nullable(String)'), dt) AS providerName
    FROM ${DEALBOT_METRICS}
    WHERE name = 'dataStorageStatus'
      AND dt > now() - INTERVAL 30 DAY
      AND JSONExtract(tags, 'providerId', 'Nullable(String)') IS NOT NULL
      AND JSONExtract(tags, 'providerId', 'Nullable(String)') != 'unknown'
      AND JSONExtract(tags, 'providerName', 'Nullable(String)') IS NOT NULL
      AND JSONExtract(tags, 'providerName', 'Nullable(String)') != ''
      ${networkFilter}
    GROUP BY providerId
    ORDER BY toUInt32OrZero(providerId)
    FORMAT JSONEachRow`

  const rows = await queryDealbot(sql)

  const providers = rows.map(function(r) {
    var id = Number(r.providerId)
    return {
      id: id,
      name: r.providerName || ("Provider " + id),
      category: categorize(id, network),
      network: network,
    }
  })

  registryCache[network] = providers
  registryExpires[network] = now + REGISTRY_TTL
  return providers
}

function getProvider(id, providers) {
  var n = Number(id)
  return providers.find(function(p) { return p.id === n }) || null
}

module.exports = { getAllProviders, getProvider }
