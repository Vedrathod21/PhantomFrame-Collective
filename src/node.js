/**
 * PhantomFrame Collective — Simulated Phone Node
 * Represents a user's device that donates idle NPU/GPU for frame work.
 */

import crypto from "node:crypto";
import { createFrameProof } from "./cryptoProof.js";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deterministicBytes(seed, count) {
  // Simple deterministic PRNG matching seeded pseudo-frame noise intent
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
  }) {
    this.nodeId = nodeId;
    this.deviceName = deviceName;
    this.fingerprint = fingerprint;
    this.capability = capability;
    this.region = region;
    this.maxConcurrent = maxConcurrent;
    this.reliability = reliability;
    this.active = active;
    this.framesCompleted = 0;
    this.lastSeen = Date.now() / 1000;
  }

  static create(deviceName, capability, region = "unknown", reliability = 0.92) {
    const nid = `node-${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const fp = `fp-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
    return new PhoneNode({
      nodeId: nid,
      deviceName,
      fingerprint: fp,
      capability,
      region,
      reliability,
    });
  }

  /**
   * Simulate NPU/GPU frame generation.
   * Returns { payload, proof, latency } or { payload: null, proof: null, latency } on failure.
   */
  async generateFrame(frameIndex, prompt, width = 128, height = 72, seed = null, delayMs = null) {
    const start = performance.now();
    const simulatedLatency = 0.08 + Math.random() * (0.45 - 0.08);
    // Keep demos and tests fast; live SSE runs can pass delayMs so users can watch frames render
    const waitMs = delayMs !== null ? delayMs : Math.min(simulatedLatency, 0.05) * 1000;
    await sleep(waitMs);

    if (!this.active || Math.random() > this.reliability) {
      return {
        payload: null,
        proof: null,
        latency: (performance.now() - start) / 1000,
      };
    }

    const effectiveSeed =
      seed !== null ? seed : frameIndex * 7919 + (simpleHashInt(this.nodeId) % 10000);
    const header = Buffer.from(
      `PF1|${frameIndex}|${width}x${height}|${String(prompt).slice(0, 64)}|${this.nodeId}`,
      "utf-8"
    );
    const noise = deterministicBytes(effectiveSeed, 64);
    const payload = Buffer.concat([header, Buffer.from("|", "utf-8"), noise]);

    const proof = createFrameProof({
      frameIndex,
      payload,
      nodeId: this.nodeId,
      deviceFingerprint: this.fingerprint,
      capabilityClaim: this.capability,
    });

    this.framesCompleted += 1;
    this.lastSeen = Date.now() / 1000;
    return {
      payload,
      proof,
      latency: (performance.now() - start) / 1000,
    };
  }

  toStatus() {
    return {
      node_id: this.nodeId,
      device_name: this.deviceName,
      region: this.region,
      capability: this.capability,
      active: this.active,
      frames_completed: this.framesCompleted,
      reliability: this.reliability,
      last_seen: this.lastSeen,
    };
  }
}
