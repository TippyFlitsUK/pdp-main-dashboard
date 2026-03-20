// Network Metrics — replicates ws-metrics Calibration/Mainnet pages
// Summary cards, SP performance cards, daily/weekly charts and tables

async function loadNetworkMetrics() {
  var container = document.getElementById("network-content")
  container.innerHTML = '<div class="loading">Loading ' + selectedNetwork + ' metrics</div>'

  try {
    // All queries in parallel for maximum speed
    var otherNet = selectedNetwork === "mainnet" ? "calibration" : "mainnet"
    var otherRefresh = forceRefresh ? "&refresh=1" : ""
    var [summary, sla, slaOther, providers, dailyScores, weeklyScores, topErrors] = await Promise.all([
      fetchJSON(apiUrl("/api/summary")).catch(function() { return { activeSPs: 0, totalDeals: 0, dealSuccessRate: 0, retrievalSuccessRate: 0 } }),
      fetchJSON(apiUrl("/api/sla")).catch(function() { return [] }),
      fetchJSON("/api/sla?network=" + otherNet + otherRefresh).catch(function() { return [] }),
      fetchJSON(apiUrl("/api/providers")).catch(function() { return [] }),
      fetchJSON(apiUrl("/api/daily-scores")).catch(function() { return [] }),
      fetchJSON(apiUrl("/api/weekly-scores")).catch(function() { return [] }),
      fetchJSON(apiUrl("/api/top-errors")).catch(function() { return [] }),
    ])

    if (providers.length === 0 && sla.length === 0) {
      container.innerHTML = '<div class="error-banner">Data sources temporarily unavailable. Retrying on next refresh cycle.</div>'
      return
    }

    renderNetworkPage(container, summary, sla, slaOther, providers, dailyScores, weeklyScores, topErrors)
  } catch (err) {
    container.innerHTML = '<div class="error-banner">Failed to load: ' + escapeHtml(err.message) + '</div>'
  }
}

function renderNetworkPage(container, summary, sla, slaOther, providers, dailyScores, weeklyScores, topErrors) {
  var networkLabel = selectedNetwork === "mainnet" ? "Mainnet" : "Calibration"
  var providerMap = {}
  for (var i = 0; i < providers.length; i++) providerMap[providers[i].id] = providers[i]

  var html = ''

  // Header
  html += '<div style="margin-bottom:24px">'
  html += '<h2 style="font-size:22px;font-weight:600;letter-spacing:-0.02em;margin-bottom:4px">' + networkLabel + ' Network Metrics</h2>'
  html += '<span style="font-size:13px;color:var(--text-muted)">Storage Provider performance across ' + networkLabel.toLowerCase() + ' sources</span>'
  html += '</div>'

  // 1. Summary cards
  var passCount = 0, failCount = 0, inactiveCount = 0
  for (var sc = 0; sc < sla.length; sc++) {
    var sp = sla[sc]
    var dealZ = sp.dealPct === null || sp.dealPct === 0
    var retZ = sp.retrievalPct === null || sp.retrievalPct === 0
    if (sp.allPass) passCount++
    else if (dealZ && retZ) inactiveCount++
    else failCount++
  }
  var slaHtml = '<span style="color:var(--green)">' + passCount + '</span> / <span style="color:var(--red)">' + failCount + '</span> / <span style="color:var(--text-muted)">' + inactiveCount + '</span>'

  html += '<div class="panel" style="padding:24px">'
  html += summaryGrid([
    { label: "Active SPs (72h)", value: formatNum(summary.activeSPs) },
    { label: "SLA (Pass/Fail/Inactive)", value: slaHtml },
    { label: "Total Deals (72h)", value: formatNum(summary.totalDeals) },
    { label: "Deal Success (72h)", value: formatPct(summary.dealSuccessRate) },
    { label: "Retrieval Success (72h)", value: formatPct(summary.retrievalSuccessRate) },
  ])
  html += '</div>'

  // 2. SLA Compliance (72h) Cards
  html += '<div class="panel" style="padding:24px">'
  html += '<div class="detail-header"><h3>SLA Compliance (72h)</h3>'
  html += '<label class="toggle-label">'
  html += '<span style="font-size:12px;color:var(--text-muted)">Hide inactive</span>'
  html += '<input type="checkbox" id="hide-inactive-toggle" checked>'
  html += '<span class="toggle-slider"></span>'
  html += '</label></div>'
  html += '<div class="sla-cards" id="sla-cards-container">'
  for (var si = 0; si < sla.length; si++) {
    html += renderSLACard(sla[si])
  }
  html += '</div>'
  html += '</div>'

  // 3. WBR Summary Matrix (both networks)
  var currentSla = selectedNetwork === "mainnet" ? { mainnet: sla, calibration: slaOther } : { calibration: sla, mainnet: slaOther }
  html += renderWBRMatrix(currentSla)

  // 4. Last 7 Days SP Scores Chart
  html += '<div class="panel">'
  html += '<h3>Last 7 Days SP Scores</h3>'
  html += '<div style="font-size:11px;color:var(--text-muted);margin-bottom:12px">Score = 100 x (Successful Deals + Successful Retrievals) / (Total Deals + Total Retrievals)</div>'
  html += '<div class="chart-tabs" id="daily-chart-tabs">'
  html += '<button class="chart-tab active" data-mode="overall">Overall</button>'
  html += '<button class="chart-tab" data-mode="deals">Deals</button>'
  html += '<button class="chart-tab" data-mode="retrievals">Retrievals</button>'
  html += '</div>'
  html += '<div class="chart-container"><canvas id="daily-scores-chart"></canvas></div>'
  html += '</div>'

  // 5. Last 7 Days Scores by SP Table
  html += '<div class="panel">'
  html += '<h3>Last 7 Days Scores by SP</h3>'
  html += '<div id="daily-scores-table-container"></div>'
  html += '</div>'

  // 6. Weekly SP Scores Chart
  html += '<div class="panel">'
  html += '<h3>Weekly SP Scores</h3>'
  html += '<div style="font-size:11px;color:var(--text-muted);margin-bottom:12px">Score = 100 x (Successful Deals + Successful Retrievals) / (Total Deals + Total Retrievals)</div>'
  html += '<div class="chart-tabs" id="weekly-chart-tabs">'
  html += '<button class="chart-tab active" data-mode="overall">Overall</button>'
  html += '<button class="chart-tab" data-mode="deals">Deals</button>'
  html += '<button class="chart-tab" data-mode="retrievals">Retrievals</button>'
  html += '</div>'
  html += '<div class="chart-container"><canvas id="weekly-scores-chart"></canvas></div>'
  html += '</div>'

  // 7. Weekly Scores by SP Table

  html += '<div class="panel">'
  html += '<h3>Weekly Scores by SP</h3>'
  html += '<div id="weekly-scores-table-container"></div>'
  html += '</div>'

  // 8. Top Errors
  if (topErrors.length > 0) {
    html += '<div class="panel">'
    html += '<h3>Top Errors (7 Days)</h3>'
    html += '<div class="table-scroll"><table id="top-errors-table"><thead><tr>'
    html += '<th>Level</th><th>Logger</th><th style="text-align:left">Message</th><th class="sortable" data-col="cnt">Count</th>'
    html += '</tr></thead><tbody>'
    for (var ei = 0; ei < topErrors.length; ei++) {
      var e = topErrors[ei]
      var levelCls = e.errorType === "error" ? "level-error" : e.errorType === "warn" ? "level-warn" : e.errorType === "cid.contact" ? "level-info" : ""
      html += '<tr data-cnt="' + e.cnt + '">'
      html += '<td class="' + levelCls + '">' + escapeHtml(e.errorType) + '</td>'
      html += '<td>' + escapeHtml(e.logger || '') + '</td>'
      html += '<td style="text-align:left;white-space:normal;max-width:600px">' + escapeHtml(e.errorMessage || '') + '</td>'
      html += '<td>' + formatNum(e.cnt) + '</td>'
      html += '</tr>'
    }
    html += '</tbody></table></div></div>'
  }

  container.innerHTML = html

  // Wire chart tab clicks
  wireChartTabs("daily-chart-tabs", "daily-scores-chart", dailyScores, providerMap, "day")
  wireChartTabs("weekly-chart-tabs", "weekly-scores-chart", weeklyScores, providerMap, "week")

  // Draw initial charts
  drawScoresChart("daily-scores-chart", dailyScores, providerMap, "day", "overall")
  drawScoresChart("weekly-scores-chart", weeklyScores, providerMap, "week", "overall")

  // Render pivot tables
  renderScoresTable("daily-scores-table-container", dailyScores, providerMap, "day")
  renderScoresTable("weekly-scores-table-container", weeklyScores, providerMap, "week")

  // Wire sortable
  wireSortable("top-errors-table")

  // Wire inactive toggle -- hide nodata cards by default
  var inactiveToggle = document.getElementById("hide-inactive-toggle")
  if (inactiveToggle) {
    function applyInactiveFilter() {
      var hide = inactiveToggle.checked
      document.querySelectorAll(".sla-card-nodata").forEach(function(card) {
        card.style.display = hide ? "none" : ""
      })
    }
    inactiveToggle.addEventListener("change", applyInactiveFilter)
    applyInactiveFilter()
  }

  // Wire SP card clicks
  container.querySelectorAll(".sp-perf-card, .sla-card").forEach(function(card) {
    card.addEventListener("click", function() {
      var spid = card.dataset.spid
      if (spid) navigate("#sp/" + spid)
    })
  })
}

// Compute last 7 days aggregated scores per SP
function computeLast7DaysSPScores(dailyScores, providerMap) {
  var bySP = {}
  var days = new Set()
  for (var i = 0; i < dailyScores.length; i++) {
    var d = dailyScores[i]
    days.add(d.day)
    if (!bySP[d.providerId]) bySP[d.providerId] = { ds: 0, dsOk: 0, rt: 0, rtOk: 0 }
    bySP[d.providerId].ds += d.totalDeals
    bySP[d.providerId].dsOk += d.successDeals
    bySP[d.providerId].rt += d.totalRetrievals
    bySP[d.providerId].rtOk += d.successRetrievals
  }

  var sortedDays = Array.from(days).sort()
  var dateRange = sortedDays.length > 0 ? sortedDays[0] + " to " + sortedDays[sortedDays.length - 1] : ""

  var cards = []
  for (var pid in bySP) {
    var s = bySP[pid]
    var total = s.ds + s.rt
    var success = s.dsOk + s.rtOk
    var overall = total > 0 ? Math.round(success / total * 100) : 0
    var dealPct = s.ds > 0 ? Math.round(s.dsOk / s.ds * 100) : 0
    var retPct = s.rt > 0 ? Math.round(s.rtOk / s.rt * 100) : 0
    var prov = providerMap[pid]
    cards.push({
      id: Number(pid),
      name: prov ? prov.name : ("Provider " + pid),
      overall: overall,
      dealPct: dealPct,
      retPct: retPct,
      totalDeals: s.ds,
    })
  }

  cards.sort(function(a, b) { return b.overall - a.overall })
  return { cards: cards, dateRange: dateRange }
}

// WBR Summary Matrix — pass/fail by category across both networks
function renderWBRMatrix(data) {
  var categories = ["Endorsed", "Approved", "Pending", "Other"]
  var catLabels = ["Endorsed", "Approved", "Pending", "Others"]
  var networks = ["Calibration", "Mainnet"]
  var networkKeys = ["calibration", "mainnet"]

  function countByCategory(slaData) {
    var result = {}
    for (var ci = 0; ci < categories.length; ci++) {
      result[categories[ci]] = { pass: 0, fail: 0 }
    }
    for (var i = 0; i < slaData.length; i++) {
      var sp = slaData[i]
      var cat = sp.category || "Other"
      if (!result[cat]) result[cat] = { pass: 0, fail: 0 }
      var dealZ = sp.dealPct === null || sp.dealPct === 0
      var retZ = sp.retrievalPct === null || sp.retrievalPct === 0
      var inactive = dealZ && retZ
      if (sp.allPass) result[cat].pass++
      else if (!inactive) result[cat].fail++
    }
    return result
  }

  var counts = {}
  for (var ni = 0; ni < networkKeys.length; ni++) {
    counts[networkKeys[ni]] = countByCategory(data[networkKeys[ni]] || [])
  }

  var html = '<div class="panel" style="padding:24px">'
  html += '<h3>WBR Status Summary</h3>'
  html += '<div class="table-scroll"><table class="wbr-matrix">'

  // Header
  html += '<thead><tr><th style="border-right:2px solid var(--border)"></th>'
  html += '<th colspan="4" style="text-align:center;color:var(--green);border-right:2px solid var(--border)">Meeting Criteria</th>'
  html += '<th colspan="4" style="text-align:center;color:var(--red)">Not Meeting Criteria</th>'
  html += '</tr><tr><th style="border-right:2px solid var(--border)"></th>'
  for (var h = 0; h < 2; h++) {
    for (var ci2 = 0; ci2 < catLabels.length; ci2++) {
      var lastInGroup = ci2 === catLabels.length - 1 && h === 0
      html += '<th style="font-size:10px;white-space:nowrap' + (lastInGroup ? ';border-right:2px solid var(--border)' : '') + '">' + catLabels[ci2] + '</th>'
    }
  }
  html += '</tr></thead><tbody>'

  // Rows per network
  for (var ri = 0; ri < networks.length; ri++) {
    var nk = networkKeys[ri]
    var nc = counts[nk]
    html += '<tr><td style="text-align:left;font-weight:600;font-family:Outfit,sans-serif;font-size:13px;border-right:2px solid var(--border);background:var(--bg-surface)">' + networks[ri] + '</td>'
    for (var ci3 = 0; ci3 < categories.length; ci3++) {
      var v = nc[categories[ci3]].pass
      var lastPass = ci3 === categories.length - 1
      html += '<td style="color:' + (v > 0 ? 'var(--green)' : 'var(--text-muted)') + ';font-weight:' + (v > 0 ? '600' : '400') + (lastPass ? ';border-right:2px solid var(--border)' : '') + '">' + v + '</td>'
    }
    for (var ci4 = 0; ci4 < categories.length; ci4++) {
      var f = nc[categories[ci4]].fail
      html += '<td style="color:' + (f > 0 ? 'var(--red)' : 'var(--text-muted)') + ';font-weight:' + (f > 0 ? '600' : '400') + '">' + f + '</td>'
    }
    html += '</tr>'
  }

  html += '</tbody></table></div></div>'
  return html
}

// Render SLA compliance card
function renderSLACard(sp) {
  var dealZero = sp.dealPct === null || sp.dealPct === 0
  var retZero = sp.retrievalPct === null || sp.retrievalPct === 0
  var inactive = dealZero && retZero
  var statusClass = sp.allPass ? "sla-card-pass" : inactive ? "sla-card-nodata" : "sla-card-fail"

  var approvedBadge = sp.providerStatus === "approved"
    ? '<span class="sla-approved-badge approved">Approved</span>'
    : '<span class="sla-approved-badge unapproved">Unapproved</span>'

  var dealIcon = inactive ? "nodata-icon" : sp.dealPass ? "pass-icon" : sp.dealSamples > 0 ? "fail-icon" : "nodata-icon"
  var retIcon = inactive ? "nodata-icon" : sp.retrievalPass ? "pass-icon" : sp.retrievalSamples > 0 ? "fail-icon" : "nodata-icon"

  return '<div class="sla-card ' + statusClass + '" data-spid="' + sp.id + '">' +
    '<div class="sla-card-top">' +
      '<span class="sla-card-name">' + escapeHtml(sp.name) + ' (' + sp.id + ')</span>' +
      approvedBadge +
    '</div>' +
    '<div class="sla-card-overall">' + (sp.allPass ? 'PASS' : inactive ? '--' : 'FAIL') + '</div>' +
    '<div class="sla-card-criteria">' +
      '<div class="sla-criteria-row ' + dealIcon + '">' +
        '<span>Deals</span>' +
        '<span>' + formatPct(sp.dealPct) + '</span>' +
        '<span class="sla-samples">' + sp.dealSamples + '/200</span>' +
      '</div>' +
      '<div class="sla-criteria-row ' + retIcon + '">' +
        '<span>Retrievals</span>' +
        '<span>' + formatPct(sp.retrievalPct) + '</span>' +
        '<span class="sla-samples">' + sp.retrievalSamples + '/200</span>' +
      '</div>' +
    '</div>' +
  '</div>'
}

// Draw scores line chart (daily or weekly, with mode: overall/deals/retrievals)
function drawScoresChart(canvasId, scores, providerMap, periodKey, mode) {
  var canvas = document.getElementById(canvasId)
  if (!canvas) return

  var key = periodKey === "day" ? "day" : "week"

  // Get unique periods and providers
  var periods = new Set(), providerIds = new Set()
  for (var i = 0; i < scores.length; i++) {
    periods.add(scores[i][key])
    providerIds.add(scores[i].providerId)
  }
  var sortedPeriods = Array.from(periods).sort()
  var sortedProviders = Array.from(providerIds).sort(function(a, b) { return Number(a) - Number(b) })

  // Index scores
  var scoreMap = {}
  for (var j = 0; j < scores.length; j++) {
    var s = scores[j]
    scoreMap[s[key] + ":" + s.providerId] = s
  }

  // Filter out inactive providers (all zeros across all periods)
  var activeProviders = sortedProviders.filter(function(pid) {
    for (var p = 0; p < sortedPeriods.length; p++) {
      var entry = scoreMap[sortedPeriods[p] + ":" + pid]
      if (entry && (entry.overallScore > 0 || (entry.dealPct != null && entry.dealPct > 0) || (entry.retrievalPct != null && entry.retrievalPct > 0))) return true
    }
    return false
  })

  // Build series per active provider
  var colors = ["#00d68f", "#0090ff", "#ffb020", "#ff4d6a", "#a78bfa", "#00c8ff", "#f472b6", "#fbbf24", "#34d399", "#818cf8", "#fb923c", "#e879f9", "#38bdf8", "#a3e635", "#f87171", "#c084fc", "#2dd4bf"]
  var series = []
  for (var pi = 0; pi < activeProviders.length; pi++) {
    var pid = activeProviders[pi]
    var prov = providerMap[pid]
    var name = prov ? prov.name : ("Provider " + pid)
    var data = sortedPeriods.map(function(p) {
      var entry = scoreMap[p + ":" + pid]
      if (!entry) return 0
      if (mode === "deals") return entry.dealPct != null ? entry.dealPct : 0
      if (mode === "retrievals") return entry.retrievalPct != null ? entry.retrievalPct : 0
      return entry.overallScore
    })
    series.push({ name: name, color: colors[pi % colors.length], data: data })
  }

  var labels = sortedPeriods.map(function(p) {
    return p.slice(5) // "MM-DD" or "MM-DD" from YYYY-MM-DD
  })

  drawLineChart(canvas, series, { labels: labels, maxVal: 100, emptyText: "No score data" })
  renderChartLegend(canvasId, series)
}

// Wire chart tab buttons
function wireChartTabs(tabsId, canvasId, scores, providerMap, periodKey) {
  var el = document.getElementById(tabsId)
  if (!el) return
  el.addEventListener("click", function(e) {
    if (!e.target.classList.contains("chart-tab")) return
    el.querySelectorAll(".chart-tab").forEach(function(b) { b.classList.remove("active") })
    e.target.classList.add("active")
    drawScoresChart(canvasId, scores, providerMap, periodKey, e.target.dataset.mode)
  })
}

// Render scores pivot table (SP rows x period columns)
function renderScoresTable(containerId, scores, providerMap, periodKey) {
  var container = document.getElementById(containerId)
  if (!container) return

  var key = periodKey === "day" ? "day" : "week"

  var periods = new Set(), providerIds = new Set()
  for (var i = 0; i < scores.length; i++) {
    periods.add(scores[i][key])
    providerIds.add(scores[i].providerId)
  }
  var sortedPeriods = Array.from(periods).sort()
  var sortedProviders = Array.from(providerIds).sort(function(a, b) { return Number(a) - Number(b) })

  var scoreMap = {}
  for (var j = 0; j < scores.length; j++) {
    var s = scores[j]
    scoreMap[s[key] + ":" + s.providerId] = s
  }

  // Filter out inactive providers
  var activeProviders = sortedProviders.filter(function(pid) {
    for (var p = 0; p < sortedPeriods.length; p++) {
      var entry = scoreMap[sortedPeriods[p] + ":" + pid]
      if (entry && (entry.overallScore > 0 || (entry.dealPct != null && entry.dealPct > 0) || (entry.retrievalPct != null && entry.retrievalPct > 0))) return true
    }
    return false
  })

  var html = '<div class="table-scroll"><table><thead><tr><th style="text-align:left">Provider</th>'
  for (var pi = 0; pi < sortedPeriods.length; pi++) {
    html += '<th>' + sortedPeriods[pi].slice(5) + '</th>'
  }
  html += '<th>Average</th></tr></thead><tbody>'

  for (var si = 0; si < activeProviders.length; si++) {
    var pid = activeProviders[si]
    var prov = providerMap[pid]
    var name = prov ? prov.name : ("Provider " + pid)
    var sum = 0, cnt = 0

    html += '<tr><td style="text-align:left;font-family:Outfit,sans-serif;font-size:13px;cursor:pointer" onclick="navigate(\'#sp/' + pid + '\')">' + escapeHtml(name) + '</td>'
    for (var pk = 0; pk < sortedPeriods.length; pk++) {
      var entry = scoreMap[sortedPeriods[pk] + ":" + pid]
      var score = entry ? entry.overallScore : 0
      sum += score
      cnt++
      var color = scoreColor(score)
      html += '<td style="color:' + color + '">' + score.toFixed(1) + '</td>'
    }
    var avg = cnt > 0 ? sum / cnt : 0
    html += '<td style="font-weight:600;color:' + scoreColor(avg) + '">' + avg.toFixed(1) + '</td>'
    html += '</tr>'
  }

  html += '</tbody></table></div>'
  container.innerHTML = html
}

// SP Detail (minimal — shows performance from dealbot metrics)
function loadSPDetail(spId) {
  var container = document.getElementById("sp-detail-content")
  container.innerHTML = '<div class="loading">Loading provider details</div>'
  var titleEl = document.getElementById("detail-title")
  titleEl.textContent = "Provider " + spId

  fetchJSON(apiUrl("/api/providers")).then(function(providers) {
    var prov = null
    for (var i = 0; i < providers.length; i++) {
      if (providers[i].id === spId) { prov = providers[i]; break }
    }
    if (prov) titleEl.textContent = prov.name + " (ID " + prov.id + ")"

    return fetchJSON(apiUrl("/api/daily-scores"))
  }).then(function(dailyScores) {
    var spScores = dailyScores.filter(function(d) { return Number(d.providerId) === spId })

    if (spScores.length === 0) {
      container.innerHTML = '<div class="no-data">No performance data for this provider</div>'
      return
    }

    var html = '<div class="panel"><h3>Last 7 Days Daily Scores</h3>'
    html += '<div class="table-scroll"><table><thead><tr>'
    html += '<th>Day</th><th>Deal %</th><th>Retrieval %</th><th>Overall</th><th>Deals</th><th>Retrievals</th>'
    html += '</tr></thead><tbody>'

    var totalDs = 0, totalDsOk = 0, totalRt = 0, totalRtOk = 0
    spScores.sort(function(a, b) { return a.day.localeCompare(b.day) })
    for (var i = 0; i < spScores.length; i++) {
      var s = spScores[i]
      totalDs += s.totalDeals; totalDsOk += s.successDeals
      totalRt += s.totalRetrievals; totalRtOk += s.successRetrievals
      html += '<tr>'
      html += '<td>' + s.day + '</td>'
      html += '<td style="color:' + scoreColor(s.dealPct) + '">' + formatPct(s.dealPct) + '</td>'
      html += '<td style="color:' + scoreColor(s.retrievalPct) + '">' + formatPct(s.retrievalPct) + '</td>'
      html += '<td style="color:' + scoreColor(s.overallScore) + ';font-weight:600">' + s.overallScore.toFixed(1) + '%</td>'
      html += '<td>' + formatNum(s.totalDeals) + '</td>'
      html += '<td>' + formatNum(s.totalRetrievals) + '</td>'
      html += '</tr>'
    }
    html += '</tbody></table></div></div>'

    // Summary
    var totalAll = totalDs + totalRt
    var successAll = totalDsOk + totalRtOk
    var overallPct = totalAll > 0 ? (successAll / totalAll * 100) : 0

    html = '<div class="panel" style="padding:24px">' + summaryGrid([
      { label: "Overall Score (7d)", value: overallPct.toFixed(1) + "%", cls: overallPct >= 95 ? "green" : overallPct >= 85 ? "warnings" : "errors" },
      { label: "Deal Success", value: (totalDs > 0 ? (totalDsOk / totalDs * 100).toFixed(1) : "0") + "%", cls: totalDs > 0 && totalDsOk / totalDs >= 0.95 ? "green" : "errors" },
      { label: "Retrieval Success", value: (totalRt > 0 ? (totalRtOk / totalRt * 100).toFixed(1) : "0") + "%", cls: totalRt > 0 && totalRtOk / totalRt >= 0.95 ? "green" : "errors" },
      { label: "Total Deals", value: formatNum(totalDs) },
      { label: "Total Retrievals", value: formatNum(totalRt) },
    ]) + '</div>' + html

    container.innerHTML = html
  }).catch(function(err) {
    container.innerHTML = '<div class="error-banner">' + escapeHtml(err.message) + '</div>'
  })
}
