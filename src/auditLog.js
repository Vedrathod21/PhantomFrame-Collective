/**
 * PhantomFrame Collective — Structured Audit Log
 * Records security and operational events in a bounded in-memory ring buffer.
 * Never logs private keys, secrets, or raw frame payloads.
 */

export class AuditLog {
  constructor(maxEntries = 250) {
    this.maxEntries = maxEntries;
    this.entries = [];
    this.seq = 0;
  }

  record(category, action, detail = {}, severity = "info") {
    this.seq += 1;
    const entry = {
      id: `aud-${this.seq}`,
      ts: Date.now() / 1000,
      severity, // info | warn | alert
      category, // node | job | crypto | security | system
      action,
      detail,
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return entry;
  }

  list({ limit = 60, category = null, severity = null } = {}) {
    let out = this.entries;
    if (category && category !== "all") {
      out = out.filter((e) => e.category === category);
    }
    if (severity && severity !== "all") {
      out = out.filter((e) => e.severity === severity);
    }
    return [...out].reverse().slice(0, Math.max(1, Math.min(this.maxEntries, limit)));
  }

  summary() {
    const counts = { total: this.entries.length, info: 0, warn: 0, alert: 0 };
    for (const e of this.entries) {
      if (e.severity === "warn") counts.warn += 1;
      else if (e.severity === "alert") counts.alert += 1;
      else counts.info += 1;
    }
    return counts;
  }
}
