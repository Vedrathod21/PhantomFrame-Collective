/**
 * PhantomFrame Collective — Intelligent Distributed Coordinator (v2)
 * Schedules frames across volunteer nodes using health gating, capability matching,
 * weighted scoring (latency/reliability/region/load), Ed25519-signed assignments,
 * replay protection, duplicate-task guards, job cancellation, and history tracking.
 */

import crypto from "node:crypto";
import {
  ReplayGuard,
  buildSequenceProof,
  generateIdentityKeypair,
  sha256OfStr,
  signTaskAssignment,
  verifyFrameProof,
  verifySequenceProof,
} from "./cryptoProof.js";
import { ModelRegistry } from "./modelRegistry.js";

export class Coordinator {
  constructor(maxWorkers = 8, options = {}) {
    const identity = generateIdentityKeypair();
    this.publicKey = identity.publicKey;
    this._privateKey = identity.privateKey;
    this.publicKeyPem = identity.publicKeyPem;
    this.keyFingerprint = identity.keyFingerprint;

    this.nodes = new Map();
    this.jobs = new Map();
    this.jobHistory = []; // bounded execution history
    this.maxWorkers = maxWorkers;
    this.maxHistory = options.maxHistory || 20;
    this.strictHealthGating = options.strictHealthGating !== false;
    this.replayGuard = new ReplayGuard();
    this.modelRegistry = options.modelRegistry || new ModelRegistry();
  }

  registerNode(node) {
    this.nodes.set(node.nodeId, node);
  }

  setNodeActive(nodeId, active) {
    const node = this.nodes.get(nodeId);
    if (!node) return null;
    node.active = Boolean(active);
    node.lastSeen = Date.now() / 1000;
    return node;
  }

  updateNode(nodeId, patch = {}) {
    const node = this.nodes.get(nodeId);
    if (!node) return null;
    if (typeof patch.active === "boolean") node.active = patch.active;
    if (typeof patch.battery_pct === "number") {
      node.batteryPct = Math.max(1, Math.min(100, Math.round(patch.battery_pct)));
    }
    if (typeof patch.charging === "boolean") node.charging = patch.charging;
    if (typeof patch.temperature_c === "number") {
      node.temperatureC = Math.max(15, Math.min(65, Math.round(patch.temperature_c)));
    }
    if (typeof patch.max_concurrent === "number") {
      node.maxConcurrent = Math.max(1, Math.min(8, Math.floor(patch.max_concurrent)));
    }
    node.lastSeen = Date.now() / 1000;
    return node;
  }

  removeNode(nodeId) {
    return this.nodes.delete(nodeId);
  }

  listActiveNodes() {
    return [...this.nodes.values()].filter((n) => n.active);
  }

  nodeKeyMap() {
    const map = new Map();
    for (const [id, n] of this.nodes.entries()) {
      map.set(id, n.publicKeyPem);
    }
    return map;
  }

  createJob(prompt, totalFrames = 24, width = 128, height = 72, options = {}) {
    const sid = `seq-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const strategy = options.strategy || "balanced";
    const priority = options.priority || "normal";
    const preferredRegion = options.preferredRegion || null;
    const modelId = options.modelId || "pf-frame-sim";
    const baseSeed = Number.isInteger(options.seed) ? options.seed : 4200;
    const deadlineMs = Number.isFinite(options.deadlineMs) ? options.deadlineMs : 30_000;

    const assignments = Array.from({ length: totalFrames }, (_, i) => ({
      frameIndex: i,
      seed: baseSeed + i * 97,
      nodeId: null,
      status: "pending", // pending | assigned | completed | failed | cancelled
      payload: null,
      proof: null,
      signedAssignment: null,
      latency: 0.0,
      attempts: 0,
      schedulerScore: 0,
      schedulerReason: "",
    }));

    const job = {
      sequenceId: sid,
      prompt,
      promptHash: sha256OfStr(String(prompt)),
      totalFrames,
      width,
      height,
      strategy,
      priority,
      preferredRegion,
      modelId,
      baseSeed,
      deadlineTs: Date.now() / 1000 + deadlineMs / 1000,
      assignments,
      status: "created", // created | running | assembling | verified | failed | cancelled
      cancelled: false,
      inFlightFrames: new Set(),
      sequenceProof: null,
      startedAt: 0.0,
      finishedAt: 0.0,
      liveLog: [],
    };
    this.jobs.set(sid, job);
    return job;
  }

  cancelJob(sequenceId) {
    const job = this.jobs.get(sequenceId);
    if (!job) return null;
    if (job.status === "verified" || job.status === "failed" || job.status === "cancelled") {
      return job;
    }
    job.cancelled = true;
    this._log(job, "job_cancelled", { sequence_id: sequenceId });
    return job;
  }

  scoreNode(node, job, excludedIds = new Set()) {
    if (!node.active) return null;
    if (this.strictHealthGating && node.healthStatus() !== "healthy") return null;

    const model = this.modelRegistry.get(job.modelId);
    if (this.strictHealthGating && node.ramAvailableMb < model.min_ram_mb) {
      return null;
    }

    const loadPenalty = node.activeTasks / Math.max(1, node.maxConcurrent);
    const reliabilityNorm = Math.max(0, Math.min(1, node.reliabilityScore));
    const latencyNorm = 1 - Math.min(1, (node.networkRttMs || 60) / 180);
    const regionBonus = job.preferredRegion && node.region === job.preferredRegion ? 1 : 0;
    const capBonus =
      model.preferred_accelerator !== "cpu" &&
      node.capabilityTags.includes(model.preferred_accelerator)
        ? 0.25
        : 0;
    const retryPenalty = excludedIds.has(node.nodeId) ? -0.45 : 0;

    let score = 0;
    let reason = "";
    if (job.strategy === "latency") {
      score = latencyNorm * 0.6 + (1 - loadPenalty) * 0.25 + reliabilityNorm * 0.15 + capBonus + retryPenalty;
      reason = "Lowest RTT";
    } else if (job.strategy === "reliability") {
      score = reliabilityNorm * 0.65 + (1 - loadPenalty) * 0.2 + latencyNorm * 0.15 + capBonus + retryPenalty;
      reason = "Top reliability";
    } else if (job.strategy === "region") {
      score = regionBonus * 0.55 + latencyNorm * 0.2 + reliabilityNorm * 0.15 + (1 - loadPenalty) * 0.1 + capBonus + retryPenalty;
      reason = regionBonus ? "Region match" : "Cross-region fallback";
    } else {
      score =
        reliabilityNorm * 0.35 +
        latencyNorm * 0.25 +
        (1 - loadPenalty) * 0.25 +
        regionBonus * 0.15 +
        capBonus +
        retryPenalty;
      reason = "Balanced score";
    }

    return { node, score: Number(score.toFixed(3)), reason };
  }

  selectBestNode(job, excludedIds = new Set()) {
    const candidates = [];
    for (const node of this.nodes.values()) {
      const scored = this.scoreNode(node, job, excludedIds);
      if (scored) candidates.push(scored);
    }

    // Fallback to any active node if strict health gating emptied the pool
    if (candidates.length === 0) {
      for (const node of this.listActiveNodes()) {
        candidates.push({ node, score: 0.1, reason: "Fallback active" });
      }
    }
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => b.score - a.score);
    // Pick among top candidates softly to spread parallel load cleanly
    const topBand = candidates.slice(0, Math.min(3, candidates.length));
    topBand.sort((a, b) => a.node.activeTasks - b.node.activeTasks || b.score - a.score);
    return topBand[0];
  }

  _log(job, event, extra = {}, onEvent = null) {
    const entry = { ts: Date.now() / 1000, event, ...extra };
    job.liveLog.push(entry);
    if (typeof onEvent === "function") {
      onEvent(entry, job);
    }
  }

  _progress(job) {
    const done = job.assignments.filter((a) => a.status === "completed").length;
    return done / Math.max(1, job.totalFrames);
  }

  _recordHistory(job) {
    const retries = job.assignments.reduce((sum, a) => sum + Math.max(0, a.attempts - 1), 0);
    const summary = {
      sequence_id: job.sequenceId,
      prompt: job.prompt,
      status: job.status,
      strategy: job.strategy,
      priority: job.priority,
      model_id: job.modelId,
      total_frames: job.totalFrames,
      retries,
      elapsed: job.startedAt
        ? Number(((job.finishedAt || Date.now() / 1000) - job.startedAt).toFixed(3))
        : 0,
      merkle_root: job.sequenceProof ? job.sequenceProof.merkle_root : null,
      finished_at: job.finishedAt || Date.now() / 1000,
    };
    this.jobHistory = [
      summary,
      ...this.jobHistory.filter((h) => h.sequence_id !== summary.sequence_id),
    ].slice(0, this.maxHistory);
  }

  async runJob(sequenceId, retries = 2, options = {}) {
    const { onEvent = null, stepDelayRange = null } = options;
    const job = this.jobs.get(sequenceId);
    if (!job) {
      throw new Error(`Unknown sequence: ${sequenceId}`);
    }
    job.status = "running";
    job.startedAt = Date.now() / 1000;
    this._log(
      job,
      "job_started",
      {
        frames: job.totalFrames,
        strategy: job.strategy,
        priority: job.priority,
        model_id: job.modelId,
      },
      onEvent
    );

    if (this.listActiveNodes().length === 0) {
      job.status = "failed";
      job.finishedAt = Date.now() / 1000;
      this._log(job, "no_nodes", {}, onEvent);
      this._recordHistory(job);
      return job;
    }

    const work = async (assignment) => {
      // Duplicate task guard
      if (job.inFlightFrames.has(assignment.frameIndex)) {
        return assignment;
      }
      job.inFlightFrames.add(assignment.frameIndex);

      const failedNodeIds = new Set();
      try {
        for (let attempt = 0; attempt <= retries; attempt++) {
          if (job.cancelled) {
            assignment.status = "cancelled";
            return assignment;
          }
          if (Date.now() / 1000 > job.deadlineTs) {
            assignment.status = "failed";
            this._log(job, "deadline_exceeded", { frame: assignment.frameIndex }, onEvent);
            return assignment;
          }

          const picked = this.selectBestNode(job, failedNodeIds);
          if (!picked) {
            assignment.status = "failed";
            return assignment;
          }
          const { node, score, reason } = picked;
          const signedAssignment = signTaskAssignment(
            {
              sequenceId: job.sequenceId,
              frameIndex: assignment.frameIndex,
              promptHash: job.promptHash,
              nodeId: node.nodeId,
              attempt: attempt + 1,
              seed: assignment.seed,
              deadlineTs: job.deadlineTs,
              modelId: job.modelId,
            },
            this._privateKey
          );

          assignment.nodeId = node.nodeId;
          assignment.attempts += 1;
          assignment.status = "assigned";
          assignment.signedAssignment = signedAssignment;
          assignment.schedulerScore = score;
          assignment.schedulerReason = reason;

          this._log(
            job,
            "frame_assigned",
            {
              frame: assignment.frameIndex,
              node: node.nodeId,
              device: node.deviceName,
              region: node.region,
              attempt: assignment.attempts,
              score,
              reason,
            },
            onEvent
          );

          const delayMs = stepDelayRange
            ? stepDelayRange[0] + Math.random() * (stepDelayRange[1] - stepDelayRange[0])
            : null;

          const { payload, proof, latency } = await node.generateFrame(
            assignment.frameIndex,
            job.prompt,
            job.width,
            job.height,
            assignment.seed,
            delayMs,
            {
              assignment: signedAssignment,
              coordinatorPublicKey: this.publicKey,
              sequenceId: job.sequenceId,
            }
          );

          if (job.cancelled) {
            assignment.status = "cancelled";
            return assignment;
          }

          if (payload !== null && proof !== null) {
            const proofOk = verifyFrameProof(proof, payload, null, {
              replayGuard: this.replayGuard,
              expectedPublicKeyPem: node.publicKeyPem,
              checkSkew: true,
            });
            if (!proofOk) {
              failedNodeIds.add(node.nodeId);
              this._log(
                job,
                "frame_failed",
                {
                  frame: assignment.frameIndex,
                  node: node.nodeId,
                  device: node.deviceName,
                  region: node.region,
                  attempt: assignment.attempts,
                  reason: "Signature/replay check failed",
                },
                onEvent
              );
              continue;
            }

            assignment.payload = payload;
            assignment.proof = proof;
            assignment.latency = latency;
            assignment.status = "completed";
            this._log(
              job,
              "frame_completed",
              {
                frame: assignment.frameIndex,
                node: node.nodeId,
                device: node.deviceName,
                region: node.region,
                latency: Number(latency.toFixed(4)),
                content_hash: proof.content_hash.slice(0, 16),
                attempt: assignment.attempts,
              },
              onEvent
            );
            return assignment;
          }

          failedNodeIds.add(node.nodeId);
          this._log(
            job,
            "frame_failed",
            {
              frame: assignment.frameIndex,
              node: node.nodeId,
              device: node.deviceName,
              region: node.region,
              attempt: assignment.attempts,
            },
            onEvent
          );
        }
        assignment.status = "failed";
        return assignment;
      } finally {
        job.inFlightFrames.delete(assignment.frameIndex);
      }
    };

    const queue = [...job.assignments];
    const workerCount = Math.min(this.maxWorkers, queue.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (queue.length > 0 && !job.cancelled) {
        const assignment = queue.shift();
        await work(assignment);
      }
    });
    await Promise.all(workers);

    if (job.cancelled) {
      for (const a of job.assignments) {
        if (a.status === "pending" || a.status === "assigned") {
          a.status = "cancelled";
        }
      }
      job.status = "cancelled";
      job.finishedAt = Date.now() / 1000;
      this._recordHistory(job);
      return job;
    }

    // Assemble & verify complete sequence
    job.status = "assembling";
    this._log(job, "assembling", { frames: job.totalFrames }, onEvent);
    const completed = job.assignments.filter((a) => a.status === "completed");
    if (completed.length < job.totalFrames) {
      job.status = "failed";
      job.finishedAt = Date.now() / 1000;
      this._log(
        job,
        "incomplete",
        { completed: completed.length, total: job.totalFrames },
        onEvent
      );
      this._recordHistory(job);
      return job;
    }

    const sorted = [...job.assignments].sort((a, b) => a.frameIndex - b.frameIndex);
    const orderedPayloads = sorted.map((a) => a.payload);
    const orderedProofs = sorted.map((a) => a.proof);

    const seqProof = buildSequenceProof(job.sequenceId, orderedPayloads, orderedProofs, {
      coordinatorKeyFingerprint: this.keyFingerprint,
      promptHash: job.promptHash,
      modelId: job.modelId,
    });
    const { ok, message } = verifySequenceProof(seqProof, orderedPayloads, null, {
      nodeKeyMap: this.nodeKeyMap(),
    });
    job.sequenceProof = seqProof;

    if (ok) {
      job.status = "verified";
      job.finishedAt = Date.now() / 1000;
      this._log(job, "verified", { merkle_root: seqProof.merkle_root.slice(0, 24) }, onEvent);
    } else {
      job.status = "failed";
      job.finishedAt = Date.now() / 1000;
      this._log(job, "verification_failed", { reason: message }, onEvent);
    }

    this._recordHistory(job);
    return job;
  }

  directorView(sequenceId) {
    const job = this.jobs.get(sequenceId);
    if (!job) {
      return { error: "unknown sequence" };
    }
    const frames = job.assignments.map((a) => {
      const node = a.nodeId ? this.nodes.get(a.nodeId) : null;
      return {
        index: a.frameIndex,
        seed: a.seed,
        status: a.status,
        node_id: a.nodeId,
        device: node ? node.deviceName : null,
        region: node ? node.region : null,
        capability: node ? node.capability : null,
        attempts: a.attempts,
        scheduler_score: a.schedulerScore,
        scheduler_reason: a.schedulerReason,
        latency: a.latency ? Number(a.latency.toFixed(4)) : null,
        hash: a.proof ? a.proof.content_hash.slice(0, 20) : null,
        full_hash: a.proof ? a.proof.content_hash : null,
        algorithm: a.proof ? a.proof.algorithm : null,
      };
    });
    const elapsed = job.startedAt
      ? Number(((job.finishedAt || Date.now() / 1000) - job.startedAt).toFixed(3))
      : 0;
    const retriesTotal = job.assignments.reduce((sum, a) => sum + Math.max(0, a.attempts - 1), 0);
    return {
      sequence_id: job.sequenceId,
      prompt: job.prompt,
      prompt_hash: job.promptHash,
      strategy: job.strategy,
      priority: job.priority,
      model_id: job.modelId,
      base_seed: job.baseSeed,
      status: job.status,
      progress: Number(this._progress(job).toFixed(3)),
      total_frames: job.totalFrames,
      retries_total: retriesTotal,
      frames,
      merkle_root: job.sequenceProof ? job.sequenceProof.merkle_root : null,
      assembled_hash: job.sequenceProof ? job.sequenceProof.assembled_hash : null,
      proof_version: job.sequenceProof ? job.sequenceProof.version : "2.0.0",
      coordinator_key_fingerprint: this.keyFingerprint,
      live_log_tail: job.liveLog.slice(-24),
      nodes_online: this.listActiveNodes().length,
      nodes_total: this.nodes.size,
      replay_guard_nonces: this.replayGuard.size(),
      elapsed,
    };
  }
}
