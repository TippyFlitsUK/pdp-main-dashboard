// Warp Speed Program - Static historical data (programs ended)

var warpSpeedLoaded = false

// Original Program: Oct 20, 2025 - Jan 20, 2026 | 600 FIL pool
var originalWeeks = ["2025-11-03","2025-11-10","2025-11-17","2025-11-24","2025-12-01","2025-12-08","2025-12-15","2025-12-22","2025-12-29","2026-01-05","2026-01-12","2026-01-19"]
var originalSPs = [
  { name: "MinerTiger", scores: [0,85.3,83.7,88.4,95.9,93.3,84.9,12.4,0,0,0,0], avg: 45.3, fil: 271.8 },
  { name: "Olupese-Meje", scores: [0,65.8,3,0,0,0,0,48.9,0,41.2,0,0], avg: 13.2, fil: 79.2 },
  { name: "Filstarry", scores: [0,43.9,60.7,0,0,0,0,0,0,0,0,0], avg: 8.7, fil: 52.2 },
]
var originalTotal = { name: "TOTAL", scores: [0,65,49.1,29.5,32,31.1,28.3,20.4,0,13.7,0,0], avg: 22.4, fil: 403.2 }

// Extended Program: Oct 20, 2025 - Feb 28, 2026 | 800 FIL pool
var extendedWeeks = ["2025-11-03","2025-11-10","2025-11-17","2025-11-24","2025-12-01","2025-12-08","2025-12-15","2025-12-22","2025-12-29","2026-01-05","2026-01-12","2026-01-19","2026-01-26","2026-02-02","2026-02-09","2026-02-16","2026-02-23","2026-02-28"]
var extendedSPs = [
  { name: "Infrafolio", scores: [98,95.6,96.1,96.6,96.8,96.9,98.5,99.4,99.7,99.4,96.7,98.6,98.4,97.9,59.6,92.2,99.8,99.8], avg: 95.6, fil: 764.8 },
  { name: "Mongo2Stor", scores: [98.7,93.9,90.8,93.7,95,95,95,83,87.7,98.7,71.5,81.2,96.8,97.9,60,88.4,99,99.6], avg: 90.3, fil: 722.4 },
  { name: "Beck", scores: [25.4,90.2,90.7,77.5,96.5,62.5,65.6,90.8,92.6,94.8,87,77.4,95.6,91.4,91.6,98.8,96.7,94.6], avg: 84.4, fil: 675.2 },
  { name: "Ruka", scores: [0,93.5,89.5,92.4,96.9,92.8,33,93.2,99.1,99.7,98.2,96.6,88.4,89.6,96.8,81.2,70.8,85], avg: 83.2, fil: 665.6 },
  { name: "Kernelogic", scores: [0,89.5,91.1,78.7,32.2,92.5,94.4,92.9,95.8,96.2,94.5,98,57.8,87.1,87.3,90,55.8,78.8], avg: 78.5, fil: 628 },
  { name: "Axiaoming", scores: [0,92,88.9,90.9,94.8,93,18.5,98.9,72.3,0,96.8,96.9,82,78,94.4,75.2,59.6,79.4], avg: 72.9, fil: 583.2 },
  { name: "Venus", scores: [0,91.9,91.7,93.5,97,95.7,97,93.5,66,35.6,38.6,91.8,98.6,51.6,49.6,49.4,46.6,26], avg: 67.4, fil: 539.2 },
  { name: "TopBlocks", scores: [0,81.8,96.7,97.8,98.6,96.5,99.1,60.4,68.6,62.9,60.2,59,18,53.1,60.2,58.2,66.2,65.8], avg: 66.8, fil: 534.4 },
  { name: "Laughstorage", scores: [0,0,0,0,0,0,99.7,99.7,99.8,92.8,99.9,92.8,64.6,89.4,98.8,99.3,98,98.4], avg: 63, fil: 504 },
  { name: "Superusey", scores: [0,93.8,91.8,93.8,96.3,89.9,31,60.4,50,49.9,59.6,63.7,30.7,41.3,3.3,38.4,28.4,49.4], avg: 54, fil: 432 },
  { name: "PG", scores: [0,0,94.7,94.8,97.3,0,0,50,50,49.8,49.8,50,50,49.6,49.9,34.4,16.7,16.6], avg: 41.9, fil: 335.2 },
]
var extendedTotal = { name: "TOTAL", scores: [20.2,74.7,83.8,82.7,81.9,74.1,66.5,83.8,80.1,70.9,77.5,82.4,71,75.2,68.3,73.2,67.1,72.1], avg: 72.5, fil: 6384 }

function scoreClass(v) {
  if (v >= 90) return "green"
  if (v >= 70) return "info"
  if (v >= 50) return "warnings"
  if (v > 0) return "errors"
  return "zero"
}

function renderWarpTable(weeks, sps, total) {
  var html = '<div class="table-scroll"><table>'
  html += '<thead><tr><th style="text-align:left;position:sticky;left:0;z-index:2;background:var(--bg-surface)">SP</th>'
  for (var i = 0; i < weeks.length; i++) {
    html += '<th>' + weeks[i].slice(5) + '</th>'
  }
  html += '<th>Avg</th><th>FIL</th></tr></thead><tbody>'

  var allRows = sps.concat([total])
  for (var r = 0; r < allRows.length; r++) {
    var sp = allRows[r]
    var isTotal = sp.name === "TOTAL"
    html += '<tr' + (isTotal ? ' style="border-top:2px solid var(--border);font-weight:700"' : '') + '>'
    html += '<td style="text-align:left;position:sticky;left:0;z-index:1;background:var(--bg-card);white-space:nowrap">' + escapeHtml(sp.name) + '</td>'
    for (var c = 0; c < sp.scores.length; c++) {
      var v = sp.scores[c]
      html += '<td class="stat-value ' + scoreClass(v) + '" style="font-size:12px;padding:8px 10px">' + v + '</td>'
    }
    html += '<td class="stat-value ' + scoreClass(sp.avg) + '" style="font-size:12px;font-weight:700;padding:8px 10px">' + sp.avg + '</td>'
    html += '<td style="font-weight:600;color:var(--amber)">' + sp.fil + '</td>'
    html += '</tr>'
  }

  html += '</tbody></table></div>'
  return html
}

function loadWarpSpeed() {
  if (warpSpeedLoaded) return
  warpSpeedLoaded = true

  var container = document.getElementById("warp-speed-content")
  var html = ''

  // Header
  html += '<div class="panel" style="padding:24px 28px;margin-bottom:24px">'
  html += '<h3 style="margin-bottom:8px">Warp Speed Program Metrics</h3>'
  html += '<div style="font-size:13px;color:var(--text-secondary);margin-bottom:16px">Weekly SP scores across Calibration and Mainnet networks. Both programs have ended.</div>'

  // About this data
  html += '<div style="background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:16px 18px;margin-bottom:16px">'
  html += '<div style="font-size:12px;font-weight:600;color:var(--text-secondary);margin-bottom:10px;text-transform:uppercase;letter-spacing:0.06em">About This Data</div>'
  html += '<div style="font-size:12px;color:var(--text-secondary);line-height:1.6">'
  html += 'Warp Speed scores exclude Dealbot infrastructure errors outside SP control. Calibration/Mainnet tabs show raw data.'
  html += '</div>'

  html += '<div class="warp-about-grid" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:14px">'

  // Excluded
  html += '<div>'
  html += '<div style="font-size:11px;font-weight:600;color:var(--red);margin-bottom:6px">EXCLUDED FROM SCORING</div>'
  html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.6">'
  html += '<strong>Deal Errors:</strong> Dataset tracking (stale refs), Data set not found, Wallet funding (InsufficientFunds), Piece timeout (infra outages), Network congestion (Calibration gas/balance since 01/28)<br><br>'
  html += '<strong>Retrieval Errors:</strong> Aborted (Dealbot cancelled), Invalid URL, Proxy errors (HTTP 407)'
  html += '</div></div>'

  // Included
  html += '<div>'
  html += '<div style="font-size:11px;font-weight:600;color:var(--green);margin-bottom:6px">INCLUDED (SP Responsibility)</div>'
  html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.6">'
  html += 'Upload failures and timeouts, Piece not found, HTTP errors (403, 500, 502, 503, 504), Connection failures (ECONNREFUSED, ETIMEDOUT), TLS/SSL errors, Request timeouts from SP PDP service'
  html += '</div></div>'

  // Outage weeks
  html += '<div>'
  html += '<div style="font-size:11px;font-weight:600;color:var(--amber);margin-bottom:6px">OUTAGE WEEKS</div>'
  html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.6">'
  html += 'Weeks with widespread decline (Nov 24, Dec 1, Dec 8, Jan 12): Dataset tracking 9.4x spike, Piece timeout Jan 12 spike (6,139 vs ~3,000). Only specific error records are filtered, not entire weeks.'
  html += '</div></div>'

  html += '</div></div>'

  // Participation split
  html += '<div style="font-size:12px;color:var(--text-secondary);line-height:1.6;margin-bottom:8px">'
  html += 'All SPs started on Oct 20, 2025. In January, SPs chose to either end participation Jan 20 (Original Program, 600 FIL pool) or continue to Feb 28 (Extended Program, 800 FIL pool).'
  html += '</div>'
  html += '</div>'

  // Original Program table
  html += '<div class="panel">'
  html += '<h3>Original Program (3 SPs)</h3>'
  html += '<div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">Oct 20, 2025 - Jan 20, 2026 | 600 FIL pool | Score = 100 x (Successful Deals + Retrievals) / (Total Deals + Retrievals)</div>'
  html += '<div style="font-size:11px;color:var(--text-muted);margin-bottom:16px">3 SPs who opted out of extension. Column dates are week ending dates.</div>'
  html += renderWarpTable(originalWeeks, originalSPs, originalTotal)
  html += '</div>'

  // Extended Program table
  html += '<div class="panel">'
  html += '<h3>Extended Program (11 SPs)</h3>'
  html += '<div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">Oct 20, 2025 - Feb 28, 2026 | 800 FIL pool | Score = 100 x (Successful Deals + Retrievals) / (Total Deals + Retrievals)</div>'
  html += '<div style="font-size:11px;color:var(--text-muted);margin-bottom:16px">11 SPs who opted in to extension. Column dates are week ending dates.</div>'
  html += renderWarpTable(extendedWeeks, extendedSPs, extendedTotal)
  html += '</div>'

  container.innerHTML = html
}
