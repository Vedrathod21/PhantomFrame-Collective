/**
 * PhantomFrame Collective — Express Server (v2)
 * Serves the Cloud Dynasty Command Center, real-time SSE stream, intelligent scheduler,
 * Ed25519-signed task/result proofs, node telemetry API, model registry, P2P blueprint,
 * security rate limiting, and structured audit trail on port 3000.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

import {
  computeMerklePath,
  verifyMerklePath,
  verifySequenceProof,
  verifyTaskAssignment,
} from "./src/cryptoProof.js";
import { PhoneNode } from "./src/node.js";
import { Coordinator } from "./src/coordinator.js";
import { listComputeAdapters } from "./src/computeEngine.js";
import { ModelRegistry } from "./src/modelRegistry.js";
import { createChunkedTransfer, getTransportStatus, reassembleChunks } from "./src/p2pLayer.js";
import { AuditLog } from "./src/auditLog.js";
import {
  ALLOWED_PRIORITIES,
  ALLOWED_REGIONS,
  ALLOWED_STRATEGIES,
  clampNumber,
  createRateLimiter,
  sanitizeText,
  securityHeaders,
} from "./src/security.js";
import { DEFAULT_DEVICES, DEFAULT_PROMPT, runDemo } from "./src/demoRun.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const IS_VERCEL = process.env.VERCEL === "1";

const FEATURE_FLAGS = {
  experimental_webrtc_signaling: process.env.FF_EXPERIMENTAL_WEBRTC_SIGNALING === "true",
  strict_health_gating: process.env.FF_STRICT_HEALTH_GATING !== "false",
};

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(securityHeaders);
app.use(express.json({ limit: "64kb" }));

const audit = new AuditLog(300);
const modelRegistry = new ModelRegistry();
const coordinator = new Coordinator(6, {
  strictHealthGating: FEATURE_FLAGS.strict_health_gating,
  modelRegistry,
});

for (const [name, cap, region, rel, telemetry] of DEFAULT_DEVICES) {
  const node = PhoneNode.create(name, cap, region, rel, telemetry);
  coordinator.registerNode(node);
}

let activeJobId = null;
let jobRunning = false;
let latestRun = await runDemo({
  coordinator,
  prompt: DEFAULT_PROMPT,
  totalFrames: 16,
  strategy: "balanced",
  stepDelayRange: [0, 0],
});
activeJobId = latestRun.job.sequenceId;
audit.record("system", "boot_initialized", {
  coordinator_key: coordinator.keyFingerprint,
  nodes: coordinator.nodes.size,
  initial_sequence: activeJobId,
  initial_status: latestRun.job.status,
});

// Rate limiters (zero external deps, tuned for interactive use)
const apiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 180,
  bucket: "api",
  onLimit: (info) => audit.record("security", "rate_limit_hit", info, "warn"),
});
const mutationLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  bucket: "mutation",
  onLimit: (info) => audit.record("security", "rate_limit_hit", info, "warn"),
});

// SSE broadcast clients
const sseClients = new Set();

function broadcast(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function currentDirector() {
  if (activeJobId && coordinator.jobs.has(activeJobId)) {
    return coordinator.directorView(activeJobId);
  }
  return latestRun.director;
}

function currentJob() {
  if (activeJobId && coordinator.jobs.has(activeJobId)) {
    return coordinator.jobs.get(activeJobId);
  }
  return latestRun.job;
}

function nodesPayload() {
  return [...coordinator.nodes.values()].map((n) => n.toStatus());
}

// Static assets
app.use("/demo", express.static(path.join(__dirname, "demo")));
app.use("/branding", express.static(path.join(__dirname, "branding")));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use("/api", apiLimiter);

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    version: "2.0.0",
    runtime_mode: IS_VERCEL ? "serverless" : "persistent",
    sequence_id: activeJobId,
    running: jobRunning,
    coordinator_key_fingerprint: coordinator.keyFingerprint,
  });
});

app.get("/api/system/status", (_req, res) => {
  const nodes = nodesPayload();
  const activeCount = nodes.filter((n) => n.active).length;
  const healthyCount = nodes.filter((n) => n.health === "healthy").length;

  res.json({
    version: "2.0.0",
    runtime_mode: IS_VERCEL ? "serverless" : "persistent",
    coordinator_key_fingerprint: coordinator.keyFingerprint,
    feature_flags: FEATURE_FLAGS,
    replay_guard_nonces: coordinator.replayGuard.size(),
    transport: getTransportStatus({
      experimentalWebRtc: FEATURE_FLAGS.experimental_webrtc_signaling,
    }),
    audit_summary: audit.summary(),
    nodes: { total: nodes.length, active: activeCount, healthy: healthyCount },
    compute_adapters: listComputeAdapters(),
    subsystems: [
      {
        name: "Ed25519 Signed Assignments & Results",
        status: "implemented",
        detail: "Per-node and coordinator asymmetric keys generated via node:crypto with signature & replay verification.",
      },
      {
        name: "SHA-256 & Binary Merkle Proofs",
        status: "implemented",
        detail: "Full sequence hashing, Merkle root, inclusion path verification, and tamper detection.",
      },
      {
        name: "Intelligent Scored Scheduler",
        status: "implemented",
        detail: "Health gating, reliability EMA, latency/region/balanced scoring, retries, cancellation, and duplicate guards.",
      },
      {
        name: "Security Controls & Audit Trail",
        status: "implemented",
        detail: "No hardcoded secrets, timing-safe comparisons, sliding-window rate limiting, input validation, and structured audit log.",
      },
      {
        name: "Phone NPU / GPU Execution",
        status: "simulated",
        detail: "Deterministic binary frame descriptors emulate edge compute; no physical NPU/GPU inference runs yet.",
      },
      {
        name: "Hardware TEE Attestation",
        status: "planned",
        detail: "Keystore / App Attest silicon proof requires native Android/iOS client integration.",
      },
      {
        name: "ONNX / LiteRT / Core ML / WebGPU",
        status: "interface-ready",
        detail: "Compute HAL and versioned Model Registry contracts defined; native runtimes not bundled.",
      },
      {
        name: "Direct WebRTC Peer Mesh",
        status: "interface-ready",
        detail: "Chunked SHA-256 integrity layer implemented; active runtime uses HTTP/SSE relay fallback.",
      },
    ],
  });
});

app.get("/api/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("X-Accel-Buffering", "no");

  const snapshot = {
    runtime_mode: IS_VERCEL ? "serverless" : "persistent",
    director: currentDirector(),
    nodes: nodesPayload(),
    jobs: coordinator.jobHistory,
    audit: audit.list({ limit: 40 }),
    running: jobRunning,
  };

  if (IS_VERCEL) {
    res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
    res.end();
    return;
  }

  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 20000);

  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

app.get("/api/director", (_req, res) => {
  res.json({
    ...currentDirector(),
    running: jobRunning,
  });
});

app.get("/api/jobs", (_req, res) => {
  res.json({
    active_sequence_id: activeJobId,
    running: jobRunning,
    history: coordinator.jobHistory,
  });
});

app.post("/api/jobs/:id/cancel", mutationLimiter, (req, res) => {
  const job = coordinator.cancelJob(req.params.id);
  if (!job) {
    return res.status(404).json({ error: "Job not found" });
  }
  audit.record("job", "cancelled_by_user", { sequence_id: job.sequenceId }, "warn");
  const payload = {
    running: jobRunning,
    director: coordinator.directorView(job.sequenceId),
    nodes: nodesPayload(),
    jobs: coordinator.jobHistory,
    audit: audit.list({ limit: 40 }),
  };
  broadcast("job_state", payload);
  return res.json({ ok: true, sequence_id: job.sequenceId, status: job.status, ...payload });
});

app.get("/api/nodes", (_req, res) => {
  res.json(nodesPayload());
});

app.get("/api/nodes/:id", (req, res) => {
  const node = coordinator.nodes.get(req.params.id);
  if (!node) {
    return res.status(404).json({ error: "Node not found" });
  }
  return res.json(node.toStatus({ includeHistory: true }));
});

app.post("/api/nodes", mutationLimiter, (req, res) => {
  const deviceName = sanitizeText(req.body?.device_name, { maxLen: 40 });
  if (!deviceName || deviceName.length < 2) {
    return res.status(400).json({ error: "Enter a device name (at least 2 characters)." });
  }

  const capability = sanitizeText(req.body?.capability, {
    maxLen: 60,
    fallback: "npu:webgpu|gpu:mobile",
  });
  const rawRegion = sanitizeText(req.body?.region, { maxLen: 20, fallback: "asia-south" });
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : "asia-south";
  const reliability = clampNumber(req.body?.reliability, 0.5, 1.0, 0.96);
  const batteryPct = Math.round(clampNumber(req.body?.battery_pct, 5, 100, 88));
  const temperatureC = Math.round(clampNumber(req.body?.temperature_c, 20, 60, 32));
  const ramAvailableMb = Math.round(clampNumber(req.body?.ram_available_mb, 256, 32768, 4096));
  const networkRttMs = Math.round(clampNumber(req.body?.network_rtt_ms, 5, 400, 42));
  const charging = Boolean(req.body?.charging);

  const node = PhoneNode.create(deviceName, capability, region, reliability, {
    batteryPct,
    charging,
    temperatureC,
    ramAvailableMb,
    networkRttMs,
  });
  coordinator.registerNode(node);

  audit.record("node", "registered", {
    node_id: node.nodeId,
    device_name: node.deviceName,
    region: node.region,
    key_fingerprint: node.keyFingerprint,
  });

  const nodes = nodesPayload();
  const payload = {
    nodes,
    director: currentDirector(),
    audit: audit.list({ limit: 40 }),
  };
  broadcast("nodes", payload);
  return res.status(201).json({ node: node.toStatus(), ...payload });
});

app.patch("/api/nodes/:id", mutationLimiter, (req, res) => {
  const patch = {};
  if (typeof req.body?.active === "boolean") patch.active = req.body.active;
  if (typeof req.body?.charging === "boolean") patch.charging = req.body.charging;
  if (req.body?.battery_pct !== undefined) patch.battery_pct = Number(req.body.battery_pct);
  if (req.body?.temperature_c !== undefined) patch.temperature_c = Number(req.body.temperature_c);
  if (req.body?.max_concurrent !== undefined) patch.max_concurrent = Number(req.body.max_concurrent);

  const node = coordinator.updateNode(req.params.id, patch);
  if (!node) {
    return res.status(404).json({ error: "Node not found" });
  }

  audit.record("node", "updated", {
    node_id: node.nodeId,
    active: node.active,
    health: node.healthStatus(),
  });

  const nodes = nodesPayload();
  const payload = {
    nodes,
    director: currentDirector(),
    audit: audit.list({ limit: 40 }),
  };
  broadcast("nodes", payload);
  return res.json({ node: node.toStatus(), ...payload });
});

app.delete("/api/nodes/:id", mutationLimiter, (req, res) => {
  const removed = coordinator.removeNode(req.params.id);
  if (!removed) {
    return res.status(404).json({ error: "Node not found" });
  }
  audit.record("node", "removed", { node_id: req.params.id }, "warn");
  const nodes = nodesPayload();
  const payload = {
    nodes,
    director: currentDirector(),
    audit: audit.list({ limit: 40 }),
  };
  broadcast("nodes", payload);
  return res.json({ ok: true, ...payload });
});

app.get("/api/models", (_req, res) => {
  const nodeStatuses = nodesPayload();
  const models = modelRegistry.list().map((m) => {
    const summary = modelRegistry.summarizeCompatibility(m.id, nodeStatuses);
    return {
      ...m,
      compatible_nodes: summary.compatible_count,
      preferred_nodes: summary.preferred_count,
      total_nodes: summary.total_nodes,
    };
  });
  res.json({ models, adapters: listComputeAdapters() });
});

app.post("/api/models/compatibility", (req, res) => {
  const modelId = sanitizeText(req.body?.model_id, { maxLen: 40, fallback: "pf-frame-sim" });
  const summary = modelRegistry.summarizeCompatibility(modelId, nodesPayload());
  res.json(summary);
});

app.get("/api/p2p/status", (_req, res) => {
  const status = getTransportStatus({
    experimentalWebRtc: FEATURE_FLAGS.experimental_webrtc_signaling,
  });
  // Demonstrate real chunk integrity check on frame 0 payload if available
  const job = currentJob();
  const samplePayload = job?.assignments?.find((a) => a.payload)?.payload || null;
  let chunkCheck = null;
  if (samplePayload) {
    const transfer = createChunkedTransfer(samplePayload, 48);
    const reassembled = reassembleChunks(transfer.chunks, transfer.payload_sha256);
    chunkCheck = {
      total_bytes: transfer.total_bytes,
      total_chunks: transfer.total_chunks,
      chunk_size: transfer.chunk_size,
      integrity_verified: reassembled.ok,
      payload_sha256_prefix: transfer.payload_sha256.slice(0, 16),
    };
  }
  res.json({ ...status, chunk_self_check: chunkCheck });
});

app.get("/api/audit", (req, res) => {
  const limit = clampNumber(req.query.limit, 1, 200, 60);
  const category = sanitizeText(req.query.category, { maxLen: 20, fallback: "all" });
  const severity = sanitizeText(req.query.severity, { maxLen: 20, fallback: "all" });
  res.json({
    summary: audit.summary(),
    entries: audit.list({ limit, category, severity }),
  });
});

app.get("/api/proof", (_req, res) => {
  const job = currentJob();
  if (!job?.sequenceProof) {
    return res.status(404).json({ error: "No sequence proof available" });
  }
  return res.json(job.sequenceProof);
});

app.get("/api/proof/:frameIndex", (req, res) => {
  const job = currentJob();
  const idx = Number(req.params.frameIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= job.totalFrames) {
    return res.status(400).json({ error: "Invalid frame index" });
  }
  if (!job.sequenceProof) {
    return res.status(404).json({ error: "Sequence proof is still assembling" });
  }
  const proof = job.sequenceProof.frame_proofs.find((p) => p.frame_index === idx);
  if (!proof) {
    return res.status(404).json({ error: "Frame proof not found" });
  }
  const leafHashes = job.sequenceProof.frame_proofs.map((p) => p.content_hash);
  const merklePath = computeMerklePath(leafHashes, idx);
  const pathValid = verifyMerklePath(
    proof.content_hash,
    merklePath,
    job.sequenceProof.merkle_root
  );
  const assignment = job.assignments.find((a) => a.frameIndex === idx);
  const node = assignment?.nodeId ? coordinator.nodes.get(assignment.nodeId) : null;
  const assignmentValid = assignment?.signedAssignment
    ? verifyTaskAssignment(assignment.signedAssignment, coordinator.publicKey)
    : false;

  return res.json({
    sequence_id: job.sequenceId,
    merkle_root: job.sequenceProof.merkle_root,
    coordinator_key_fingerprint: coordinator.keyFingerprint,
    proof,
    merkle_path: merklePath,
    path_valid: pathValid,
    assignment_signature_valid: assignmentValid,
    scheduler_score: assignment?.schedulerScore ?? null,
    scheduler_reason: assignment?.schedulerReason ?? null,
    seed: assignment?.seed ?? null,
    device: node ? node.deviceName : null,
    region: node ? node.region : null,
    node_key_fingerprint: node ? node.keyFingerprint : null,
    attempts: assignment?.attempts ?? 0,
    latency: assignment?.latency ? Number(assignment.latency.toFixed(4)) : null,
    payload_preview: assignment?.payload
      ? assignment.payload.subarray(0, 96).toString("utf-8").replace(/[^\x20-\x7E]/g, ".")
      : null,
  });
});

app.get("/api/log", (_req, res) => {
  const job = currentJob();
  res.json(job ? job.liveLog : []);
});

app.post("/api/demo/run", mutationLimiter, async (req, res) => {
  if (jobRunning) {
    return res.status(409).json({ error: "A sequence is already generating." });
  }
  const prompt = sanitizeText(req.body?.prompt, { maxLen: 220, fallback: DEFAULT_PROMPT });
  const totalFrames = Math.round(clampNumber(req.body?.total_frames, 4, 24, 16));
  const retries = Math.round(clampNumber(req.body?.retries, 0, 4, 2));
  const rawStrategy = sanitizeText(req.body?.strategy, { maxLen: 20, fallback: "balanced" });
  const strategy = ALLOWED_STRATEGIES.has(rawStrategy) ? rawStrategy : "balanced";
  const rawPriority = sanitizeText(req.body?.priority, { maxLen: 16, fallback: "normal" });
  const priority = ALLOWED_PRIORITIES.has(rawPriority) ? rawPriority : "normal";
  const rawRegion = sanitizeText(req.body?.preferred_region, { maxLen: 20, fallback: "" });
  const preferredRegion = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : null;
  const modelId = sanitizeText(req.body?.model_id, { maxLen: 40, fallback: "pf-frame-sim" });
  const seed = Number.isInteger(Number(req.body?.seed))
    ? Math.max(0, Math.min(999999, Number(req.body.seed)))
    : Math.floor(Math.random() * 9000) + 1000;

  const job = coordinator.createJob(prompt, totalFrames, 128, 72, {
    strategy,
    priority,
    preferredRegion,
    modelId,
    seed,
  });
  activeJobId = job.sequenceId;
  jobRunning = true;

  audit.record("job", "started", {
    sequence_id: job.sequenceId,
    frames: totalFrames,
    strategy,
    priority,
    model_id: modelId,
    seed,
  });

  // Serverless platforms (e.g. Vercel) freeze the runtime once a response finishes,
  // so complete the sequence inline before returning 200.
  if (IS_VERCEL) {
    try {
      const result = await coordinator.runJob(job.sequenceId, retries, {
        stepDelayRange: [0, 0],
      });
      const director = coordinator.directorView(result.sequenceId);
      let reverify = null;
      if (result.status === "verified" && result.sequenceProof) {
        const orderedPayloads = [...result.assignments]
          .sort((a, b) => a.frameIndex - b.frameIndex)
          .map((a) => a.payload);
        reverify = verifySequenceProof(result.sequenceProof, orderedPayloads, null, {
          nodeKeyMap: coordinator.nodeKeyMap(),
        });
      }
      latestRun = {
        coordinator,
        job: result,
        director,
        proof: result.sequenceProof,
        liveLog: result.liveLog,
        reverify,
      };
      audit.record(
        "job",
        `finished_${result.status}`,
        {
          sequence_id: result.sequenceId,
          elapsed: director.elapsed,
          retries: director.retries_total,
        },
        result.status === "verified" ? "info" : "warn"
      );
      return res.status(200).json({
        sequence_id: result.sequenceId,
        status: result.status,
        runtime_mode: "serverless",
        total_frames: totalFrames,
        strategy,
        priority,
        seed,
        prompt,
        director,
        nodes: nodesPayload(),
        jobs: coordinator.jobHistory,
        audit: audit.list({ limit: 40 }),
        running: false,
      });
    } catch (err) {
      console.error("Failed to run sequence:", err);
      audit.record("job", "error", { message: err.message }, "alert");
      return res.status(500).json({ error: "Sequence execution failed." });
    } finally {
      jobRunning = false;
    }
  }

  res.status(202).json({
    sequence_id: job.sequenceId,
    status: "running",
    runtime_mode: "persistent",
    total_frames: totalFrames,
    strategy,
    priority,
    seed,
    prompt,
  });

  broadcast("job_state", {
    running: true,
    director: coordinator.directorView(job.sequenceId),
    nodes: nodesPayload(),
    jobs: coordinator.jobHistory,
    audit: audit.list({ limit: 40 }),
  });

  try {
    const result = await coordinator.runJob(job.sequenceId, retries, {
      stepDelayRange: [240, 560],
      onEvent: (entry, j) => {
        broadcast("frame_event", {
          entry,
          director: coordinator.directorView(j.sequenceId),
          nodes: nodesPayload(),
        });
      },
    });
    const director = coordinator.directorView(result.sequenceId);
    let reverify = null;
    if (result.status === "verified" && result.sequenceProof) {
      const orderedPayloads = [...result.assignments]
        .sort((a, b) => a.frameIndex - b.frameIndex)
        .map((a) => a.payload);
      reverify = verifySequenceProof(result.sequenceProof, orderedPayloads, null, {
        nodeKeyMap: coordinator.nodeKeyMap(),
      });
    }
    latestRun = {
      coordinator,
      job: result,
      director,
      proof: result.sequenceProof,
      liveLog: result.liveLog,
      reverify,
    };
    audit.record(
      "job",
      `finished_${result.status}`,
      {
        sequence_id: result.sequenceId,
        elapsed: director.elapsed,
        retries: director.retries_total,
      },
      result.status === "verified" ? "info" : "warn"
    );
  } catch (err) {
    console.error("Failed to run sequence:", err);
    audit.record("job", "error", { message: err.message }, "alert");
  } finally {
    jobRunning = false;
    broadcast("job_complete", {
      running: false,
      director: currentDirector(),
      nodes: nodesPayload(),
      jobs: coordinator.jobHistory,
      audit: audit.list({ limit: 40 }),
    });
  }
});

app.post("/api/proof/verify", mutationLimiter, (req, res) => {
  const job = currentJob();
  if (!job?.sequenceProof) {
    return res.status(404).json({ ok: false, message: "No proof available" });
  }
  const orderedPayloads = [...job.assignments]
    .sort((a, b) => a.frameIndex - b.frameIndex)
    .map((a) => Buffer.from(a.payload));

  const tamperIdx = req.body?.tamper_frame_index;
  let tampered = false;
  if (Number.isInteger(tamperIdx) && tamperIdx >= 0 && tamperIdx < orderedPayloads.length) {
    const copy = Buffer.from(orderedPayloads[tamperIdx]);
    if (copy.length > 0) {
      copy[copy.length - 1] ^= 0xff;
    }
    orderedPayloads[tamperIdx] = copy;
    tampered = true;
  }

  const result = verifySequenceProof(job.sequenceProof, orderedPayloads, null, {
    nodeKeyMap: coordinator.nodeKeyMap(),
  });
  audit.record(
    "crypto",
    tampered ? "tamper_test_executed" : "sequence_verified",
    { sequence_id: job.sequenceId, ok: result.ok, tamper_frame_index: tampered ? tamperIdx : null },
    result.ok ? "info" : "warn"
  );
  const recentAudit = audit.list({ limit: 40 });
  broadcast("audit", { audit: recentAudit });

  return res.json({
    ...result,
    tampered,
    tamper_frame_index: tampered ? tamperIdx : null,
    audit: recentAudit,
  });
});

// Safe global error handler (never leaks stack traces)
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  console.error("Unhandled server error:", err);
  audit.record("security", "unhandled_error", { message: "Request error handled" }, "alert");
  return res.status(500).json({ error: "Internal server error" });
});

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (!IS_VERCEL && isDirectRun) {
  app.listen(PORT, HOST, () => {
    console.log(`PhantomFrame Collective v2 running at http://${HOST}:${PORT}`);
  });
}

export default app;
