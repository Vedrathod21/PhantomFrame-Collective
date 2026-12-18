/**
 * PhantomFrame Collective — Live Director View Client
 * Streams SSE coordinator events, renders procedural cinematic frames & node mesh,
 * inspects real SHA-256 + Merkle proofs, tests tamper detection, and lets users donate a device.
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
  running: false,
  selectedFrame: 0,
  totalFramesToRun: 16,
  previewMode: "canvas", // canvas | ref
  playing: false,
  fps: 8,
  playTimer: null,
  frameFilter: "all",
  frameSearch: "",
  logFilter: "all",
  proofDetail: null,
};

// DOM references
const el = {
  topRunBtn: document.getElementById("topRunBtn"),
  composerRunBtn: document.getElementById("composerRunBtn"),
  runForm: document.getElementById("runForm"),
  promptInput: document.getElementById("promptInput"),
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

  proofSelectedLabel: document.getElementById("proofSelectedLabel"),
  proofDetails: document.getElementById("proofDetails"),
  merklePathStatus: document.getElementById("merklePathStatus"),
  merkleSteps: document.getElementById("merkleSteps"),
  verifySeqBtn: document.getElementById("verifySeqBtn"),
  tamperTestBtn: document.getElementById("tamperTestBtn"),
  verifyBanner: document.getElementById("verifyBanner"),

  nodeCountMeta: document.getElementById("nodeCountMeta"),
  nodesTableBody: document.getElementById("nodesTableBody"),
  donateForm: document.getElementById("donateForm"),
  detectDeviceBtn: document.getElementById("detectDeviceBtn"),
  nodeName: document.getElementById("nodeName"),
  nodeRegion: document.getElementById("nodeRegion"),
  nodeCap: document.getElementById("nodeCap"),
  nodeRel: document.getElementById("nodeRel"),
  nodeRelVal: document.getElementById("nodeRelVal"),
  donateSubmitBtn: document.getElementById("donateSubmitBtn"),
  donateMessage: document.getElementById("donateMessage"),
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

/**
 * Render an atmospheric cinematic frame on the 16:9 canvas driven deterministically
 * by the prompt, frame index, and real frame status/hash (no external image URLs).
 */
function renderProceduralFrame(frameObj) {
  const canvas = el.frameCanvas;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const prompt = state.director?.prompt || "";
  const idx = frameObj ? frameObj.index : 0;
  const total = Math.max(1, state.director?.total_frames || 16);
  const progress = idx / Math.max(1, total - 1);
  const baseSeed = hashSeed(prompt.toLowerCase());
  const rng = makeRng(baseSeed + 17);

  // Subtle scene mood detection from prompt
  const p = prompt.toLowerCase();
  const isSunrise = p.includes("sunrise") || p.includes("orbit") || p.includes("aurora");
  const isMonsoon = p.includes("monsoon") || p.includes("lantern") || p.includes("courtyard");

  // Sky gradient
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

  // Horizon atmospheric glow drifting smoothly across the sequence
  const glowX = w * (0.28 + progress * 0.44);
  const glowY = h * (isSunrise ? 0.56 - progress * 0.08 : 0.64);
  const glow = ctx.createRadialGradient(glowX, glowY, 12, glowX, glowY, w * 0.48);
  glow.addColorStop(0, isSunrise ? "rgba(218,186,120,0.42)" : "rgba(200,169,107,0.34)");
  glow.addColorStop(0.4, isSunrise ? "rgba(62,120,170,0.22)" : "rgba(49,93,145,0.22)");
  glow.addColorStop(1, "rgba(3,5,9,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Distant stars or aurora ribbons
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
    // Orbital horizon arc
    ctx.save();
    ctx.strokeStyle = "rgba(200,169,107,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 1.48, h * 0.96, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();

    const band = ctx.createLinearGradient(0, h * 0.2, w, h * 0.38);
    band.addColorStop(0, "rgba(101,80,160,0)");
    band.addColorStop(0.4, "rgba(79,131,189,0.24)");
    band.addColorStop(0.7, "rgba(200,169,107,0.18)");
    band.addColorStop(1, "rgba(101,80,160,0)");
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.28 + Math.sin(progress * Math.PI * 2) * 14);
    ctx.bezierCurveTo(w * 0.33, h * 0.14, w * 0.66, h * 0.36, w, h * 0.22);
    ctx.lineTo(w, h * 0.42);
    ctx.bezierCurveTo(w * 0.66, h * 0.48, w * 0.33, h * 0.28, 0, h * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Parallax vertical architectural towers / ridges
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
        const x = ((i * colW + shift) % (w + 160) + (w + 160)) % (w + 160) - 80;
        const y = baseY - th;

        ctx.fillStyle = shade;
        ctx.fillRect(x, y, tw, h - y);

        // Warm lit windows / lanterns
        const windowChance = layer === 2 ? 0.45 : 0.65;
        if (rng() < windowChance) {
          const cols = Math.max(2, Math.floor(tw / 12));
          const rows = Math.max(3, Math.floor(th / 20));
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              if (rng() > 0.72) {
                const gold = rng() > 0.38;
                ctx.fillStyle = gold
                  ? `rgba(200,169,107,${0.25 + rng() * 0.5})`
                  : `rgba(110,160,215,${0.2 + rng() * 0.4})`;
                const wx = x + 6 + c * ((tw - 10) / cols);
                const wy = y + 10 + r * 16;
                ctx.fillRect(wx, wy, isMonsoon ? 4 : 3, isMonsoon ? 6 : 2);
              }
            }
          }
        }
      }
    }

    // Soft atmospheric fog strip between layers
    const fog = ctx.createLinearGradient(0, baseY - 35, 0, baseY + 40);
    fog.addColorStop(0, "rgba(18,32,54,0)");
    fog.addColorStop(0.5, isMonsoon ? "rgba(200,169,107,0.06)" : "rgba(49,93,145,0.1)");
    fog.addColorStop(1, "rgba(3,5,9,0)");
    ctx.fillStyle = fog;
    ctx.fillRect(0, baseY - 35, w, 75);
  }

  // Water / wet street reflection shimmer for monsoon or dusk
  if (isMonsoon) {
    for (let i = 0; i < 24; i++) {
      const rx = rng() * w;
      const ry = h * 0.8 + rng() * h * 0.18;
      ctx.fillStyle = `rgba(200,169,107,${0.08 + rng() * 0.14})`;
      ctx.fillRect(rx, ry, 28 + rng() * 64, 2);
    }
  }

  // Overlay subtle state treatment when frame is still pending or generating
  if (!frameObj || frameObj.status === "pending") {
    ctx.fillStyle = "rgba(3,5,9,0.72)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(170,183,200,0.75)";
    ctx.font = "500 18px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Frame ${pad2(idx)} queued for phone pool`, w / 2, h / 2);
    ctx.textAlign = "left";
  } else if (frameObj.status === "assigned") {
    ctx.fillStyle = "rgba(8,15,29,0.52)";
    ctx.fillRect(0, 0, w, h);
    // Subtle scan band showing active frame compute
    const scanY = (idx * 67 + Date.now() * 0.12) % h;
    const scanGrad = ctx.createLinearGradient(0, scanY - 26, 0, scanY + 26);
    scanGrad.addColorStop(0, "rgba(79,131,189,0)");
    scanGrad.addColorStop(0.5, "rgba(79,131,189,0.28)");
    scanGrad.addColorStop(1, "rgba(79,131,189,0)");
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 26, w, 52);

    ctx.fillStyle = "#d9e0e8";
    ctx.font = "500 17px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`Rendering on ${frameObj.device || "phone node"}…`, w / 2, h / 2);
    ctx.textAlign = "left";
  }

  // Subtle top hairline accent (Dynasty Gold)
  ctx.fillStyle = frameObj?.status === "completed" ? "#c8a96b" : "#315d91";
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
    const metaParts = [];
    if (frameObj.device) metaParts.push(frameObj.device);
    if (frameObj.region) metaParts.push(frameObj.region);
    if (frameObj.latency) metaParts.push(`${frameObj.latency}s`);
    if (frameObj.hash) metaParts.push(frameObj.hash.slice(0, 12));
    el.stageSub.textContent = metaParts.join(" · ") || "Awaiting volunteer node";
  } else {
    el.stageCaption.textContent = "No frame selected";
    el.stageSub.textContent = "—";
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

  const statusText = String(d.status || "idle").toUpperCase();
  el.mStatus.textContent = statusText;
  el.mStatus.className = "metric-value";
  if (d.status === "verified") el.mStatus.classList.add("gold");
  else if (d.status === "running" || d.status === "assembling") el.mStatus.classList.add("blue");
  else if (d.status === "failed") el.mStatus.classList.add("danger");

  const pct = Math.round((d.progress || 0) * 100);
  el.mProgress.textContent = `${pct}%`;
  el.progressBar.setAttribute("aria-valuenow", String(pct));
  el.progressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, d.progress || 0))})`;

  const online = d.nodes_online ?? state.nodes.filter((n) => n.active).length;
  const totalNodes = d.nodes_total ?? state.nodes.length;
  el.mNodes.textContent = `${online} / ${totalNodes}`;
  el.mElapsed.textContent = `${Number(d.elapsed || 0).toFixed(2)}s`;

  if (d.merkle_root) {
    el.mMerkle.textContent = `${d.merkle_root.slice(0, 14)}…`;
    el.mMerkle.title = d.merkle_root;
  } else {
    el.mMerkle.textContent = "Assembling…";
    el.mMerkle.title = "";
  }

  el.seqIdLabel.textContent = `Sequence ${d.sequence_id || "—"}`;
  el.topRunBtn.disabled = state.running;
  el.composerRunBtn.disabled = state.running;
  el.topRunBtn.textContent = state.running ? "Generating…" : "Run Sequence";
  el.composerRunBtn.textContent = state.running ? "Generating…" : "Run Sequence";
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
    const strokeW = stat.generating > 0 ? 1.8 : 1;

    if (stat.total > 0) {
      arcs += `<path d="M ${coord.x} ${coord.y} Q ${midX} ${midY} ${DIRECTOR_HUB.x} ${DIRECTOR_HUB.y}" fill="none" stroke="${stroke}" stroke-width="${strokeW}"/>`;
    }

    const fill =
      stat.generating > 0
        ? "#6397d4"
        : stat.completed > 0
          ? "#c8a96b"
          : stat.online > 0
            ? "#5a6b84"
            : "#252f3d";
    const radius = stat.generating > 0 ? 7 : stat.total > 0 ? 5.5 : 3.5;

    nodesSvg += `
      <g>
        ${stat.generating > 0 ? `<circle cx="${coord.x}" cy="${coord.y}" r="14" fill="rgba(79,131,189,0.22)"/>` : ""}
        <circle cx="${coord.x}" cy="${coord.y}" r="${radius}" fill="${fill}" stroke="#030509" stroke-width="1.5"/>
        <text x="${coord.x}" y="${coord.y - 12}" text-anchor="middle" fill="${stat.total > 0 ? "#d9e0e8" : "#5f6b7d"}" font-family="IBM Plex Mono, monospace" font-size="10">${esc(coord.label)}</text>
        ${stat.total > 0 ? `<text x="${coord.x}" y="${coord.y + 18}" text-anchor="middle" fill="#929cab" font-family="IBM Plex Mono, monospace" font-size="9">${stat.completed}f · ${stat.online}n</text>` : ""}
      </g>`;
  }

  // Director hub marker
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
        body = `<strong>Started</strong> sequence with ${esc(e.frames)} frames`;
      } else if (e.event === "frame_assigned") {
        cls = "blue";
        const tryNote = e.attempt > 1 ? ` (retry ${e.attempt})` : "";
        body = `<strong>Frame ${pad2(e.frame)}</strong> assigned to ${esc(e.device || e.node)} · ${esc(e.region || "")}${tryNote}`;
      } else if (e.event === "frame_completed") {
        cls = "gold";
        body = `<strong>Frame ${pad2(e.frame)}</strong> completed by ${esc(e.device || e.node)} · ${esc(e.latency)}s · ${esc(e.content_hash)}`;
      } else if (e.event === "frame_failed") {
        cls = "danger";
        body = `<strong>Frame ${pad2(e.frame)}</strong> failed on ${esc(e.device || e.node)} — retrying`;
      } else if (e.event === "assembling") {
        body = `<strong>Assembling</strong> ${esc(e.frames)} frames and building Merkle root`;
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
      const label = f.status === "completed" ? (f.attempts > 1 ? `Done · ${f.attempts}x` : "Done") : f.status === "assigned" ? "Working" : f.status;
      return `
        <button type="button" class="${classes.join(" ")}" data-select-frame="${f.index}" aria-label="Select frame ${f.index}, ${f.status}">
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
    el.frameTableBody.innerHTML = `<tr><td colspan="8" class="empty-state">No frames match the current filter.</td></tr>`;
    return;
  }

  el.frameTableBody.innerHTML = filtered
    .map((f) => {
      const isSelected = f.index === state.selectedFrame;
      return `
        <tr data-select-frame="${f.index}" class="${isSelected ? "selected-row" : ""}">
          <td class="mono">${pad2(f.index)}</td>
          <td><span class="state-text ${esc(f.status)}">${esc(f.status)}</span></td>
          <td>${esc(f.device || "—")}</td>
          <td>${esc(f.region || "—")}</td>
          <td class="num">${esc(f.attempts ?? 0)}</td>
          <td class="num">${f.latency ? `${f.latency.toFixed(4)}s` : "—"}</td>
          <td class="mono">${esc(f.hash || "—")}</td>
          <td><button class="btn btn-ghost btn-sm" type="button" data-select-frame="${f.index}">Inspect</button></td>
        </tr>`;
    })
    .join("");
}

function renderNodesTable() {
  const nodes = state.nodes || [];
  const activeCount = nodes.filter((n) => n.active).length;
  el.nodeCountMeta.textContent = `${activeCount} online · ${nodes.length} total`;

  if (nodes.length === 0) {
    el.nodesTableBody.innerHTML = `<tr><td colspan="7" class="empty-state">No phones registered yet. Add one using Donate your device.</td></tr>`;
    return;
  }

  el.nodesTableBody.innerHTML = nodes
    .map((n) => {
      const stateCls = n.active ? "completed" : "offline";
      const stateLabel = n.active ? "online" : "paused";
      return `
        <tr>
          <td>${esc(n.device_name)}</td>
          <td>${esc(n.region)}</td>
          <td class="mono">${esc(n.capability)}</td>
          <td class="num">${esc(n.frames_completed)}</td>
          <td class="num">${Math.round((n.reliability || 0) * 100)}%</td>
          <td><span class="state-text ${stateCls}">${stateLabel}</span></td>
          <td style="text-align:right;">
            <button class="btn btn-ghost btn-sm" type="button" data-toggle-node="${esc(n.node_id)}" data-next-active="${!n.active}">${n.active ? "Pause" : "Resume"}</button>
            <button class="btn btn-ghost btn-sm" type="button" data-remove-node="${esc(n.node_id)}" aria-label="Remove ${esc(n.device_name)}">Remove</button>
          </td>
        </tr>`;
    })
    .join("");
}

async function loadProofDetail(frameIndex) {
  el.proofSelectedLabel.textContent = `Frame ${pad2(frameIndex)}`;
  try {
    const res = await fetch(`/api/proof/${frameIndex}`);
    if (!res.ok) {
      el.proofDetails.innerHTML = `
        <dt class="kv-key">Status</dt>
        <dd class="kv-val">Frame proof is available once the sequence finishes assembling.</dd>`;
      el.merklePathStatus.textContent = "Pending";
      el.merkleSteps.innerHTML = `<div class="empty-state">Waiting for sequence Merkle root…</div>`;
      return;
    }
    const data = await res.json();
    state.proofDetail = data;
    const p = data.proof;

    el.proofDetails.innerHTML = `
      <dt class="kv-key">Device</dt><dd class="kv-val">${esc(data.device || "—")} (${esc(data.region || "—")})</dd>
      <dt class="kv-key">Node ID</dt><dd class="kv-val">${esc(p.node_id)}</dd>
      <dt class="kv-key">Fingerprint</dt><dd class="kv-val">${esc(p.device_fingerprint)}</dd>
      <dt class="kv-key">Capability</dt><dd class="kv-val">${esc(p.capability_claim)}</dd>
      <dt class="kv-key">Content SHA-256</dt><dd class="kv-val">${esc(p.content_hash)}</dd>
      <dt class="kv-key">Attestation Sig</dt><dd class="kv-val">${esc(p.proof_signature)}</dd>
      <dt class="kv-key">Nonce</dt><dd class="kv-val">${esc(p.nonce)}</dd>
      <dt class="kv-key">Timestamp</dt><dd class="kv-val">${esc(new Date(p.timestamp * 1000).toISOString())}</dd>
      <dt class="kv-key">Payload Header</dt><dd class="kv-val">${esc(data.payload_preview || "—")}</dd>
    `;

    el.merklePathStatus.textContent = data.path_valid ? "Path valid" : "Path invalid";
    el.merklePathStatus.className = `mono state-text ${data.path_valid ? "completed" : "failed"}`;

    const stepsHtml = (data.merkle_path || [])
      .map(
        (step, i) => `
          <div class="merkle-step">
            <span class="merkle-pos">L${i + 1} · ${esc(step.position.toUpperCase())}</span>
            <span class="merkle-hash" title="${esc(step.hash)}">${esc(step.hash)}</span>
          </div>`
      )
      .join("");

    el.merkleSteps.innerHTML = `
      <div class="merkle-step">
        <span class="merkle-pos">LEAF ${pad2(p.frame_index)}</span>
        <span class="merkle-hash" title="${esc(p.content_hash)}">${esc(p.content_hash)}</span>
      </div>
      ${stepsHtml}
      <div class="merkle-step">
        <span class="merkle-pos">ROOT</span>
        <span class="merkle-hash" title="${esc(data.merkle_root)}">${esc(data.merkle_root)}</span>
      </div>
    `;
  } catch {
    el.merklePathStatus.textContent = "Unavailable";
  }
}

function selectFrame(index, shouldFetchProof = true) {
  const total = Math.max(1, state.director?.total_frames || 16);
  state.selectedFrame = ((index % total) + total) % total;
  updateStage();
  renderFilmstrip();
  renderFrameTable();
  if (shouldFetchProof && !state.running) {
    loadProofDetail(state.selectedFrame);
  }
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
  renderNodesTable();
  if (refreshProof) {
    loadProofDetail(state.selectedFrame);
  }
}

async function startSequenceRun(promptOverride = null) {
  if (state.running) return;
  setPlaying(false);
  el.runMessage.textContent = "";
  el.runMessage.className = "form-msg";
  el.verifyBanner.className = "verify-banner";
  el.verifyBanner.textContent = "Generating sequence across active volunteer phones…";

  const prompt = (promptOverride ?? el.promptInput.value).trim();
  try {
    const res = await fetch("/api/demo/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        total_frames: state.totalFramesToRun,
        retries: 2,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      el.runMessage.textContent = data.error || "Could not start sequence.";
      el.runMessage.classList.add("error");
      return;
    }
    el.runMessage.textContent = `Live run started: ${data.sequence_id} (${data.total_frames} frames)`;
  } catch (err) {
    el.runMessage.textContent = `Network error: ${err.message}`;
    el.runMessage.classList.add("error");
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
    if (data.ok) {
      el.verifyBanner.className = "verify-banner ok";
      el.verifyBanner.textContent = `PASS — All frame hashes, node attestations, Merkle root, and assembled hash verified (${data.message}).`;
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

function connectStream() {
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
    state.running = Boolean(payload.running);
    el.liveDot.className = state.running ? "live-dot running" : "live-dot connected";
    el.liveStatusText.textContent = state.running ? "Generating live" : "Live stream connected";
    renderAll({ refreshProof: !state.running });
  });

  es.addEventListener("job_state", (ev) => {
    const payload = JSON.parse(ev.data);
    state.director = payload.director;
    state.nodes = payload.nodes || state.nodes;
    state.running = Boolean(payload.running);
    state.selectedFrame = 0;
    el.liveDot.className = "live-dot running";
    el.liveStatusText.textContent = "Generating live";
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
    state.running = false;
    el.liveDot.className = "live-dot connected";
    el.liveStatusText.textContent = "Live stream connected";
    if (state.director?.status === "verified") {
      el.verifyBanner.className = "verify-banner ok";
      el.verifyBanner.textContent = `Sequence verified — Merkle root ${state.director.merkle_root?.slice(0, 24)}…`;
    } else if (state.director?.status === "failed") {
      el.verifyBanner.className = "verify-banner fail";
      el.verifyBanner.textContent = "Sequence failed verification or ran out of online nodes.";
    }
    renderAll({ refreshProof: true });
  });

  es.addEventListener("nodes", (ev) => {
    const payload = JSON.parse(ev.data);
    state.nodes = payload.nodes || state.nodes;
    if (payload.director) state.director = payload.director;
    renderNodesTable();
    renderMeshMap();
    updateMetrics();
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

el.prevFrameBtn.addEventListener("click", () => {
  setPlaying(false);
  selectFrame(state.selectedFrame - 1);
});

el.nextFrameBtn.addEventListener("click", () => {
  setPlaying(false);
  selectFrame(state.selectedFrame + 1);
});

el.playToggleBtn.addEventListener("click", () => {
  setPlaying(!state.playing);
});

el.frameScrubber.addEventListener("input", (e) => {
  setPlaying(false);
  selectFrame(Number(e.target.value), true);
});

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
    const id = toggleBtn.dataset.toggleNode;
    const nextActive = toggleBtn.dataset.nextActive === "true";
    await fetch(`/api/nodes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: nextActive }),
    });
    return;
  }

  const removeBtn = e.target.closest("button[data-remove-node]");
  if (removeBtn) {
    const id = removeBtn.dataset.removeNode;
    await fetch(`/api/nodes/${encodeURIComponent(id)}`, { method: "DELETE" });
  }
});

el.nodeRel.addEventListener("input", (e) => {
  el.nodeRelVal.textContent = `${e.target.value}%`;
});

el.detectDeviceBtn.addEventListener("click", () => {
  const ua = navigator.userAgent || "";
  const isPhone = /Android|iPhone|iPad|Mobile/i.test(ua);
  const label = /iPhone/i.test(ua)
    ? "iPhone · Contributed"
    : /Android/i.test(ua)
      ? "Android Phone · Contributed"
      : /Mac/i.test(ua)
        ? "Mac · WebGPU Donor"
        : isPhone
          ? "Mobile Device"
          : "Desktop · Local Donor";
  const cores = navigator.hardwareConcurrency || 4;
  el.nodeName.value = label;
  el.nodeCap.value = `webgpu|threads:${cores}`;
  el.donateMessage.className = "form-msg";
  el.donateMessage.textContent = "Detected locally in your browser. Review and click Join Compute Pool.";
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
        reliability: Number(el.nodeRel.value) / 100,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      el.donateMessage.className = "form-msg error";
      el.donateMessage.textContent = data.error || "Could not register device.";
      return;
    }
    el.donateMessage.textContent = `Joined pool: ${data.node.device_name} (${data.node.node_id})`;
    el.nodeName.value = "";
  } catch (err) {
    el.donateMessage.className = "form-msg error";
    el.donateMessage.textContent = `Request failed: ${err.message}`;
  } finally {
    el.donateSubmitBtn.disabled = false;
  }
});

// Boot
connectStream();
