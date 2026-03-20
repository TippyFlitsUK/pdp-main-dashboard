// TTL cache with disk persistence — survives restarts
const fs = require("fs")
const path = require("path")

const CACHE_FILE = path.join(__dirname, "..", ".cache.json")

class Cache {
  constructor() {
    this.store = new Map()
    this._loadFromDisk()
    this._evictionTimer = setInterval(() => this._evictExpired(), 60000)
    this._evictionTimer.unref()
    // Persist to disk every 60 seconds
    this._persistTimer = setInterval(() => this._saveToDisk(), 60000)
    this._persistTimer.unref()
  }

  get(key) {
    const entry = this.store.get(key)
    if (!entry) return null
    if (Date.now() > entry.expires) {
      this.store.delete(key)
      return null
    }
    return entry.value
  }

  set(key, value, ttlMs) {
    this.store.set(key, { value, expires: Date.now() + ttlMs })
  }

  delete(key) {
    this.store.delete(key)
  }

  clear() {
    this.store.clear()
  }

  _evictExpired() {
    const now = Date.now()
    for (const [key, entry] of this.store) {
      if (now > entry.expires) this.store.delete(key)
    }
  }

  _saveToDisk() {
    try {
      const obj = {}
      for (const [key, entry] of this.store) {
        obj[key] = entry
      }
      fs.writeFileSync(CACHE_FILE, JSON.stringify(obj), "utf8")
    } catch {}
  }

  _loadFromDisk() {
    try {
      if (!fs.existsSync(CACHE_FILE)) return
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"))
      const now = Date.now()
      for (const key in data) {
        // Extend TTL by 10 min on load so stale data is served while prewarm runs
        const entry = data[key]
        if (entry.expires > now) {
          this.store.set(key, entry)
        } else {
          // Serve stale for 10 min while prewarm refreshes
          entry.expires = now + 10 * 60 * 1000
          this.store.set(key, entry)
        }
      }
      console.log("Cache loaded from disk:", this.store.size, "entries")
    } catch {}
  }
}

module.exports = { Cache }
