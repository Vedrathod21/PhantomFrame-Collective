/**
 * PhantomFrame Collective — Express Server
 * Serves the live mobile-ready Director View, real-time SSE stream,
 * volunteer phone node donation API, and cryptographic proof verifier on port 3000.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

import {
  computeMerklePath,
  verifyMerklePath,
  verifySequenceProof,
} from "./src/cryptoProof.js";
import { PhoneNode } from "./src/node.js";
import {
  createDemoCoordinator,
  runDemo,
  DEFAULT_PROMPT,
} from "./src/demoRun.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const ALLOWED_REGIONS = new Set([
  "us-west",
  "us-central",
  "us-east",
  "latam",
  "eu-west",
  "eu-central",
  "asia-south",
  "asia-east",
  "ap-southeast",
]);

const app = express();
app.use(express.json({ limit: "64kb" }));

const coordinator = createDemoCoordinator();
let activeJobId = null;
let jobRunning = false;
let latestRun = await runDemo({ coordinator, prompt: DEFAULT_PROMPT, totalFrames: 16 });
activeJobId = latestRun.job.sequenceId;

// Connected SSE director clients (desktop & mobile devices watching live)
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

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", sequence_id: activeJobId, running: jobRunning });
});

app.get("/api/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(
    `event: snapshot\ndata: ${JSON.stringify({
      director: currentDirector(),
      nodes: nodesPayload(),
      running: jobRunning,
    })}\n\n`
  );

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

app.get("/api/nodes", (_req, res) => {
  res.json(nodesPayload());
});

app.post("/api/nodes", (req, res) => {
  const rawName = typeof req.body?.device_name === "string" ? req.body.device_name.trim() : "";
  const rawCap = typeof req.body?.capability === "string" ? req.body.capability.trim() : "";
  const rawRegion = typeof req.body?.region === "string" ? req.body.region.trim() : "asia-south";
  const rawRel = Number(req.body?.reliability);

  if (!rawName || rawName.length < 2) {
    return res.status(400).json({ error: "Enter a device name (at least 2 characters)." });
  }

  const deviceName = rawName.slice(0, 40);
  const capability = (rawCap || "npu:webgpu|gpu:mobile").slice(0, 60);
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : "asia-south";
  const reliability = Number.isFinite(rawRel)
    ? Math.max(0.5, Math.min(1.0, rawRel))
    : 0.96;

  const node = PhoneNode.create(deviceName, capability, region, reliability);
  coordinator.registerNode(node);

  const nodes = nodesPayload();
  broadcast("nodes", { nodes, director: currentDirector() });
  return res.status(201).json({ node: node.toStatus(), nodes });
});

app.patch("/api/nodes/:id", (req, res) => {
  const node = coordinator.nodes.get(req.params.id);
  if (!node) {
    return res.status(404).json({ error: "Node not found" });
  }
  if (typeof req.body?.active === "boolean") {
    coordinator.setNodeActive(node.nodeId, req.body.active);
  }
  const nodes = nodesPayload();
  broadcast("nodes", { nodes, director: currentDirector() });
  return res.json({ node: node.toStatus(), nodes });
});

app.delete("/api/nodes/:id", (req, res) => {
  const removed = coordinator.removeNode(req.params.id);
  if (!removed) {
    return res.status(404).json({ error: "Node not found" });
  }
  const nodes = nodesPayload();
  broadcast("nodes", { nodes, director: currentDirector() });
  return res.json({ ok: true, nodes });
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

  return res.json({
    sequence_id: job.sequenceId,
    merkle_root: job.sequenceProof.merkle_root,
    proof,
    merkle_path: merklePath,
    path_valid: pathValid,
    device: node ? node.deviceName : null,
    region: node ? node.region : null,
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

app.post("/api/demo/run", async (req, res) => {
  if (jobRunning) {
    return res.status(409).json({ error: "A sequence is already generating." });
  }
  const prompt =
    typeof req.body?.prompt === "string" && req.body.prompt.trim().length > 0
      ? req.body.prompt.trim().slice(0, 220)
      : DEFAULT_PROMPT;
  const rawFrames = Number(req.body?.total_frames);
  const totalFrames = Number.isFinite(rawFrames)
    ? Math.max(4, Math.min(24, Math.floor(rawFrames)))
    : 16;
  const rawRetries = Number(req.body?.retries);
  const retries = Number.isFinite(rawRetries)
    ? Math.max(0, Math.min(4, Math.floor(rawRetries)))
    : 2;

  const job = coordinator.createJob(prompt, totalFrames, 128, 72);
  activeJobId = job.sequenceId;
  jobRunning = true;

  // Return immediately so the Director View can stream every frame live via SSE
  res.status(202).json({
    sequence_id: job.sequenceId,
    status: "running",
    total_frames: totalFrames,
    prompt,
  });

  broadcast("job_state", {
    running: true,
    director: coordinator.directorView(job.sequenceId),
    nodes: nodesPayload(),
  });

  try {
    const result = await coordinator.runJob(job.sequenceId, retries, {
      stepDelayRange: [260, 620],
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
      reverify = verifySequenceProof(result.sequenceProof, orderedPayloads);
    }
    latestRun = {
      coordinator,
      job: result,
      director,
      proof: result.sequenceProof,
      liveLog: result.liveLog,
      reverify,
    };
  } catch (err) {
    console.error("Failed to run sequence:", err);
  } finally {
    jobRunning = false;
    broadcast("job_complete", {
      running: false,
      director: currentDirector(),
      nodes: nodesPayload(),
    });
  }
});

app.post("/api/proof/verify", (req, res) => {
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

  const result = verifySequenceProof(job.sequenceProof, orderedPayloads);
  return res.json({
    ...result,
    tampered,
    tamper_frame_index: tampered ? tamperIdx : null,
  });
});

app.listen(PORT, HOST, () => {
  console.log(`PhantomFrame Collective Director View running at http://${HOST}:${PORT}`);
});
