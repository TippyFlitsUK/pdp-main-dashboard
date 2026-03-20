// Shared state and helpers
var selectedNetwork = "mainnet"
var currentView = "mainnet"
var forceRefresh = false

function apiUrl(path) {
  var sep = path.indexOf("?") === -1 ? "?" : "&"
  var url = path + sep + "network=" + selectedNetwork
  if (forceRefresh) url += "&refresh=1"
  return url
}

async function fetchJSON(url) {
  var res = await fetch(url)
  if (!res.ok) {
    var body = await res.json().catch(function() { return {} })
    throw new Error(body.error || "HTTP " + res.status)
  }
  return res.json()
}

function escapeHtml(str) {
  if (!str) return ""
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

function formatNum(n) {
  if (n == null) return "-"
  n = Number(n)
  if (isNaN(n)) return "-"
  return n.toLocaleString()
}

function formatPct(n) {
  if (n == null) return "--"
  return n.toFixed(1) + "%"
}

function categoryClass(cat) {
  if (!cat) return "other"
  return cat.toLowerCase()
}

function summaryGrid(items) {
  var html = '<div class="summary-grid">'
  for (var i = 0; i < items.length; i++) {
    var it = items[i]
    html += '<div class="sg-card">' +
      '<div class="stat-label">' + it.label + '</div>' +
      '<div class="stat-value ' + (it.cls || '') + '">' + it.value + '</div>' +
      '</div>'
  }
  html += '</div>'
  return html
}

// Score color thresholds matching ws-metrics
function scoreColor(score) {
  if (score == null || score === 0) return "#5a6e8a"   // gray
  if (score >= 95) return "#00d68f"   // green
  if (score >= 90) return "#0090ff"   // blue
  if (score >= 85) return "#ffb020"   // amber
  return "#ff4d6a"                     // red
}

function scoreBgClass(score) {
  if (score == null || score === 0) return "score-gray"
  if (score >= 95) return "score-green"
  if (score >= 90) return "score-blue"
  if (score >= 85) return "score-amber"
  return "score-red"
}

// Canvas line chart
function drawLineChart(canvas, series, options) {
  var dpr = window.devicePixelRatio || 1
  var rect = canvas.parentElement.getBoundingClientRect()
  if (rect.width === 0) return
  canvas.width = rect.width * dpr
  canvas.height = rect.height * dpr
  var ctx = canvas.getContext("2d")
  ctx.scale(dpr, dpr)
  var W = rect.width, H = rect.height

  ctx.clearRect(0, 0, W, H)

  if (!series || !series.length || !series[0].data.length) {
    ctx.fillStyle = "#5a6e8a"; ctx.font = "13px Outfit, sans-serif"; ctx.textAlign = "center"
    ctx.fillText(options.emptyText || "No data", W / 2, H / 2)
    return
  }

  var padL = 50, padR = 20, padT = 36, padB = 30
  var chartW = W - padL - padR, chartH = H - padT - padB
  var labels = options.labels || []
  var len = series[0].data.length
  var maxVal = options.maxVal || 100

  // Y axis gridlines
  ctx.strokeStyle = "#1c2a45"; ctx.lineWidth = 1
  var yTicks = 5
  for (var j = 0; j <= yTicks; j++) {
    var y = padT + chartH - (j / yTicks) * chartH
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke()
    ctx.fillStyle = "#5a6e8a"; ctx.font = "10px 'JetBrains Mono', monospace"; ctx.textAlign = "right"
    ctx.fillText(Math.round((maxVal * j) / yTicks), padL - 6, y + 3)
  }

  // X axis labels
  ctx.fillStyle = "#5a6e8a"; ctx.font = "10px 'JetBrains Mono', monospace"; ctx.textAlign = "center"
  for (var k = 0; k < len; k++) {
    var x = padL + (k / (len - 1 || 1)) * chartW
    if (labels[k] && (len <= 12 || k % Math.ceil(len / 10) === 0)) {
      ctx.fillText(labels[k], x, H - 6)
    }
  }

  // Draw lines
  for (var si = 0; si < series.length; si++) {
    var sr = series[si]
    ctx.strokeStyle = sr.color || "#0090ff"; ctx.lineWidth = 2
    ctx.beginPath()
    for (var di = 0; di < sr.data.length; di++) {
      var px = padL + (di / (len - 1 || 1)) * chartW
      var py = padT + chartH - (sr.data[di] / maxVal) * chartH
      if (di === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
    }
    ctx.stroke()
    for (var di2 = 0; di2 < sr.data.length; di2++) {
      var px2 = padL + (di2 / (len - 1 || 1)) * chartW
      var py2 = padT + chartH - (sr.data[di2] / maxVal) * chartH
      ctx.fillStyle = sr.color || "#0090ff"
      ctx.beginPath(); ctx.arc(px2, py2, 3, 0, Math.PI * 2); ctx.fill()
    }
  }

}

// Render HTML legend below a chart container
function renderChartLegend(containerId, series) {
  var existing = document.getElementById(containerId + "-legend")
  if (existing) existing.remove()
  var div = document.createElement("div")
  div.id = containerId + "-legend"
  div.className = "chart-legend"
  var html = ""
  for (var i = 0; i < series.length; i++) {
    html += '<span class="chart-legend-item">'
    html += '<span class="chart-legend-dot" style="background:' + series[i].color + '"></span>'
    html += escapeHtml(series[i].name)
    html += '</span>'
  }
  div.innerHTML = html
  var container = document.getElementById(containerId)
  if (container) container.parentElement.insertBefore(div, container.nextSibling)
}

// Sortable tables
function wireSortable(tableId) {
  var table = document.getElementById(tableId)
  if (!table) return
  table.querySelectorAll("th.sortable").forEach(function(th) {
    th.addEventListener("click", function() {
      var col = th.dataset.col
      var tbody = table.querySelector("tbody")
      var rows = Array.from(tbody.querySelectorAll("tr"))
      var asc = th.classList.contains("sort-asc")
      table.querySelectorAll("th.sortable").forEach(function(h) { h.classList.remove("sort-asc", "sort-desc") })
      th.classList.add(asc ? "sort-desc" : "sort-asc")
      rows.sort(function(a, b) {
        var va = a.dataset[col] || "", vb = b.dataset[col] || ""
        var na = Number(va), nb = Number(vb)
        if (!isNaN(na) && !isNaN(nb) && va !== "" && vb !== "") return asc ? nb - na : na - nb
        return asc ? vb.localeCompare(va) : va.localeCompare(vb)
      })
      rows.forEach(function(r) { tbody.appendChild(r) })
    })
  })
}

// Show/hide sections
function showSection(name) {
  document.getElementById("section-network").style.display = name === "network" ? "block" : "none"
  document.getElementById("section-warp-speed").style.display = name === "warp-speed" ? "block" : "none"
  document.getElementById("section-sync").style.display = name === "sync" ? "block" : "none"
  document.getElementById("section-detail").style.display = name === "detail" ? "block" : "none"
}

// Router
function getRoute() {
  var hash = window.location.hash || "#mainnet"
  if (hash === "#calibration") return { page: "network", network: "calibration" }
  if (hash === "#warp-speed") return { page: "warp-speed" }
  if (hash === "#sync") return { page: "sync" }
  if (hash.startsWith("#sp/")) {
    var parts = hash.slice(4).split("/")
    return { page: "detail", spId: parseInt(parts[0], 10) }
  }
  return { page: "network", network: "mainnet" }
}

function navigate(hash) { window.location.hash = hash }

function initRouter() {
  function onRoute() {
    var route = getRoute()
    var tabBtns = document.querySelectorAll(".tab-btn")
    tabBtns.forEach(function(b) { b.classList.remove("active") })

    if (route.page === "detail") {
      showSection("detail")
      loadSPDetail(route.spId)
    } else if (route.page === "warp-speed") {
      showSection("warp-speed")
      currentView = "warp-speed"
      tabBtns.forEach(function(b) { b.classList.toggle("active", b.dataset.tab === "warp-speed") })
      loadWarpSpeed()
    } else if (route.page === "sync") {
      showSection("sync")
      currentView = "sync"
      tabBtns.forEach(function(b) { b.classList.toggle("active", b.dataset.tab === "sync") })
      loadSync()
    } else {
      showSection("network")
      selectedNetwork = route.network
      currentView = route.network
      tabBtns.forEach(function(b) { b.classList.toggle("active", b.dataset.tab === route.network) })
      loadNetworkMetrics()
    }
  }

  window.addEventListener("hashchange", onRoute)

  document.querySelector(".tab-switcher").addEventListener("click", function(e) {
    if (e.target.tagName !== "BUTTON") return
    var tab = e.target.dataset.tab
    if (tab) navigate("#" + tab)
  })

  document.getElementById("refresh-btn").addEventListener("click", async function() {
    forceRefresh = true
    var route = getRoute()
    if (route.page === "network") await loadNetworkMetrics()
    else if (route.page === "sync") await loadSync()
    forceRefresh = false
  })

  document.getElementById("back-btn").addEventListener("click", function() {
    navigate("#" + (currentView || "mainnet"))
  })

  onRoute()
}

document.addEventListener("DOMContentLoaded", initRouter)
