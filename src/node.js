/**
 * PhantomFrame Collective — Simulated Phone Node (v2)
 * Holds a real Ed25519 identity keypair, telemetry profile, dynamic reliability EMA,
 * and contribution history. Frame compute remains explicitly simulated.
 */

import crypto from "node:crypto";
import {
  createFrameProof,
  generateIdentityKeypair,
  sha256OfStr,
  verifyTaskAssignment,
} from "./cryptoProof.js";
import { parseCapabilityTags } from "./computeEngine.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deterministicBytes(seed, count) {
  let state = seed >>> 0;
  const out = Buffer.alloc(count);
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    out[i] = (state >>> 24) & 0xff;
  }
  return out;
}

function simpleHashInt(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export class PhoneNode {
  constructor({
    nodeId,
    deviceName,
    fingerprint,
    capability,
    region,
    maxConcurrent = 2,
    reliability = 0.92,
    active = true,
    batteryPct = 82,
    charging = false,
    temperatureC = 33,
    ramAvailableMb = 4096,
    networkRttMs = 42,
    preferences = null,
    executionMode = "simulated",
  }) {
    const identity = generateIdentityKeypair();
    this.nodeId = nodeId;
    this.deviceName = deviceName;
    this.fingerprint = fingerprint;
    this.capability = capability;
    this.capabilityTags = parseCapabilityTags(capability);
    this.region = region;
    this.maxConcurrent = maxConcurrent;
    this.reliability = reliability;
    this.reliabilityScore = reliability; // dynamic EMA updated on outcomes
    this.active = active;

    // Telemetry (simulated in prototype; ready for real mobile OS sensors)
    this.batteryPct = batteryPct;
    this.charging = charging;
    this.temperatureC = temperatureC;
    this.ramAvailableMb = ramAvailableMb;
    this.networkRttMs = networkRttMs;
    this.networkQuality = networkRttMs <= 45 ? "excellent" : networkRttMs <= 90 ? "good" : "fair";
    this.executionMode = executionMode;
    this.activeTasks = 0;

    // Cryptographic identity (private key never exposed in toStatus())
    this._privateKey = identity.privateKey;
    this.publicKeyPem = identity.publicKeyPem;
    this.keyFingerprint = identity.keyFingerprint;

    // Contribution analytics
    this.framesCompleted = 0;
    this.framesFailed = 0;
    this.avgLatencyMs = networkRttMs + 18;
    this.lastSeen = Date.now() / 1000;
    this.joinedAt = this.lastSeen;
    this.lastError = null;
    this.contributionHistory = [];
    this.preferences = preferences || {
      min_battery_pct: 15,
      max_temp_c: 45,
      only_when_idle: true,
    };
  }

  static create(
    deviceName,
    capability,
    region = "unknown",
    reliability = 0.92,
    telemetry = {}
  ) {
    const nid = `node-${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const fp = `fp-${sha256OfStr(`${deviceName}|${nid}`).slice(0, 16)}`;
    return new PhoneNode({
      nodeId: nid,
      deviceName,
      fingerprint: fp,
      capability,
      region,
      reliability,
      ...telemetry,
    });
  }

  healthStatus() {
    if (!this.active) return "paused";
    if (!this.charging && this.batteryPct < (this.preferences.min_battery_pct ?? 15)) {
      return "low-battery";
    }
    if (this.temperatureC > (this.preferences.max_temp_c ?? 45)) {
      return "thermal-limit";
    }
    if (this.ramAvailableMb < 256) {
      return "low-memory";
    }
    return "healthy";
  }

  recordOutcome({ ok, latencyMs, frameIndex, sequenceId = null, reason = null }) {
    this.lastSeen = Date.now() / 1000;
    if (ok) {
      this.framesCompleted += 1;
      this.reliabilityScore = Number((this.reliabilityScore * 0.85 + 1.0 * 0.15).toFixed(3));
      this.avgLatencyMs = Math.round(this.avgLatencyMs * 0.7 + latencyMs * 0.3);
      this.lastError = null;
    } else {
      this.framesFailed += 1;
      this.reliabilityScore = Number((this.reliabilityScore * 0.85 + 0.0 * 0.15).toFixed(3));
      this.lastError = reason || "Simulated compute drop";
    }

    this.contributionHistory.unshift({
      ts: this.lastSeen,
      sequence_id: sequenceId,
      frame: frameIndex,
      ok,
      latency_ms: Math.round(latencyMs),
    });
    if (this.contributionHistory.length > 25) {
      this.contributionHistory.length = 25;
    }
  }

  /**
   * Simulate frame computation after optionally verifying Coordinator's Ed25519 assignment.
   */
  async generateFrame(
    frameIndex,
    prompt,
    width = 128,
    height = 72,
    seed = null,
    delayMs = null,
    options = {}
  ) {
    const { assignment = null, coordinatorPublicKey = null, sequenceId = null } = options;
    const start = performance.now();
    this.activeTasks += 1;

    try {
      // Verify Coordinator signature when task assignment is provided
      if (assignment && coordinatorPublicKey) {
        const validTask = verifyTaskAssignment(assignment, coordinatorPublicKey);
        if (!validTask) {
          const latency = (performance.now() - start) / 1000;
          this.recordOutcome({
            ok: false,
            latencyMs: latency * 1000,
            frameIndex,
            sequenceId,
            reason: "Rejected unsigned/invalid task assignment",
          });
          return { payload: null, proof: null, latency, error: "Invalid assignment signature" };
        }
      }

      const simulatedLatency = 0.08 + Math.random() * (0.45 - 0.08);
      const waitMs = delayMs !== null ? delayMs : Math.min(simulatedLatency, 0.05) * 1000;
      await sleep(waitMs);

      if (!this.active || Math.random() > this.reliability) {
        const latency = (performance.now() - start) / 1000;
        this.recordOutcome({
          ok: false,
          latencyMs: latency * 1000,
          frameIndex,
          sequenceId,
          reason: !this.active ? "Node paused" : "Transient execution failure",
        });
        return { payload: null, proof: null, latency };
      }

      const effectiveSeed =
        seed !== null ? seed : frameIndex * 7919 + (simpleHashInt(this.nodeId) % 10000);
      const header = Buffer.from(
        `PF2|${frameIndex}|${width}x${height}|seed:${effectiveSeed}|${String(prompt).slice(0, 56)}|${this.nodeId}`,
        "utf-8"
      );
      const noise = deterministicBytes(effectiveSeed, 64);
      const payload = Buffer.concat([header, Buffer.from("|", "utf-8"), noise]);

      const assignmentHash = assignment?.assignment_signature
        ? sha256OfStr(assignment.assignment_signature).slice(0, 24)
        : null;

      const proof = createFrameProof({
        frameIndex,
        payload,
        nodeId: this.nodeId,
        deviceFingerprint: this.fingerprint,
        capabilityClaim: this.capability,
        privateKey: this._privateKey,
        publicKeyPem: this.publicKeyPem,
        assignmentHash,
        seed: effectiveSeed,
      });

      const latency = (performance.now() - start) / 1000;
      this.recordOutcome({
        ok: true,
        latencyMs: latency * 1000,
        frameIndex,
        sequenceId,
      });
      return { payload, proof, latency };
    } finally {
      this.activeTasks = Math.max(0, this.activeTasks - 1);
    }
  }

  toStatus({ includeHistory = false } = {}) {
    const out = {
      node_id: this.nodeId,
      device_name: this.deviceName,
      fingerprint: this.fingerprint,
      key_fingerprint: this.keyFingerprint,
      public_key_pem: this.publicKeyPem,
      region: this.region,
      capability: this.capability,
      capability_tags: this.capabilityTags,
      active: this.active,
      health: this.healthStatus(),
      execution_mode: this.executionMode,
      battery_pct: this.batteryPct,
      charging: this.charging,
      temperature_c: this.temperatureC,
      ram_available_mb: this.ramAvailableMb,
      network_rtt_ms: this.networkRttMs,
      network_quality: this.networkQuality,
      active_tasks: this.activeTasks,
      max_concurrent: this.maxConcurrent,
      frames_completed: this.framesCompleted,
      frames_failed: this.framesFailed,
      avg_latency_ms: this.avgLatencyMs,
      reliability: this.reliability,
      reliability_score: this.reliabilityScore,
      last_error: this.lastError,
      last_seen: this.lastSeen,
      joined_at: this.joinedAt,
      preferences: this.preferences,
    };
    if (includeHistory) {
      out.contribution_history = this.contributionHistory;
    }
    return out;
  }
}
