/**
 * PhantomFrame Collective — Coordinator
 * Assigns frames to volunteer phone nodes, collects proofs, reassembles sequence.
 * All compute happens on nodes; coordinator only schedules and verifies.
 */

import crypto from "node:crypto";
import { buildSequenceProof, verifySequenceProof } from "./cryptoProof.js";

export class Coordinator {
  constructor(maxWorkers = 8) {
    this.nodes = new Map();
    this.jobs = new Map();
    this.maxWorkers = maxWorkers;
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

  removeNode(nodeId) {
    return this.nodes.delete(nodeId);
  }

  listActiveNodes() {
    return [...this.nodes.values()].filter((n) => n.active);
  }

  createJob(prompt, totalFrames = 24, width = 128, height = 72) {
    const sid = `seq-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const assignments = Array.from({ length: totalFrames }, (_, i) => ({
      frameIndex: i,
      nodeId: null,
      status: "pending", // pending | assigned | completed | failed
      payload: null,
      proof: null,
      latency: 0.0,
      attempts: 0,
    }));
    const job = {
      sequenceId: sid,
      prompt,
      totalFrames,
      width,
      height,
      assignments,
      status: "created", // created | running | assembling | verified | failed
      sequenceProof: null,
      startedAt: 0.0,
      finishedAt: 0.0,
      liveLog: [],
    };
    this.jobs.set(sid, job);
    return job;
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

  async runJob(sequenceId, retries = 2, options = {}) {
    const { onEvent = null, stepDelayRange = null } = options;
    const job = this.jobs.get(sequenceId);
    if (!job) {
      throw new Error(`Unknown sequence: ${sequenceId}`);
    }
    job.status = "running";
    job.startedAt = Date.now() / 1000;
    this._log(job, "job_started", { frames: job.totalFrames }, onEvent);

    const active = this.listActiveNodes();
    if (active.length === 0) {
      job.status = "failed";
      job.finishedAt = Date.now() / 1000;
      this._log(job, "no_nodes", {}, onEvent);
      return job;
    }

    const nodeList = [...active];
    let nodeIdx = 0;

    const work = async (assignment) => {
      for (let attempt = 0; attempt <= retries; attempt++) {
        if (nodeList.length === 0) {
          assignment.status = "failed";
          return assignment;
        }
        const node = nodeList[nodeIdx % nodeList.length];
        nodeIdx += 1;
        assignment.nodeId = node.nodeId;
        assignment.attempts += 1;
        assignment.status = "assigned";
        this._log(
          job,
          "frame_assigned",
          {
            frame: assignment.frameIndex,
            node: node.nodeId,
            device: node.deviceName,
            region: node.region,
            attempt: assignment.attempts,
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
          null,
          delayMs
        );

        if (payload !== null && proof !== null) {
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
    };

    // Bounded worker pool mirroring ThreadPoolExecutor(max_workers=...)
    const queue = [...job.assignments];
    const workerCount = Math.min(this.maxWorkers, queue.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (queue.length > 0) {
        const assignment = queue.shift();
        await work(assignment);
      }
    });
    await Promise.all(workers);

    // Assemble
    job.status = "assembling";
    this._log(job, "assembling", { frames: job.totalFrames }, onEvent);
    const completed = job.assignments.filter((a) => a.status === "completed");
    if (completed.length < job.totalFrames) {
      job.status = "failed";
      job.finishedAt = Date.now() / 1000;
      this._log(
        job,
        "incomplete",
        {
          completed: completed.length,
          total: job.totalFrames,
        },
        onEvent
      );
      return job;
    }

    const sorted = [...job.assignments].sort((a, b) => a.frameIndex - b.frameIndex);
    const orderedPayloads = sorted.map((a) => a.payload);
    const orderedProofs = sorted.map((a) => a.proof);

    const seqProof = buildSequenceProof(job.sequenceId, orderedPayloads, orderedProofs);
    const { ok, message } = verifySequenceProof(seqProof, orderedPayloads);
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
        status: a.status,
        node_id: a.nodeId,
        device: node ? node.deviceName : null,
        region: node ? node.region : null,
        capability: node ? node.capability : null,
        attempts: a.attempts,
        latency: a.latency ? Number(a.latency.toFixed(4)) : null,
        hash: a.proof ? a.proof.content_hash.slice(0, 20) : null,
        full_hash: a.proof ? a.proof.content_hash : null,
      };
    });
    const elapsed = job.startedAt
      ? Number(((job.finishedAt || Date.now() / 1000) - job.startedAt).toFixed(3))
      : 0;
    return {
      sequence_id: job.sequenceId,
      prompt: job.prompt,
      status: job.status,
      progress: Number(this._progress(job).toFixed(3)),
      total_frames: job.totalFrames,
      frames,
      merkle_root: job.sequenceProof ? job.sequenceProof.merkle_root : null,
      assembled_hash: job.sequenceProof ? job.sequenceProof.assembled_hash : null,
      live_log_tail: job.liveLog.slice(-18),
      nodes_online: this.listActiveNodes().length,
      nodes_total: this.nodes.size,
      elapsed,
    };
  }
}
