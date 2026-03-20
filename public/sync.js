// Sync tab — live data source connection status

async function loadSync() {
  var container = document.getElementById("sync-content")
  container.innerHTML = '<div class="loading">Checking data sources</div>'

  try {
    var health = await fetchJSON("/api/health")
    renderSync(container, health)
    document.getElementById("last-updated").textContent = "Updated " + new Date().toLocaleTimeString()
  } catch (err) {
    container.innerHTML = '<div class="error-banner">Failed to check: ' + escapeHtml(err.message) + '</div>'
  }
}

function renderSync(container, health) {
  var sources = [
    { key: "spLogs", name: "Better Stack SP Logs", desc: "Curio log data from pdp-warp-speed source (ClickHouse)", host: "eu-nbg-2" },
    { key: "dealbotMetrics", name: "Better Stack Dealbot Metrics", desc: "Deal/retrieval Prometheus counters from infra_prod + infra_staging (ClickHouse)", host: "us-east-9" },
    { key: "pdpScanMainnet", name: "PDP Scan Subgraph (Mainnet)", desc: "On-chain proving data from Goldsky pdp-explorer/mainnet311b", host: "Goldsky" },
    { key: "pdpScanCalibration", name: "PDP Scan Subgraph (Calibration)", desc: "On-chain proving data from Goldsky pdp-explorer/calibration311a", host: "Goldsky" },
    { key: "filecoinPayMainnet", name: "FilecoinPay Subgraph (Mainnet)", desc: "Payment rails and settlements from Goldsky filecoin-pay-mainnet", host: "Goldsky" },
    { key: "filecoinPayCalibration", name: "FilecoinPay Subgraph (Calibration)", desc: "Payment rails and settlements from Goldsky filecoin-pay-calibration", host: "Goldsky" },
  ]

  var html = ''
  html += '<div style="margin-bottom:24px">'
  html += '<h2 style="font-size:22px;font-weight:600;letter-spacing:-0.02em;margin-bottom:4px">Data Source Status</h2>'
  html += '<span style="font-size:13px;color:var(--text-muted)">Live connection health for all data sources</span>'
  html += '</div>'

  html += '<div class="sync-grid">'

  for (var i = 0; i < sources.length; i++) {
    var src = sources[i]
    var status = health[src.key] || { status: "unknown" }
    var isOk = status.status === "connected"
    var statusClass = isOk ? "sync-ok" : "sync-error"
    var statusText = isOk ? "Connected" : (status.status === "error" ? "Error" : "Unknown")
    var latencyText = isOk && status.latencyMs ? status.latencyMs + "ms" : ""

    html += '<div class="sync-card ' + statusClass + '">'
    html += '<div class="sync-card-header">'
    html += '<span class="sync-dot ' + (isOk ? "alive" : "dead") + '"></span>'
    html += '<span class="sync-name">' + escapeHtml(src.name) + '</span>'
    html += '<span class="sync-status-badge ' + statusClass + '">' + statusText + '</span>'
    html += '</div>'
    html += '<div class="sync-desc">' + escapeHtml(src.desc) + '</div>'
    html += '<div class="sync-meta">'
    html += '<span>Host: ' + escapeHtml(src.host) + '</span>'
    if (latencyText) html += '<span>Latency: ' + latencyText + '</span>'
    if (status.error) html += '<span class="sync-error-msg">' + escapeHtml(status.error) + '</span>'
    html += '</div>'
    html += '</div>'
  }

  html += '</div>'
  container.innerHTML = html
}
