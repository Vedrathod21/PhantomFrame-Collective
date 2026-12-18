/**
 * PhantomFrame Collective — End-to-End Demo Runner
 * Simulates a global pool of phone nodes, runs a cinematic sequence job,
 * verifies cryptographic proofs, and renders the director-view HTML report.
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
  ["Pixel 8 Pro", "npu:tensor-g3|gpu:mali-g715", "us-west", 0.96],
  ["Galaxy S24 Ultra", "npu:hexagon|gpu:adreno-750", "eu-central", 0.94],
  ["iPhone 15 Pro", "npu:ane|gpu:a17", "us-east", 0.97],
  ["OnePlus 12", "npu:hexagon|gpu:adreno-750", "asia-south", 0.91],
  ["Xiaomi 14", "npu:hexagon|gpu:adreno-750", "asia-east", 0.93],
  ["Nothing Phone 2", "npu:hexagon|gpu:adreno-740", "eu-west", 0.9],
  ["Pixel 7a", "npu:tensor-g2|gpu:mali-g68", "us-central", 0.88],
  ["Galaxy A54", "npu:exynos|gpu:mali-g68", "latam", 0.85],
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createDemoCoordinator() {
  const coord = new Coordinator(6);
  for (const [name, cap, region, rel] of DEFAULT_DEVICES) {
    const node = PhoneNode.create(name, cap, region, rel);
    coord.registerNode(node);
  }
  return coord;
}

export async function runDemo({
  coordinator = null,
  prompt = DEFAULT_PROMPT,
  totalFrames = 16,
  retries = 2,
  onEvent = null,
  stepDelayRange = null,
} = {}) {
  const coord = coordinator || createDemoCoordinator();
  const safeFrames = Math.max(1, Math.min(64, Number(totalFrames) || 16));
  const safePrompt = String(prompt || DEFAULT_PROMPT).trim() || DEFAULT_PROMPT;

  const job = coord.createJob(safePrompt, safeFrames, 128, 72);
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
    reverify = verifySequenceProof(result.sequenceProof, orderedPayloads);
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

export function renderDirectorHtml(director, framesDir = path.join(ROOT_DIR, "demo", "frames")) {
  const statusColorMap = {
    completed: "#C8A96B",
    failed: "#c44",
    pending: "#6550A0",
    assigned: "#315D91",
  };

  const rows = (director.frames || [])
    .map((f) => {
      const color = statusColorMap[f.status] || "#929CAB";
      const fileName = `frame_${String(f.index).padStart(4, "0")}.png`;
      const imgPath = path.join(framesDir, fileName);
      const imgTag = fs.existsSync(imgPath)
        ? `<img src="/demo/frames/${fileName}" width="120" alt="Frame ${escapeHtml(f.index)}" style="border-radius:8px;border:1px solid #252F3D"/>`
        : "";
      return `
        <tr>
          <td>${escapeHtml(f.index)}</td>
          <td style="color:${color}">${escapeHtml(f.status)}</td>
          <td>${escapeHtml(f.device || "—")}</td>
          <td>${escapeHtml(f.region || "—")}</td>
          <td>${escapeHtml(f.latency ?? "—")}</td>
          <td style="font-family:monospace;font-size:11px">${escapeHtml(f.hash || "—")}</td>
          <td>${imgTag}</td>
        </tr>`;
    })
    .join("");

  const pct = Math.round((director.progress || 0) * 100);
  const merkleDisplay = director.merkle_root
    ? `${escapeHtml(director.merkle_root.slice(0, 28))}…`
    : "—";
  const statusUpper = escapeHtml(String(director.status || "unknown").toUpperCase());

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>PhantomFrame · Director View · Cloud Dynasty</title>
<meta name="description" content="Cloud Dynasty distributed frame donation prototype with cryptographic proofs, simulated phone nodes, coordinator scheduling, and live Director View."/>
<meta property="og:title" content="PhantomFrame · Director View · Cloud Dynasty"/>
<meta property="og:description" content="Cloud Dynasty distributed frame donation prototype with cryptographic proofs and live Director View."/>
<style>
  :root {
    --cd-black: #030509;
    --cd-midnight: #080F1D;
    --cd-surface: #101827;
    --cd-ivory: #F4F3EF;
    --cd-muted: #929CAB;
    --cd-silver: #D9E0E8;
    --cd-platinum: #AAB7C8;
    --cd-gold: #C8A96B;
    --cd-blue: #315D91;
    --cd-violet: #6550A0;
    --cd-border: #252F3D;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: var(--cd-black);
    color: var(--cd-ivory);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    line-height: 1.5;
    padding: 40px 24px;
  }
  .container { max-width: 1100px; margin: 0 auto; }
  .header-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 32px;
  }
  h1 {
    font-size: 2.4rem;
    font-weight: 400;
    letter-spacing: 0.04em;
    color: var(--cd-gold);
    margin-bottom: 4px;
  }
  .tagline { color: var(--cd-muted); font-size: 0.95rem; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  button, a.btn {
    background: var(--cd-surface);
    color: var(--cd-silver);
    border: 1px solid var(--cd-border);
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 0.85rem;
    cursor: pointer;
    text-decoration: none;
    transition: border-color 150ms ease, color 150ms ease;
  }
  button.primary {
    border-color: var(--cd-gold);
    color: var(--cd-gold);
  }
  button:hover, a.btn:hover { border-color: var(--cd-platinum); color: var(--cd-ivory); }
  button:disabled { opacity: 0.6; cursor: not-allowed; }
  .card {
    background: var(--cd-midnight);
    border: 1px solid var(--cd-border);
    border-radius: 14px;
    padding: 24px;
    margin-bottom: 24px;
    overflow-x: auto;
  }
  .meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; }
  .meta div span { display: block; font-size: 0.75rem; color: var(--cd-muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .meta div strong { font-size: 1.15rem; color: var(--cd-silver); }
  table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  th { text-align: left; color: var(--cd-platinum); padding: 10px 8px; border-bottom: 1px solid var(--cd-border); font-weight: 500; }
  td { padding: 10px 8px; border-bottom: 1px solid #151c28; vertical-align: middle; }
  .progress-bar {
    height: 6px; background: var(--cd-surface); border-radius: 3px; overflow: hidden; margin-top: 8px;
  }
  .progress-bar > div { height: 100%; background: linear-gradient(90deg, var(--cd-blue), var(--cd-gold)); }
  .verify-msg { margin-top: 10px; font-size: 0.85rem; color: var(--cd-gold); min-height: 1.2em; }
  footer { margin-top: 48px; color: var(--cd-muted); font-size: 0.8rem; text-align: center; }
</style>
</head>
<body>
  <div class="container">
    <div class="header-row">
      <div>
        <h1>PHANTOMFRAME</h1>
        <p class="tagline">Director View · Cloud Dynasty · Beyond Boundaries, Beyond Time</p>
      </div>
      <div class="actions">
        <button id="runBtn" class="primary" type="button">Run Sequence Demo</button>
        <button id="verifyBtn" type="button">Verify Proof</button>
        <a class="btn" href="/api/proof" target="_self">proof.json</a>
        <a class="btn" href="/api/log" target="_self">live_log.json</a>
      </div>
    </div>

    <div class="card">
      <div class="meta">
        <div><span>Sequence</span><strong id="m-seq">${escapeHtml(director.sequence_id)}</strong></div>
        <div><span>Status</span><strong id="m-status" style="color:var(--cd-gold)">${statusUpper}</strong></div>
        <div><span>Progress</span><strong id="m-progress">${pct}%</strong></div>
        <div><span>Nodes Online</span><strong id="m-nodes">${escapeHtml(director.nodes_online)}</strong></div>
        <div><span>Elapsed</span><strong id="m-elapsed">${escapeHtml(director.elapsed)}s</strong></div>
        <div><span>Merkle Root</span><strong id="m-merkle" style="font-size:0.7rem;font-family:monospace">${merkleDisplay}</strong></div>
      </div>
      <div class="progress-bar"><div id="m-bar" style="width:${pct}%"></div></div>
      <p id="m-prompt" style="margin-top:16px;color:var(--cd-muted)">Prompt: ${escapeHtml(director.prompt)}</p>
      <p id="verify-msg" class="verify-msg"></p>
    </div>

    <div class="card">
      <h2 style="font-size:1.1rem;color:var(--cd-platinum);margin-bottom:16px;font-weight:500">Live Frame Map</h2>
      <table>
        <thead>
          <tr>
            <th>#</th><th>Status</th><th>Device</th><th>Region</th><th>Latency</th><th>Content Hash</th><th>Preview</th>
          </tr>
        </thead>
        <tbody id="frame-rows">
          ${rows}
        </tbody>
      </table>
    </div>

    <footer>
      PHANTOMFRAME COLLECTIVE · CLOUD DYNASTY<br/>
      Built on Vision · United by Purpose · Defined by Infinity<br/>
      Open Source · Zero Cloud Bill · Full Privacy · Cryptographic Proof
    </footer>
  </div>
  <script>
    const runBtn = document.getElementById("runBtn");
    const verifyBtn = document.getElementById("verifyBtn");
    const verifyMsg = document.getElementById("verify-msg");

    const statusColors = {
      completed: "#C8A96B",
      failed: "#c44",
      pending: "#6550A0",
      assigned: "#315D91",
    };

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function updateView(d) {
      document.getElementById("m-seq").textContent = d.sequence_id || "—";
      document.getElementById("m-status").textContent = String(d.status || "unknown").toUpperCase();
      const pct = Math.round((d.progress || 0) * 100);
      document.getElementById("m-progress").textContent = pct + "%";
      document.getElementById("m-bar").style.width = pct + "%";
      document.getElementById("m-nodes").textContent = d.nodes_online ?? 0;
      document.getElementById("m-elapsed").textContent = (d.elapsed ?? 0) + "s";
      document.getElementById("m-merkle").textContent = d.merkle_root ? d.merkle_root.slice(0, 28) + "…" : "—";
      document.getElementById("m-prompt").textContent = "Prompt: " + (d.prompt || "");

      const tbody = document.getElementById("frame-rows");
      tbody.innerHTML = (d.frames || []).map((f) => {
        const c = statusColors[f.status] || "#929CAB";
        const fileName = "frame_" + String(f.index).padStart(4, "0") + ".png";
        const img = f.index < 16
          ? '<img src="/demo/frames/' + fileName + '" width="120" alt="Frame ' + esc(f.index) + '" style="border-radius:8px;border:1px solid #252F3D"/>'
          : "";
        return '<tr>'
          + '<td>' + esc(f.index) + '</td>'
          + '<td style="color:' + c + '">' + esc(f.status) + '</td>'
          + '<td>' + esc(f.device || "—") + '</td>'
          + '<td>' + esc(f.region || "—") + '</td>'
          + '<td>' + esc(f.latency ?? "—") + '</td>'
          + '<td style="font-family:monospace;font-size:11px">' + esc(f.hash || "—") + '</td>'
          + '<td>' + img + '</td>'
          + '</tr>';
      }).join("");
    }

    runBtn.addEventListener("click", async () => {
      runBtn.disabled = true;
      runBtn.textContent = "Running…";
      verifyMsg.textContent = "";
      try {
        const res = await fetch("/api/demo/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (data.director) updateView(data.director);
        if (data.reverify) {
          verifyMsg.textContent = "Re-verify: " + (data.reverify.ok ? "PASS" : "FAIL") + " (" + data.reverify.message + ")";
        }
      } catch (err) {
        verifyMsg.textContent = "Run failed: " + err.message;
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = "Run Sequence Demo";
      }
    });

    verifyBtn.addEventListener("click", async () => {
      verifyBtn.disabled = true;
      try {
        const res = await fetch("/api/proof/verify", { method: "POST" });
        const data = await res.json();
        verifyMsg.textContent = "Proof verification: " + (data.ok ? "PASS" : "FAIL") + " (" + data.message + ")";
      } catch (err) {
        verifyMsg.textContent = "Verification failed: " + err.message;
      } finally {
        verifyBtn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

// CLI execution when run directly: `node src/demoRun.js`
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const demoDir = path.join(ROOT_DIR, "demo");
  const framesDir = path.join(demoDir, "frames");
  fs.mkdirSync(framesDir, { recursive: true });

  console.log("=".repeat(60));
  console.log("  PHANTOMFRAME COLLECTIVE");
  console.log("  Cloud Dynasty · Distributed Frame Donation Demo");
  console.log("=".repeat(60));

  const coordinator = createDemoCoordinator();
  for (const node of coordinator.nodes.values()) {
    console.log(`  + registered ${node.deviceName} (${node.region})  [${node.nodeId}]`);
  }

  const t0 = performance.now();
  const { job, director, proof, liveLog, reverify } = await runDemo({ coordinator });
  const elapsed = (performance.now() - t0) / 1000;

  console.log(`\n  Job created: ${job.sequenceId}`);
  console.log(`  Prompt: ${job.prompt.slice(0, 60)}…`);
  console.log(`  Frames: ${job.totalFrames}`);
  console.log(`  Status   : ${job.status}`);
  console.log(`  Elapsed  : ${elapsed.toFixed(2)}s`);
  if (proof) {
    console.log(`  Merkle   : ${proof.merkle_root.slice(0, 40)}…`);
    console.log(`  Assembled: ${proof.assembled_hash.slice(0, 40)}…`);
  }
  if (reverify) {
    console.log(`  Re-verify: ${reverify.ok ? "PASS" : "FAIL"} (${reverify.message})`);
  }

  const htmlPath = path.join(demoDir, "director_view.html");
  fs.writeFileSync(htmlPath, renderDirectorHtml(director, framesDir), "utf-8");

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

  console.log(`\n  Director view → ${htmlPath}`);
  console.log("\n  Done.");
  process.exit(job.status === "verified" ? 0 : 1);
}
