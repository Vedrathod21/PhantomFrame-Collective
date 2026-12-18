/**
 * PhantomFrame Collective — Command Center Client (v2)
 * Real-time SSE Director View, procedural cinematic sequence player,
 * global mesh topology, Ed25519 + Merkle proof inspector, tamper testing,
 * node telemetry health controls, job history, models/HAL, P2P blueprint, and audit log.
 */

const REGION_COORDS = {
  "us-west": { x: 122, y: 128, label: "US-W" },
  "us-central": { x: 168, y: 124, label: "US-C" },
  "us-east": { x: 214, y: 132, label: "US-E" },
  latam: { x: 234, y: 256, label: "LATAM" },
  "eu-west": { x: 382, y: 112, label: "EU-W" },
  "eu-central": { x: 428, y: 114, label: "EU-C" },
  "asia-south": { x: 552, y: 174, label: "IN / AS-S" },
  "asia-east": { x: 652, y: 138, label: "AS-E" },
  "ap-southeast": { x: 660, y: 266, label: "AP-SE" },
};

const DIRECTOR_HUB = { x: 428, y: 192 };

const state = {
  director: null,
  nodes: [],
  jobs: [],
  audit: [],
  systemStatus: null,
  modelsData: null,
  p2pStatus: null,
  running: false,
  selectedFrame: 0,
  selectedNodeId: null,
  totalFramesToRun: 16,
  previewMode: "canvas",
  playing: false,
  fps: 8,
  playTimer: null,
  frameFilter: "all",
  frameSearch: "",
  logFilter: "all",
  platformTab: "subsystems",
  auditCategory: "all",
  runtimeMode: "persistent",
};

const el = {
  topRunBtn: document.getElementById("topRunBtn"),
  composerRunBtn: document.getElementById("composerRunBtn"),
  cancelRunBtn: document.getElementById("cancelRunBtn"),
  runForm: document.getElementById("runForm"),
  promptInput: document.getElementById("promptInput"),
  strategySelect: document.getElementById("strategySelect"),
  regionPrefSelect: document.getElementById("regionPrefSelect"),
  seedInput: document.getElementById("seedInput"),
  runMessage: document.getElementById("runMessage"),
  frameCountGroup: document.getElementById("frameCountGroup"),

  liveDot: document.getElementById("liveDot"),
  liveStatusText: document.getElementById("liveStatusText"),
  modeCanvasBtn: document.getElementById("modeCanvasBtn"),
  modeRefBtn: document.getElementById("modeRefBtn"),
  frameCanvas: document.getElementById("frameCanvas"),
  refImg: document.getElementById("refImg"),
  stageCaption: document.getElementById("stageCaption"),
  stageSub: document.getElementById("stageSub"),
  stageCounter: document.getElementById("stageCounter"),
  prevFrameBtn: document.getElementById("prevFrameBtn"),
  playToggleBtn: document.getElementById("playToggleBtn"),
  nextFrameBtn: document.getElementById("nextFrameBtn"),
  frameScrubber: document.getElementById("frameScrubber"),

  mStatus: document.getElementById("mStatus"),
  mProgress: document.getElementById("mProgress"),
  mNodes: document.getElementById("mNodes"),
  mElapsed: document.getElementById("mElapsed"),
  mReplay: document.getElementById("mReplay"),
  mMerkle: document.getElementById("mMerkle"),
  progressBar: document.getElementById("progressBar"),
  progressFill: document.getElementById("progressFill"),
  seqIdLabel: document.getElementById("seqIdLabel"),

  meshArcs: document.getElementById("meshArcs"),
  meshNodes: document.getElementById("meshNodes"),
  logList: document.getElementById("logList"),
  logFilterGroup: document.getElementById("logFilterGroup"),

  filmstrip: document.getElementById("filmstrip"),
  frameFilterGroup: document.getElementById("frameFilterGroup"),
  frameSearch: document.getElementById("frameSearch"),
  frameTableBody: document.getElementById("frameTableBody"),
  historyCount: document.getElementById("historyCount"),
  jobHistoryList: document.getElementById("jobHistoryList"),

  proofSelectedLabel: document.getElementById("proofSelectedLabel"),
  proofDetails: document.getElementById("proofDetails"),
  merklePathStatus: document.getElementById("merklePathStatus"),
  merkleSteps: document.getElementById("merkleSteps"),
  verifySeqBtn: document.getElementById("verifySeqBtn"),
  tamperTestBtn: document.getElementById("tamperTestBtn"),
  verifyBanner: document.getElementById("verifyBanner"),

  nodeCountMeta: document.getElementById("nodeCountMeta"),
  nodesTableBody: document.getElementById("nodesTableBody"),
  nodeDetailPanel: document.getElementById("nodeDetailPanel"),
  ndName: document.getElementById("ndName"),
  ndMeta: document.getElementById("ndMeta"),
  ndCloseBtn: document.getElementById("ndCloseBtn"),
  ndBattery: document.getElementById("ndBattery"),
  ndBatteryVal: document.getElementById("ndBatteryVal"),
  ndTemp: document.getElementById("ndTemp"),
  ndTempVal: document.getElementById("ndTempVal"),
  ndHistory: document.getElementById("ndHistory"),

  donateForm: document.getElementById("donateForm"),
  detectDeviceBtn: document.getElementById("detectDeviceBtn"),
  nodeName: document.getElementById("nodeName"),
  nodeRegion: document.getElementById("nodeRegion"),
  nodeCap: document.getElementById("nodeCap"),
  nodeRam: document.getElementById("nodeRam"),
  nodeRel: document.getElementById("nodeRel"),
  nodeRelVal: document.getElementById("nodeRelVal"),
  donateSubmitBtn: document.getElementById("donateSubmitBtn"),
  donateMessage: document.getElementById("donateMessage"),

  platformTabContent: document.getElementById("platformTabContent"),
};

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatClock(tsSeconds) {
  if (!tsSeconds) return "--:--:--";
  const d = new Date(tsSeconds * 1000);
  return d.toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function renderProceduralFrame(frameObj) {
  const canvas = el.frameCanvas;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const prompt = state.director?.prompt || "";
  const idx = frameObj ? frameObj.index : 0;
  const total = Math.max(1, state.director?.total_frames || 16);
  const progress = idx / Math.max(1, total - 1);
  const baseSeed = hashSeed(`${prompt.toLowerCase()}|${state.director?.base_seed || 4200}`);
  const rng = makeRng(baseSeed + 17);

  const p = prompt.toLowerCase();
  const isSunrise = p.includes("sunrise") || p.includes("orbit") || p.includes("aurora");
  const isMonsoon = p.includes("monsoon") || p.includes("lantern") || p.includes("courtyard");

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  if (isSunrise) {
    sky.addColorStop(0, "#040812");
    sky.addColorStop(0.42, "#0d1f3a");
    sky.addColorStop(0.74, "#24476b");
    sky.addColorStop(1, "#0b1220");
  } else if (isMonsoon) {
    sky.addColorStop(0, "#05070e");
    sky.addColorStop(0.5, "#0d1424");
    sky.addColorStop(0.82, "#24232d");
    sky.addColorStop(1, "#06080f");
  } else {
    sky.addColorStop(0, "#03050a");
    sky.addColorStop(0.38, "#091326");
    sky.addColorStop(0.76, "#182c4d");
    sky.addColorStop(1, "#060912");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glowX = w * (0.28 + progress * 0.44);
  const glowY = h * (isSunrise ? 0.56 - progress * 0.08 : 0.64);
  const glow = ctx.createRadialGradient(glowX, glowY, 12, glowX, glowY, w * 0.48);
  glow.addColorStop(0, isSunrise ? "rgba(218,186,120,0.42)" : "rgba(200,169,107,0.34)");
  glow.addColorStop(0.4, isSunrise ? "rgba(62,120,170,0.22)" : "rgba(49,93,145,0.22)");
  glow.addColorStop(1, "rgba(3,5,9,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(244,243,239,0.55)";
  for (let i = 0; i < 42; i++) {
    const sx = (rng() * w + progress * 14) % w;
    const sy = rng() * h * 0.46;
    const r = rng() * 1.4 + 0.3;
    ctx.globalAlpha = 0.25 + rng() * 0.55;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (isSunrise) {
    ctx.save();
    ctx.strokeStyle = "rgba(200,169,107,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 1.48, h * 0.96, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    ctx.restore();
  }

  const layers = isSunrise ? 2 : 3;
  for (let layer = 0; layer < layers; layer++) {
    const parallax = (layer + 1) * 48;
    const shift = -progress * parallax;
    const baseY = h * (0.68 + layer * 0.11);
    const towerCount = isSunrise ? 14 : 22 - layer * 4;
    const colW = (w + 180) / towerCount;
    const shade = layer === 0 ? "#0c1627" : layer === 1 ? "#070e1b" : "#04070e";

    if (isSunrise) {
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= towerCount; i++) {
        const x = i * colW + shift * 0.6;
        const ridgeH = 25 + rng() * (95 - layer * 24);
        ctx.lineTo(x, baseY - ridgeH);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    } else {
      for (let i = 0; i < towerCount; i++) {
        const tw = colW * (0.58 + rng() * 0.36);
        const th = 70 + rng() * (isMonsoon ? 110 : 210) - layer * 20;
        const x = (((i * colW + shift) % (w + 160)) + (w + 160)) % (w + 160) - 80;
        const y = baseY - th;
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, tw, h - y);

        if (rng() < (layer === 2 ? 0.45 : 0.65)) {
          const cols = Math.max(2, Math.floor(tw / 12));
          const rows = Math.max(3, Math.floor(th / 20));
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              if (rng() > 0.72) {
                ctx.fillStyle = rng() > 0.38
                  ? `rgba(200,169,107,${0.25 + rng() * 0.5})`
                  : `rgba(110,160,215,${0.2 + rng() * 0.4})`;
                ctx.fillRect(x + 6 + c * ((tw - 10) / cols), y + 10 + r * 16, isMonsoon ? 4 : 3, isMonsoon ? 6 : 2);
              }
            }
          }
        }
      }
    }
  }

  if (!frameObj || frameObj.status === "pending") {
    ctx.fillStyle = "rgba(3,5,9,0.72)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(170,183,200,0.78)";
    ctx.font = "500 18px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Frame ${pad2(idx)} queued for scheduler`, w / 2, h / 2);
    ctx.textAlign = "left";
  } else if (frameObj.status === "assigned") {
    ctx.fillStyle = "rgba(8,15,29,0.52)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#d9e0e8";
    ctx.font = "500 17px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Signed task running on ${frameObj.device || "phone"}…`, w / 2, h / 2);
    ctx.textAlign = "left";
  } else if (frameObj.status === "cancelled") {
    ctx.fillStyle = "rgba(25,12,14,0.68)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#eaa2a2";
    ctx.font = "500 17px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Frame ${pad2(idx)} cancelled`, w / 2, h / 2);
    ctx.textAlign = "left";
  }

  ctx.fillStyle = frameObj?.status === "completed" ? "#c8a96b" : frameObj?.status === "cancelled" ? "#d46a6a" : "#315d91";
  ctx.fillRect(0, 0, w * ((idx + 1) / total), 2);
}

function updateStage() {
  const d = state.director;
  const frames = d?.frames || [];
  const total = Math.max(1, frames.length);
  if (state.selectedFrame >= total) state.selectedFrame = 0;

  const frameObj = frames[state.selectedFrame] || null;
  el.frameScrubber.max = String(Math.max(0, total - 1));
  el.frameScrubber.value = String(state.selectedFrame);
  el.stageCounter.textContent = `${pad2(state.selectedFrame)} / ${pad2(total)}`;

  if (frameObj) {
    el.stageCaption.textContent = `Frame ${pad2(frameObj.index)} · ${frameObj.status.toUpperCase()}`;
    const meta = [];
    if (frameObj.device) meta.push(frameObj.device);
    if (frameObj.region) meta.push(frameObj.region);
    if (frameObj.latency) meta.push(`${frameObj.latency}s`);
    if (frameObj.algorithm) meta.push(frameObj.algorithm);
    el.stageSub.textContent = meta.join(" · ") || "Awaiting scheduler";
  }

  const refExists = state.previewMode === "ref" && state.selectedFrame < 16;
  el.frameCanvas.hidden = refExists;
  el.refImg.hidden = !refExists;
  if (refExists) {
    el.refImg.src = `/demo/frames/frame_${String(state.selectedFrame).padStart(4, "0")}.png`;
  } else {
    renderProceduralFrame(frameObj);
  }
}

function updateMetrics() {
  const d = state.director;
  if (!d) return;

  el.mStatus.textContent = String(d.status || "idle").toUpperCase();
  el.mStatus.className = "metric-value";
  if (d.status === "verified") el.mStatus.classList.add("gold");
  else if (d.status === "running" || d.status === "assembling") el.mStatus.classList.add("blue");
  else if (d.status === "failed" || d.status === "cancelled") el.mStatus.classList.add("danger");

  const pct = Math.round((d.progress || 0) * 100);
  el.mProgress.textContent = `${pct}%`;
  el.progressBar.setAttribute("aria-valuenow", String(pct));
  el.progressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, d.progress || 0))})`;

  el.mNodes.textContent = `${d.nodes_online ?? 0} / ${d.nodes_total ?? state.nodes.length}`;
  el.mElapsed.textContent = `${Number(d.elapsed || 0).toFixed(2)}s`;
  el.mReplay.textContent = String(d.replay_guard_nonces ?? 0);

  if (d.merkle_root) {
    el.mMerkle.textContent = `${d.merkle_root.slice(0, 14)}…`;
    el.mMerkle.title = d.merkle_root;
  } else {
    el.mMerkle.textContent = d.status === "cancelled" ? "Cancelled" : "Assembling…";
    el.mMerkle.title = "";
  }

  el.seqIdLabel.textContent = `${d.sequence_id || "—"} · ${d.strategy || "balanced"}`;
  el.topRunBtn.disabled = state.running;
  el.composerRunBtn.disabled = state.running;
  el.topRunBtn.textContent = state.running ? "Generating…" : "Run Sequence";
  el.composerRunBtn.textContent = state.running ? "Generating…" : "Run Sequence";
  el.cancelRunBtn.hidden = !state.running;
}

function renderMeshMap() {
  const frames = state.director?.frames || [];
  const activeRegions = new Map();
  for (const n of state.nodes) {
    if (!activeRegions.has(n.region)) {
      activeRegions.set(n.region, { online: 0, total: 0, generating: 0, completed: 0 });
    }
    const stat = activeRegions.get(n.region);
    stat.total += 1;
    if (n.active) stat.online += 1;
  }
  for (const f of frames) {
    if (!f.region) continue;
    if (!activeRegions.has(f.region)) {
      activeRegions.set(f.region, { online: 0, total: 0, generating: 0, completed: 0 });
    }
    const stat = activeRegions.get(f.region);
    if (f.status === "assigned") stat.generating += 1;
    if (f.status === "completed") stat.completed += 1;
  }

  let arcs = "";
  let nodesSvg = "";

  for (const [region, coord] of Object.entries(REGION_COORDS)) {
    const stat = activeRegions.get(region) || { online: 0, total: 0, generating: 0, completed: 0 };
    const midX = (coord.x + DIRECTOR_HUB.x) / 2;
    const midY = Math.min(coord.y, DIRECTOR_HUB.y) - 34;

    const stroke =
      stat.generating > 0
        ? "#6397d4"
        : stat.completed > 0
          ? "rgba(200,169,107,0.45)"
          : "rgba(146,156,171,0.14)";
    if (stat.total > 0) {
      arcs += `<path d="M ${coord.x} ${coord.y} Q ${midX} ${midY} ${DIRECTOR_HUB.x} ${DIRECTOR_HUB.y}" fill="none" stroke="${stroke}" stroke-width="${stat.generating > 0 ? 1.8 : 1}"/>`;
    }
    const fill =
      stat.generating > 0
        ? "#6397d4"
        : stat.completed > 0
          ? "#c8a96b"
          : stat.online > 0
            ? "#5a6b84"
            : "#252f3d";
    nodesSvg += `
      <g>
        ${stat.generating > 0 ? `<circle cx="${coord.x}" cy="${coord.y}" r="14" fill="rgba(79,131,189,0.22)"/>` : ""}
        <circle cx="${coord.x}" cy="${coord.y}" r="${stat.generating > 0 ? 7 : stat.total > 0 ? 5.5 : 3.5}" fill="${fill}" stroke="#030509" stroke-width="1.5"/>
        <text x="${coord.x}" y="${coord.y - 12}" text-anchor="middle" fill="${stat.total > 0 ? "#d9e0e8" : "#5f6b7d"}" font-family="IBM Plex Mono, monospace" font-size="10">${esc(coord.label)}</text>
        ${stat.total > 0 ? `<text x="${coord.x}" y="${coord.y + 18}" text-anchor="middle" fill="#929cab" font-family="IBM Plex Mono, monospace" font-size="9">${stat.completed}f · ${stat.online}n</text>` : ""}
      </g>`;
  }

  nodesSvg += `
    <g>
      <rect x="${DIRECTOR_HUB.x - 5}" y="${DIRECTOR_HUB.y - 5}" width="10" height="10" transform="rotate(45 ${DIRECTOR_HUB.x} ${DIRECTOR_HUB.y})" fill="#f4f3ef" stroke="#c8a96b" stroke-width="1.5"/>
      <text x="${DIRECTOR_HUB.x}" y="${DIRECTOR_HUB.y + 22}" text-anchor="middle" fill="#c8a96b" font-family="IBM Plex Mono, monospace" font-size="9.5">DIRECTOR</text>
    </g>`;

  el.meshArcs.innerHTML = arcs;
  el.meshNodes.innerHTML = nodesSvg;
}

function renderLog() {
  const entries = [...(state.director?.live_log_tail || [])].reverse();
  const filtered = entries.filter((e) => {
    if (state.logFilter === "completed") return e.event === "frame_completed" || e.event === "verified";
    if (state.logFilter === "retries") return e.event === "frame_failed" || (e.attempt && e.attempt > 1);
    return true;
  });

  if (filtered.length === 0) {
    el.logList.innerHTML = `<li class="empty-state">No events match this filter yet.</li>`;
    return;
  }

  el.logList.innerHTML = filtered
    .map((e) => {
      let cls = "";
      let body = "";
      if (e.event === "job_started") {
        body = `<strong>Started</strong> ${esc(e.frames)} frames · ${esc(e.strategy || "balanced")}`;
      } else if (e.event === "frame_assigned") {
        cls = "blue";
        const tryNote = e.attempt > 1 ? ` (retry ${e.attempt})` : "";
        body = `<strong>Frame ${pad2(e.frame)}</strong> → ${esc(e.device || e.node)} · score ${esc(e.score ?? "—")}${tryNote}`;
      } else if (e.event === "frame_completed") {
        cls = "gold";
        body = `<strong>Frame ${pad2(e.frame)}</strong> signed by ${esc(e.device || e.node)} · ${esc(e.latency)}s`;
      } else if (e.event === "frame_failed") {
        cls = "danger";
        body = `<strong>Frame ${pad2(e.frame)}</strong> dropped on ${esc(e.device || e.node)} — retrying`;
      } else if (e.event === "job_cancelled") {
        cls = "danger";
        body = `<strong>Cancelled</strong> sequence ${esc(e.sequence_id)}`;
      } else if (e.event === "assembling") {
        body = `<strong>Assembling</strong> ${esc(e.frames)} frames into Merkle tree`;
      } else if (e.event === "verified") {
        cls = "gold";
        body = `<strong>Verified</strong> Merkle root ${esc(e.merkle_root)}…`;
      } else {
        body = `<strong>${esc(e.event)}</strong>`;
      }
      return `<li class="log-item"><span class="log-time">${esc(formatClock(e.ts))}</span><span class="log-msg ${cls}">${body}</span></li>`;
    })
    .join("");
}

function renderFilmstrip() {
  const frames = state.director?.frames || [];
  el.filmstrip.innerHTML = frames
    .map((f) => {
      const classes = ["film-cell", f.status];
      if (f.index === state.selectedFrame) classes.push("selected");
      const label = f.status === "completed" ? (f.attempts > 1 ? `Done ${f.attempts}x` : "Done") : f.status === "assigned" ? "Working" : f.status;
      return `
        <button type="button" class="${classes.join(" ")}" data-select-frame="${f.index}">
          <span class="film-idx">${pad2(f.index)}</span>
          <span class="film-state">${esc(label)}</span>
        </button>`;
    })
    .join("");
}

function renderFrameTable() {
  const frames = state.director?.frames || [];
  const q = state.frameSearch.trim().toLowerCase();

  const filtered = frames.filter((f) => {
    if (state.frameFilter === "completed" && f.status !== "completed") return false;
    if (state.frameFilter === "assigned" && f.status !== "assigned") return false;
    if (state.frameFilter === "retried" && (f.attempts || 0) <= 1) return false;
    if (q) {
      const hay = `${f.device || ""} ${f.region || ""} ${f.hash || ""} ${f.index}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    el.frameTableBody.innerHTML = `<tr><td colspan="9" class="empty-state">No frames match the current filter.</td></tr>`;
    return;
  }

  el.frameTableBody.innerHTML = filtered
    .map((f) => `
      <tr data-select-frame="${f.index}" class="${f.index === state.selectedFrame ? "selected-row" : ""}">
        <td class="mono">${pad2(f.index)}</td>
        <td><span class="state-text ${esc(f.status)}">${esc(f.status)}</span></td>
        <td>${esc(f.device || "—")}</td>
        <td>${esc(f.region || "—")}</td>
        <td class="num">${f.scheduler_score ? f.scheduler_score.toFixed(2) : "—"}</td>
        <td class="num">${esc(f.attempts ?? 0)}</td>
        <td class="num">${f.latency ? `${f.latency.toFixed(3)}s` : "—"}</td>
        <td class="mono">${esc(f.hash || "—")}</td>
        <td><button class="btn btn-ghost btn-sm" type="button" data-select-frame="${f.index}">Inspect</button></td>
      </tr>`)
    .join("");
}

function renderJobHistory() {
  const list = state.jobs || [];
  el.historyCount.textContent = `${list.length} run${list.length === 1 ? "" : "s"}`;
  if (list.length === 0) {
    el.jobHistoryList.innerHTML = `<div class="empty-state">No completed sequences recorded yet.</div>`;
    return;
  }
  el.jobHistoryList.innerHTML = list
    .map((j) => `
      <div class="history-row">
        <span class="mono">${esc(j.sequence_id)}</span>
        <span class="state-text ${j.status === "verified" ? "completed" : j.status === "cancelled" || j.status === "failed" ? "failed" : "assigned"}">${esc(j.status)}</span>
        <span>${esc(j.strategy)}</span>
        <span class="mono">${esc(j.total_frames)}f · ${esc(j.retries)}r</span>
        <span class="mono">${Number(j.elapsed || 0).toFixed(2)}s</span>
        <span class="mono" style="color:var(--cd-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(j.merkle_root ? `${j.merkle_root.slice(0, 22)}…` : "—")}</span>
      </div>`)
    .join("");
}

function renderNodesTable() {
  const nodes = state.nodes || [];
  const activeCount = nodes.filter((n) => n.active).length;
  el.nodeCountMeta.textContent = `${activeCount} online · ${nodes.length} total`;

  if (nodes.length === 0) {
    el.nodesTableBody.innerHTML = `<tr><td colspan="8" class="empty-state">No phones registered yet.</td></tr>`;
    return;
  }

  el.nodesTableBody.innerHTML = nodes
    .map((n) => {
      const hCls = n.health === "healthy" ? "completed" : n.health === "paused" ? "offline" : "failed";
      return `
        <tr data-inspect-node="${esc(n.node_id)}" class="${state.selectedNodeId === n.node_id ? "selected-row" : ""}">
          <td>${esc(n.device_name)}</td>
          <td>${esc(n.region)}</td>
          <td class="num">${esc(n.battery_pct)}%${n.charging ? "+" : ""}</td>
          <td class="num">${esc(n.temperature_c)}°C</td>
          <td class="num">${esc(n.network_rtt_ms)}ms</td>
          <td class="num">${Math.round((n.reliability_score ?? n.reliability) * 100)}%</td>
          <td><span class="state-text ${hCls}">${esc(n.health)}</span></td>
          <td style="text-align:right;">
            <button class="btn btn-ghost btn-sm" type="button" data-toggle-node="${esc(n.node_id)}" data-next-active="${!n.active}">${n.active ? "Pause" : "Resume"}</button>
            <button class="btn btn-ghost btn-sm" type="button" data-remove-node="${esc(n.node_id)}">Remove</button>
          </td>
        </tr>`;
    })
    .join("");

  if (state.selectedNodeId) {
    const selected = nodes.find((n) => n.node_id === state.selectedNodeId);
    if (selected) {
      el.nodeDetailPanel.hidden = false;
      el.ndName.textContent = selected.device_name;
      el.ndMeta.textContent = `${selected.key_fingerprint} · ${selected.ram_available_mb} MB RAM · ${selected.capability}`;
      el.ndBattery.value = String(selected.battery_pct);
      el.ndBatteryVal.textContent = `${selected.battery_pct}%`;
      el.ndTemp.value = String(selected.temperature_c);
      el.ndTempVal.textContent = `${selected.temperature_c}°C`;
      el.ndHistory.textContent = `Completed ${selected.frames_completed} · Failed ${selected.frames_failed} · Avg latency ${selected.avg_latency_ms}ms · Health: ${selected.health}`;
    } else {
      state.selectedNodeId = null;
      el.nodeDetailPanel.hidden = true;
    }
  }
}

async function loadProofDetail(frameIndex) {
  el.proofSelectedLabel.textContent = `Frame ${pad2(frameIndex)}`;
  try {
    const res = await fetch(`/api/proof/${frameIndex}`);
    if (!res.ok) {
      el.proofDetails.innerHTML = `<dt class="kv-key">Status</dt><dd class="kv-val">Available once sequence assembly finishes.</dd>`;
      el.merklePathStatus.textContent = "Pending";
      el.merkleSteps.innerHTML = `<div class="empty-state">Waiting for sequence Merkle root…</div>`;
      return;
    }
    const data = await res.json();
    const p = data.proof;

    el.proofDetails.innerHTML = `
      <dt class="kv-key">Proof Schema</dt><dd class="kv-val">${esc(p.schema_version || "1.0.0")} · ${esc(p.algorithm || "HMAC-SHA256")}</dd>
      <dt class="kv-key">Device</dt><dd class="kv-val">${esc(data.device || "—")} (${esc(data.region || "—")})</dd>
      <dt class="kv-key">Node Key ID</dt><dd class="kv-val">${esc(data.node_key_fingerprint || "—")}</dd>
      <dt class="kv-key">Coordinator Key</dt><dd class="kv-val">${esc(data.coordinator_key_fingerprint || "—")}</dd>
      <dt class="kv-key">Task Assignment</dt><dd class="kv-val">${data.assignment_signature_valid ? "Ed25519 signature valid" : "Not verified"} · ${esc(data.scheduler_reason || "—")} (${esc(data.scheduler_score ?? "—")})</dd>
      <dt class="kv-key">Deterministic Seed</dt><dd class="kv-val">${esc(data.seed ?? "—")}</dd>
      <dt class="kv-key">Content SHA-256</dt><dd class="kv-val">${esc(p.content_hash)}</dd>
      <dt class="kv-key">Node Signature</dt><dd class="kv-val">${esc(p.proof_signature)}</dd>
      <dt class="kv-key">Nonce</dt><dd class="kv-val">${esc(p.nonce)}</dd>
      <dt class="kv-key">Hardware Attested</dt><dd class="kv-val">No (software identity key; TEE planned)</dd>
      <dt class="kv-key">Payload Header</dt><dd class="kv-val">${esc(data.payload_preview || "—")}</dd>
    `;

    el.merklePathStatus.textContent = data.path_valid ? "Path valid" : "Path invalid";
    el.merklePathStatus.className = `mono state-text ${data.path_valid ? "completed" : "failed"}`;

    const stepsHtml = (data.merkle_path || [])
      .map((step, i) => `
        <div class="merkle-step">
          <span class="merkle-pos">L${i + 1} · ${esc(step.position.toUpperCase())}</span>
          <span class="merkle-hash" title="${esc(step.hash)}">${esc(step.hash)}</span>
        </div>`)
      .join("");

    el.merkleSteps.innerHTML = `
      <div class="merkle-step"><span class="merkle-pos">LEAF ${pad2(p.frame_index)}</span><span class="merkle-hash">${esc(p.content_hash)}</span></div>
      ${stepsHtml}
      <div class="merkle-step"><span class="merkle-pos">ROOT</span><span class="merkle-hash">${esc(data.merkle_root)}</span></div>`;
  } catch {
    el.merklePathStatus.textContent = "Unavailable";
  }
}

async function loadPlatformData() {
  try {
    const [sysRes, modRes, p2pRes] = await Promise.all([
      fetch("/api/system/status"),
      fetch("/api/models"),
      fetch("/api/p2p/status"),
    ]);
    if (sysRes.ok) state.systemStatus = await sysRes.json();
    if (modRes.ok) state.modelsData = await modRes.json();
    if (p2pRes.ok) state.p2pStatus = await p2pRes.json();
    renderPlatformTab();
  } catch {
    el.platformTabContent.innerHTML = `<div class="empty-state">Could not load platform metadata.</div>`;
  }
}

function renderPlatformTab() {
  const tab = state.platformTab;
  if (tab === "subsystems") {
    const items = state.systemStatus?.subsystems || [];
    el.platformTabContent.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Subsystem</th><th>Status</th><th>Engineering reality</th></tr></thead>
          <tbody>
            ${items.map((s) => `
              <tr>
                <td>${esc(s.name)}</td>
                <td class="mono status-${esc(s.status)}">${esc(s.status)}</td>
                <td style="white-space:normal;color:#38465c;">${esc(s.detail)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  } else if (tab === "models") {
    const models = state.modelsData?.models || [];
    const adapters = state.modelsData?.adapters || [];
    el.platformTabContent.innerHTML = `
      <p class="section-desc" style="margin-bottom:12px;">Versioned model specs and live compatibility against current connected phones.</p>
      <div class="table-wrap" style="margin-bottom:20px;">
        <table>
          <thead><tr><th>Model</th><th>Version</th><th>Format</th><th>Mode</th><th class="num">Min RAM</th><th class="num">Compatible</th></tr></thead>
          <tbody>
            ${models.map((m) => `
              <tr>
                <td>${esc(m.name)}</td>
                <td class="mono">${esc(m.version)}</td>
                <td class="mono">${esc(m.artifact_format)}</td>
                <td class="mono status-${esc(m.execution_mode)}">${esc(m.execution_mode)}</td>
                <td class="num">${esc(m.min_ram_mb)} MB</td>
                <td class="num">${esc(m.compatible_nodes)} / ${esc(m.total_nodes)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Compute Adapter</th><th>Status</th><th>NPU / GPU</th><th>Notes</th></tr></thead>
          <tbody>
            ${adapters.map((a) => `
              <tr>
                <td>${esc(a.name)}</td>
                <td class="mono status-${esc(a.status === "active-simulated" ? "simulated" : a.status)}">${esc(a.status)}</td>
                <td class="mono">${a.supports_npu ? "NPU" : "—"} / ${a.supports_gpu ? "GPU" : "—"}</td>
                <td style="white-space:normal;color:#38465c;">${esc(a.notes)}</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  } else if (tab === "p2p") {
    const p = state.p2pStatus;
    if (!p) {
      el.platformTabContent.innerHTML = `<div class="empty-state">Loading transport status…</div>`;
      return;
    }
    const c = p.chunk_self_check;
    el.platformTabContent.innerHTML = `
      <dl class="kv-list">
        <dt class="kv-key">Active Transport</dt><dd class="kv-val">${esc(p.active_transport)}</dd>
        <dt class="kv-key">Direct WebRTC P2P</dt><dd class="kv-val">${p.direct_p2p_active ? "Active" : "Not active (fallback relay in use)"}</dd>
        <dt class="kv-key">Encryption</dt><dd class="kv-val">${esc(p.encryption)}</dd>
        <dt class="kv-key">STUN / TURN</dt><dd class="kv-val">${esc(p.nat_traversal_blueprint?.note || "—")}</dd>
        <dt class="kv-key">Chunk Engine Check</dt><dd class="kv-val">${c ? `${c.total_bytes} bytes · ${c.total_chunks} chunks · SHA-256 ${c.integrity_verified ? "VERIFIED" : "FAILED"} (${c.payload_sha256_prefix}…)` : "No sample payload"}</dd>
      </dl>`;
  } else if (tab === "audit") {
    const entries = state.audit || [];
    const filtered = state.auditCategory === "all" ? entries : entries.filter((e) => e.category === state.auditCategory);
    el.platformTabContent.innerHTML = `
      <div class="table-toolbar">
        <div class="segmented" role="group" aria-label="Filter audit category">
          ${["all", "crypto", "security", "job", "node"].map((cat) => `
            <button type="button" class="seg-btn ${state.auditCategory === cat ? "active" : ""}" data-audit-cat="${cat}">${cat}</button>`).join("")}
        </div>
        <span class="section-desc" style="margin:0;">${filtered.length} events</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time</th><th>Category</th><th>Severity</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>
            ${filtered.length === 0
              ? `<tr><td colspan="5" class="empty-state">No audit events in this category.</td></tr>`
              : filtered.map((e) => `
                <tr>
                  <td class="mono">${esc(formatClock(e.ts))}</td>
                  <td class="mono">${esc(e.category)}</td>
                  <td class="state-text ${e.severity === "alert" ? "failed" : e.severity === "warn" ? "assigned" : "completed"}">${esc(e.severity)}</td>
                  <td>${esc(e.action)}</td>
                  <td class="mono" style="white-space:normal;color:#38465c;">${esc(JSON.stringify(e.detail))}</td>
                </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }
}

function selectFrame(index, shouldFetchProof = true) {
  const total = Math.max(1, state.director?.total_frames || 16);
  state.selectedFrame = ((index % total) + total) % total;
  updateStage();
  renderFilmstrip();
  renderFrameTable();
  if (shouldFetchProof && !state.running) loadProofDetail(state.selectedFrame);
}

function setPlaying(nextPlaying) {
  state.playing = nextPlaying;
  el.playToggleBtn.textContent = state.playing ? "Pause" : "Play";
  if (state.playTimer) {
    clearInterval(state.playTimer);
    state.playTimer = null;
  }
  if (state.playing) {
    state.playTimer = setInterval(() => {
      const total = Math.max(1, state.director?.total_frames || 16);
      selectFrame((state.selectedFrame + 1) % total, false);
    }, Math.round(1000 / state.fps));
  }
}

function renderAll({ refreshProof = false } = {}) {
  updateMetrics();
  updateStage();
  renderMeshMap();
  renderLog();
  renderFilmstrip();
  renderFrameTable();
  renderJobHistory();
  renderNodesTable();
  if (state.platformTab === "audit") renderPlatformTab();
  if (refreshProof) loadProofDetail(state.selectedFrame);
}

function applySnapshot(payload, { refreshProof = false } = {}) {
  if (payload.director) state.director = payload.director;
  if (Array.isArray(payload.nodes)) state.nodes = payload.nodes;
  if (Array.isArray(payload.jobs)) state.jobs = payload.jobs;
  if (Array.isArray(payload.audit)) state.audit = payload.audit;
  if (typeof payload.running === "boolean") state.running = payload.running;
  if (payload.runtime_mode) state.runtimeMode = payload.runtime_mode;
  renderAll({ refreshProof });
}

function setStatusIndicator(mode) {
  if (mode === "running") {
    el.liveDot.className = "live-dot running";
    el.liveStatusText.textContent = "Generating live";
  } else if (mode === "serverless") {
    el.liveDot.className = "live-dot connected";
    el.liveStatusText.textContent = "Serverless API ready";
  } else if (mode === "connected") {
    el.liveDot.className = "live-dot connected";
    el.liveStatusText.textContent = "Live stream connected";
  } else {
    el.liveDot.className = "live-dot";
    el.liveStatusText.textContent = "Reconnecting stream…";
  }
}

async function loadInitialRestState() {
  try {
    const [dirRes, nodesRes, jobsRes, auditRes] = await Promise.all([
      fetch("/api/director"),
      fetch("/api/nodes"),
      fetch("/api/jobs"),
      fetch("/api/audit?limit=40"),
    ]);
    const director = dirRes.ok ? await dirRes.json() : null;
    const nodes = nodesRes.ok ? await nodesRes.json() : [];
    const jobsPayload = jobsRes.ok ? await jobsRes.json() : { history: [] };
    const auditPayload = auditRes.ok ? await auditRes.json() : { entries: [] };
    applySnapshot(
      {
        director,
        nodes,
        jobs: jobsPayload.history || [],
        audit: auditPayload.entries || [],
        running: Boolean(director?.running),
        runtime_mode: "serverless",
      },
      { refreshProof: true }
    );
    setStatusIndicator("serverless");
    loadPlatformData();
  } catch {
    setStatusIndicator("offline");
  }
}

async function startSequenceRun() {
  if (state.running) return;
  setPlaying(false);
  el.runMessage.textContent = "";
  el.runMessage.className = "form-msg";
  el.verifyBanner.className = "verify-banner";
  el.verifyBanner.textContent = "Dispatching Ed25519-signed tasks across healthy nodes…";

  if (state.runtimeMode === "serverless") {
    state.running = true;
    setStatusIndicator("running");
    updateMetrics();
  }

  try {
    const res = await fetch("/api/demo/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: el.promptInput.value.trim(),
        total_frames: state.totalFramesToRun,
        strategy: el.strategySelect.value,
        preferred_region: el.regionPrefSelect.value || undefined,
        seed: Number(el.seedInput.value) || 4200,
        retries: 2,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      state.running = false;
      setStatusIndicator(state.runtimeMode === "serverless" ? "serverless" : "connected");
      updateMetrics();
      el.runMessage.textContent = data.error || "Could not start sequence.";
      el.runMessage.classList.add("error");
      return;
    }

    if (data.runtime_mode === "serverless" && data.director) {
      state.selectedFrame = 0;
      applySnapshot(data, { refreshProof: true });
      setStatusIndicator("serverless");
      if (data.director.status === "verified") {
        el.verifyBanner.className = "verify-banner ok";
        el.verifyBanner.textContent = `Sequence verified — Ed25519 + Merkle root ${data.director.merkle_root?.slice(0, 24)}…`;
      } else {
        el.verifyBanner.className = "verify-banner fail";
        el.verifyBanner.textContent = `Sequence ended with status: ${data.director.status}.`;
      }
      el.runMessage.textContent = `Completed ${data.sequence_id} · ${data.strategy} · seed ${data.seed}`;
      loadPlatformData();
      return;
    }

    el.runMessage.textContent = `Running ${data.sequence_id} · ${data.strategy} · seed ${data.seed}`;
  } catch (err) {
    state.running = false;
    setStatusIndicator(state.runtimeMode === "serverless" ? "serverless" : "connected");
    updateMetrics();
    el.runMessage.textContent = `Network error: ${err.message}`;
    el.runMessage.classList.add("error");
  }
}

async function cancelActiveRun() {
  const id = state.director?.sequence_id;
  if (!id || !state.running) return;
  try {
    const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      applySnapshot(data);
    }
  } catch {
    // ignore transient cancel error
  }
}

async function verifySequence(tamperFrameIndex = null) {
  el.verifySeqBtn.disabled = true;
  el.tamperTestBtn.disabled = true;
  try {
    const body = tamperFrameIndex !== null ? { tamper_frame_index: tamperFrameIndex } : {};
    const res = await fetch("/api/proof/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (Array.isArray(data.audit)) {
      state.audit = data.audit;
      if (state.platformTab === "audit") renderPlatformTab();
    }
    if (data.ok) {
      el.verifyBanner.className = "verify-banner ok";
      el.verifyBanner.textContent = `PASS — All Ed25519 signatures, frame hashes, nonces, Merkle root, and assembled hash verified (${data.message}).`;
    } else {
      el.verifyBanner.className = "verify-banner fail";
      const prefix = data.tampered ? `Tamper caught on Frame ${pad2(data.tamper_frame_index)}: ` : "FAIL: ";
      el.verifyBanner.textContent = `${prefix}${data.message}.`;
    }
  } catch (err) {
    el.verifyBanner.className = "verify-banner fail";
    el.verifyBanner.textContent = `Verification error: ${err.message}`;
  } finally {
    el.verifySeqBtn.disabled = false;
    el.tamperTestBtn.disabled = false;
  }
}

async function connectStream() {
  try {
    const healthRes = await fetch("/api/health");
    if (healthRes.ok) {
      const health = await healthRes.json();
      if (health.runtime_mode === "serverless") {
        state.runtimeMode = "serverless";
        await loadInitialRestState();
        return;
      }
    }
  } catch {
    // fall through to EventSource attempt
  }

  const es = new EventSource("/api/stream");
  es.onopen = () => {
    el.liveDot.className = state.running ? "live-dot running" : "live-dot connected";
    el.liveStatusText.textContent = state.running ? "Generating live" : "Live stream connected";
  };
  es.onerror = () => {
    el.liveDot.className = "live-dot";
    el.liveStatusText.textContent = "Reconnecting stream…";
  };
  es.addEventListener("snapshot", (ev) => {
    const payload = JSON.parse(ev.data);
    state.director = payload.director;
    state.nodes = payload.nodes || [];
    state.jobs = payload.jobs || [];
    state.audit = payload.audit || [];
    state.running = Boolean(payload.running);
    el.liveDot.className = state.running ? "live-dot running" : "live-dot connected";
    el.liveStatusText.textContent = state.running ? "Generating live" : "Live stream connected";
    renderAll({ refreshProof: !state.running });
    loadPlatformData();
  });
  es.addEventListener("job_state", (ev) => {
    const payload = JSON.parse(ev.data);
    state.director = payload.director;
    state.nodes = payload.nodes || state.nodes;
    state.jobs = payload.jobs || state.jobs;
    state.audit = payload.audit || state.audit;
    state.running = Boolean(payload.running);
    if (state.running) state.selectedFrame = 0;
    el.liveDot.className = state.running ? "live-dot running" : "live-dot connected";
    el.liveStatusText.textContent = state.running ? "Generating live" : "Live stream connected";
    renderAll();
  });
  es.addEventListener("frame_event", (ev) => {
    const payload = JSON.parse(ev.data);
    state.director = payload.director;
    state.nodes = payload.nodes || state.nodes;
    if (payload.entry?.event === "frame_completed" && Number.isInteger(payload.entry.frame)) {
      state.selectedFrame = payload.entry.frame;
    }
    renderAll();
  });
  es.addEventListener("job_complete", (ev) => {
    const payload = JSON.parse(ev.data);
    state.director = payload.director;
    state.nodes = payload.nodes || state.nodes;
    state.jobs = payload.jobs || state.jobs;
    state.audit = payload.audit || state.audit;
    state.running = false;
    el.liveDot.className = "live-dot connected";
    el.liveStatusText.textContent = "Live stream connected";
    if (state.director?.status === "verified") {
      el.verifyBanner.className = "verify-banner ok";
      el.verifyBanner.textContent = `Sequence verified — Ed25519 + Merkle root ${state.director.merkle_root?.slice(0, 24)}…`;
    } else if (state.director?.status === "cancelled") {
      el.verifyBanner.className = "verify-banner fail";
      el.verifyBanner.textContent = "Sequence cancelled before completion.";
    }
    renderAll({ refreshProof: true });
    loadPlatformData();
  });
  es.addEventListener("nodes", (ev) => {
    const payload = JSON.parse(ev.data);
    state.nodes = payload.nodes || state.nodes;
    if (payload.director) state.director = payload.director;
    if (payload.audit) state.audit = payload.audit;
    renderNodesTable();
    renderMeshMap();
    updateMetrics();
    loadPlatformData();
  });
  es.addEventListener("audit", (ev) => {
    const payload = JSON.parse(ev.data);
    state.audit = payload.audit || state.audit;
    if (state.platformTab === "audit") renderPlatformTab();
  });
}

// Event listeners
el.topRunBtn.addEventListener("click", () => {
  document.getElementById("director").scrollIntoView({ behavior: "smooth" });
  startSequenceRun();
});
el.runForm.addEventListener("submit", (e) => {
  e.preventDefault();
  startSequenceRun();
});
el.cancelRunBtn.addEventListener("click", cancelActiveRun);

document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    el.promptInput.value = btn.dataset.prompt || "";
  });
});

el.frameCountGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-frames]");
  if (!btn) return;
  state.totalFramesToRun = Number(btn.dataset.frames);
  el.frameCountGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
});

el.modeCanvasBtn.addEventListener("click", () => {
  state.previewMode = "canvas";
  el.modeCanvasBtn.classList.add("active");
  el.modeRefBtn.classList.remove("active");
  updateStage();
});
el.modeRefBtn.addEventListener("click", () => {
  state.previewMode = "ref";
  el.modeRefBtn.classList.add("active");
  el.modeCanvasBtn.classList.remove("active");
  updateStage();
});

el.prevFrameBtn.addEventListener("click", () => { setPlaying(false); selectFrame(state.selectedFrame - 1); });
el.nextFrameBtn.addEventListener("click", () => { setPlaying(false); selectFrame(state.selectedFrame + 1); });
el.playToggleBtn.addEventListener("click", () => setPlaying(!state.playing));
el.frameScrubber.addEventListener("input", (e) => { setPlaying(false); selectFrame(Number(e.target.value), true); });

document.querySelectorAll("button[data-fps]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.fps = Number(btn.dataset.fps);
    document.querySelectorAll("button[data-fps]").forEach((b) => b.classList.toggle("active", b === btn));
    if (state.playing) setPlaying(true);
  });
});

el.logFilterGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-log-filter]");
  if (!btn) return;
  state.logFilter = btn.dataset.logFilter;
  el.logFilterGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
  renderLog();
});

el.frameFilterGroup.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-frame-filter]");
  if (!btn) return;
  state.frameFilter = btn.dataset.frameFilter;
  el.frameFilterGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b === btn));
  renderFrameTable();
});
el.frameSearch.addEventListener("input", (e) => {
  state.frameSearch = e.target.value;
  renderFrameTable();
});

el.filmstrip.addEventListener("click", (e) => {
  const cell = e.target.closest("[data-select-frame]");
  if (!cell) return;
  setPlaying(false);
  selectFrame(Number(cell.dataset.selectFrame), true);
});
el.frameTableBody.addEventListener("click", (e) => {
  const target = e.target.closest("[data-select-frame]");
  if (!target) return;
  setPlaying(false);
  selectFrame(Number(target.dataset.selectFrame), true);
  if (e.target.matches("button[data-select-frame]")) {
    document.getElementById("proof").scrollIntoView({ behavior: "smooth" });
  }
});

el.verifySeqBtn.addEventListener("click", () => verifySequence(null));
el.tamperTestBtn.addEventListener("click", () => verifySequence(state.selectedFrame));

el.nodesTableBody.addEventListener("click", async (e) => {
  const toggleBtn = e.target.closest("button[data-toggle-node]");
  if (toggleBtn) {
    e.stopPropagation();
    const id = toggleBtn.dataset.toggleNode;
    const res = await fetch(`/api/nodes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: toggleBtn.dataset.nextActive === "true" }),
    });
    if (res.ok) {
      const data = await res.json();
      applySnapshot(data);
      loadPlatformData();
    }
    return;
  }
  const removeBtn = e.target.closest("button[data-remove-node]");
  if (removeBtn) {
    e.stopPropagation();
    const res = await fetch(`/api/nodes/${encodeURIComponent(removeBtn.dataset.removeNode)}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      applySnapshot(data);
      loadPlatformData();
    }
    return;
  }
  const row = e.target.closest("tr[data-inspect-node]");
  if (row) {
    state.selectedNodeId = row.dataset.inspectNode;
    renderNodesTable();
  }
});

el.ndCloseBtn.addEventListener("click", () => {
  state.selectedNodeId = null;
  el.nodeDetailPanel.hidden = true;
  renderNodesTable();
});

async function patchSelectedNode(patch) {
  if (!state.selectedNodeId) return;
  const res = await fetch(`/api/nodes/${encodeURIComponent(state.selectedNodeId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (res.ok) {
    const data = await res.json();
    applySnapshot(data);
    loadPlatformData();
  }
}

el.ndBattery.addEventListener("input", (e) => {
  el.ndBatteryVal.textContent = `${e.target.value}%`;
});
el.ndBattery.addEventListener("change", (e) => patchSelectedNode({ battery_pct: Number(e.target.value) }));

el.ndTemp.addEventListener("input", (e) => {
  el.ndTempVal.textContent = `${e.target.value}°C`;
});
el.ndTemp.addEventListener("change", (e) => patchSelectedNode({ temperature_c: Number(e.target.value) }));

el.nodeRel.addEventListener("input", (e) => {
  el.nodeRelVal.textContent = `${e.target.value}%`;
});

el.detectDeviceBtn.addEventListener("click", () => {
  const ua = navigator.userAgent || "";
  const label = /iPhone/i.test(ua)
    ? "iPhone · Contributed"
    : /Android/i.test(ua)
      ? "Android Phone · Contributed"
      : /Mac/i.test(ua)
        ? "Mac · WebGPU Donor"
        : "Desktop · Local Donor";
  const cores = navigator.hardwareConcurrency || 4;
  el.nodeName.value = label;
  el.nodeCap.value = `webgpu|threads:${cores}`;
  el.donateMessage.className = "form-msg";
  el.donateMessage.textContent = "Detected locally in your browser. Click Join Compute Pool.";
});

el.donateForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.donateMessage.className = "form-msg";
  el.donateMessage.textContent = "";
  el.donateSubmitBtn.disabled = true;
  try {
    const res = await fetch("/api/nodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        device_name: el.nodeName.value.trim(),
        region: el.nodeRegion.value,
        capability: el.nodeCap.value.trim(),
        ram_available_mb: Number(el.nodeRam.value) || 4096,
        reliability: Number(el.nodeRel.value) / 100,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      el.donateMessage.className = "form-msg error";
      el.donateMessage.textContent = data.error || "Could not register device.";
      return;
    }
    if (Array.isArray(data.nodes)) {
      applySnapshot(data);
      loadPlatformData();
    }
    el.donateMessage.textContent = `Joined pool: ${data.node.device_name} [${data.node.key_fingerprint}]`;
    el.nodeName.value = "";
  } catch (err) {
    el.donateMessage.className = "form-msg error";
    el.donateMessage.textContent = `Request failed: ${err.message}`;
  } finally {
    el.donateSubmitBtn.disabled = false;
  }
});

document.querySelectorAll("button[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.platformTab = btn.dataset.tab;
    document.querySelectorAll("button[data-tab]").forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    renderPlatformTab();
  });
});

el.platformTabContent.addEventListener("click", (e) => {
  const catBtn = e.target.closest("button[data-audit-cat]");
  if (!catBtn) return;
  state.auditCategory = catBtn.dataset.auditCat;
  renderPlatformTab();
});

// Celestial scroll progress indicator (compositor-only transform)
const scrollProgressBar = document.getElementById("celestialScrollProgress");
if (scrollProgressBar) {
  let ticking = false;
  const updateScrollBar = () => {
    const doc = document.documentElement;
    const max = Math.max(1, doc.scrollHeight - window.innerHeight);
    const ratio = Math.max(0, Math.min(1, window.scrollY / max));
    scrollProgressBar.style.transform = `scaleX(${ratio})`;
    ticking = false;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollBar);
      }
    },
    { passive: true }
  );
  updateScrollBar();
}

connectStream();
