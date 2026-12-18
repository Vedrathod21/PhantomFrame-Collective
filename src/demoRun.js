/**
 * PhantomFrame Collective — End-to-End Demo Runner
 * Simulates a global pool of phone nodes, runs a cinematic sequence job,
 * verifies Ed25519 + Merkle proofs, and renders the director-view HTML report.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PhoneNode } from "./node.js";
import { Coordinator } from "./coordinator.js";
import { verifySequenceProof } from "./cryptoProof.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

export const DEFAULT_PROMPT =
  "Cinematic aerial shot of a neon-lit vertical city at dusk, volumetric fog, ultra detailed";

export const DEFAULT_DEVICES = [
  [
    "Pixel 8 Pro",
    "npu:tensor-g3|gpu:mali-g715",
    "us-west",
    0.96,
    { batteryPct: 91, charging: true, temperatureC: 31, ramAvailableMb: 6144, networkRttMs: 28 },
  ],
  [
    "Galaxy S24 Ultra",
    "npu:hexagon|gpu:adreno-750",
    "eu-central",
    0.94,
    { batteryPct: 84, charging: false, temperatureC: 34, ramAvailableMb: 7168, networkRttMs: 32 },
  ],
  [
    "iPhone 15 Pro",
    "npu:ane|gpu:a17",
    "us-east",
    0.97,
    { batteryPct: 88, charging: true, temperatureC: 30, ramAvailableMb: 5120, networkRttMs: 24 },
  ],
  [
    "OnePlus 12",
    "npu:hexagon|gpu:adreno-750",
    "asia-south",
    0.91,
    { batteryPct: 76, charging: false, temperatureC: 36, ramAvailableMb: 8192, networkRttMs: 46 },
  ],
  [
    "Xiaomi 14",
    "npu:hexagon|gpu:adreno-750",
    "asia-east",
    0.93,
    { batteryPct: 79, charging: false, temperatureC: 35, ramAvailableMb: 6144, networkRttMs: 40 },
  ],
  [
    "Nothing Phone 2",
    "npu:hexagon|gpu:adreno-740",
    "eu-west",
    0.9,
    { batteryPct: 68, charging: false, temperatureC: 33, ramAvailableMb: 4096, networkRttMs: 38 },
  ],
  [
    "Pixel 7a",
    "npu:tensor-g2|gpu:mali-g68",
    "us-central",
    0.88,
    { batteryPct: 62, charging: false, temperatureC: 37, ramAvailableMb: 3072, networkRttMs: 54 },
  ],
  [
    "Galaxy A54",
    "npu:exynos|gpu:mali-g68",
    "latam",
    0.85,
    { batteryPct: 54, charging: false, temperatureC: 38, ramAvailableMb: 2560, networkRttMs: 78 },
  ],
];

export function createDemoCoordinator() {
  const coord = new Coordinator(6);
  for (const [name, cap, region, rel, telemetry] of DEFAULT_DEVICES) {
    const node = PhoneNode.create(name, cap, region, rel, telemetry);
    coord.registerNode(node);
  }
  return coord;
}

export async function runDemo({
  coordinator = null,
  prompt = DEFAULT_PROMPT,
  totalFrames = 16,
  retries = 2,
  strategy = "balanced",
  priority = "normal",
  preferredRegion = null,
  modelId = "pf-frame-sim",
  seed = 4200,
  onEvent = null,
  stepDelayRange = null,
} = {}) {
  const coord = coordinator || createDemoCoordinator();
  const safeFrames = Math.max(1, Math.min(64, Number(totalFrames) || 16));
  const safePrompt = String(prompt || DEFAULT_PROMPT).trim() || DEFAULT_PROMPT;

  const job = coord.createJob(safePrompt, safeFrames, 128, 72, {
    strategy,
    priority,
    preferredRegion,
    modelId,
    seed,
  });
  const result = await coord.runJob(job.sequenceId, retries, {
    onEvent,
    stepDelayRange,
  });
  const director = coord.directorView(job.sequenceId);

  let reverify = null;
  if (result.status === "verified" && result.sequenceProof) {
    const orderedPayloads = [...result.assignments]
      .sort((a, b) => a.frameIndex - b.frameIndex)
      .map((a) => a.payload);
    reverify = verifySequenceProof(result.sequenceProof, orderedPayloads, null, {
      nodeKeyMap: coord.nodeKeyMap(),
    });
  }

  return {
    coordinator: coord,
    job: result,
    director,
    proof: result.sequenceProof,
    liveLog: result.liveLog,
    reverify,
  };
}

// CLI execution when run directly: `node src/demoRun.js`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const demoDir = path.join(ROOT_DIR, "demo");
  fs.mkdirSync(demoDir, { recursive: true });

  console.log("=".repeat(60));
  console.log("  PHANTOMFRAME COLLECTIVE (v2)");
  console.log("  Cloud Dynasty · Distributed Frame Donation Demo");
  console.log("=".repeat(60));

  const coordinator = createDemoCoordinator();
  console.log(`  Coordinator key: ${coordinator.keyFingerprint}`);
  for (const node of coordinator.nodes.values()) {
    console.log(
      `  + registered ${node.deviceName} (${node.region}) [${node.keyFingerprint}]`
    );
  }

  const t0 = performance.now();
  const { job, proof, liveLog, reverify } = await runDemo({ coordinator });
  const elapsed = (performance.now() - t0) / 1000;

  console.log(`\n  Job created: ${job.sequenceId} (strategy: ${job.strategy})`);
  console.log(`  Status     : ${job.status}`);
  console.log(`  Elapsed    : ${elapsed.toFixed(2)}s`);
  if (proof) {
    console.log(`  Proof ver  : ${proof.version}`);
    console.log(`  Merkle     : ${proof.merkle_root.slice(0, 40)}…`);
    console.log(`  Assembled  : ${proof.assembled_hash.slice(0, 40)}…`);
  }
  if (reverify) {
    console.log(`  Re-verify  : ${reverify.ok ? "PASS" : "FAIL"} (${reverify.message})`);
  }

  if (proof) {
    fs.writeFileSync(
      path.join(demoDir, "sequence_proof.json"),
      JSON.stringify(proof, null, 2),
      "utf-8"
    );
  }
  fs.writeFileSync(
    path.join(demoDir, "live_log.json"),
    JSON.stringify(liveLog, null, 2),
    "utf-8"
  );

  console.log("\n  Done.");
  process.exit(job.status === "verified" ? 0 : 1);
}
