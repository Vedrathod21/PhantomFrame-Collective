# 🚀 PhantomFrame Collective

**Cloud Dynasty** · Beyond Boundaries, Beyond Time.  
*Built on Vision, United by Purpose, Defined by Infinity.*

---

## 📌 What is this project?

**PhantomFrame Collective** is an open-source distributed frame-scheduling and cryptographic verification prototype built under the **Cloud Dynasty** visual and architectural system. It demonstrates how users can volunteer idle phone/device compute for parallel frame generation, track every job live from a mobile or desktop Director View, and verify every returned frame using real **Ed25519** signatures and **SHA-256 / Merkle tree** proofs.

> **Honesty Note:** Cryptographic proofs, signed task assignments, replay protection, health-gated scheduling, chunk integrity checks, rate limiting, and audit logging are **fully implemented**. Physical phone NPU/GPU neural inference, hardware TEE attestation, and direct WebRTC peer data channels are currently **simulated** or **interface-ready** contracts.

---

## 🎯 Problem Statement

Many users and developers face challenges such as:

- High cloud GPU bills when experimenting with parallel sequence generation and distributed workloads.
- Lack of verifiable trust when work is executed on remote or volunteer devices (tampered outputs, replayed messages, or forged assignments).
- Poor real-time observability into which node owns, retries, or completes each unit of work across regions.
- Rigid architectures tightly coupled to one ML runtime instead of clean hardware abstraction layers.
- Misleading prototypes that blur the line between simulated edge compute and real hardware acceleration.

---

## ✨ Features

- **Real-Time Director View (SSE):** Live desktop and mobile dashboard streaming `job_started`, `frame_assigned`, `frame_completed`, `frame_failed` (retries), `assembling`, `cancelled`, and `verified` events.
- **Ed25519 Cryptographic Trust Layer (v2.0):** Per-node and coordinator asymmetric identity keypairs (`node:crypto`), signed task assignments, signed frame results, legacy HMAC-SHA256 verification (`timingSafeEqual`), and zero hardcoded secret literals.
- **Replay Protection & Tamper Detection:** `ReplayGuard` enforces nonce uniqueness and timestamp skew limits, paired with a live one-click **Test Tamper** verification flow.
- **SHA-256 & Binary Merkle Tree Explorer:** Full sequence Merkle root computation, step-by-step inclusion path verification, and downloadable `sequence_proof.json`.
- **Intelligent Scored Scheduler:** Health-gated node allocation (battery floor, thermal ceiling, RAM floor), dynamic reliability EMA, weighted strategies (`balanced`, `latency`, `reliability`, `region`), duplicate-task guards, live job cancellation, deterministic seeds, and job execution history.
- **Volunteer Phone Pool & Device Donation:** Interactive telemetry controls (battery/temperature sliders), local browser device detection, online/pause toggles, and node removal.
- **Compute HAL & Versioned Model Registry:** Hardware abstraction descriptors for `simulated-edge`, `webgpu`, `onnxruntime`, `litert`, `coreml`, and `vulkan-opencl`, plus live compatibility checks against connected devices.
- **P2P Chunk Integrity & Audit Trail:** Per-chunk SHA-256 framing/reassembly self-checks alongside an HTTP/SSE relay status readout, sliding-window rate limiting, security headers, and a structured operational/security `AuditLog`.
- **Cloud Dynasty Design System:** Celestial Sovereignty palette (`#030509` Infinite Black, `#080F1D` Midnight Navy, `#C8A96B` Dynasty Gold, `#D9E0E8` Cloud Silver), Seven Pillars page architecture, custom geometric emblem, **Light Realm** (`#F4F3EF` Eternal Ivory) contrast band, and full reduced-motion support.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Runtime** | Node.js 22 (ES Modules) |
| **Server & Streaming** | Express 5 + Server-Sent Events (SSE) |
| **Cryptography** | Node.js built-in `node:crypto` (Ed25519, SHA-256, HMAC-SHA256, `timingSafeEqual`, CSPRNG) |
| **Frontend** | Vanilla HTML5, CSS3 (Cloud Dynasty design tokens), ES Modules, Canvas 2D, inline SVG |
| **Typography** | Cormorant Garamond, Instrument Serif, Manrope, Space Grotesk, IBM Plex Mono |
| **Testing** | Node.js built-in test runner (`node:test` + `node:assert/strict`) |

---

## 📥 Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/Vedrathod21/PhantomFrame-Collective.git
   cd PhantomFrame-Collective
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Optional environment configuration**
   Copy `.env.example` to `.env` if you want to customize runtime flags:
   ```bash
   cp .env.example .env
   ```
   Leave `PHANTOMFRAME_SECRET` empty to use an auto-generated ephemeral secret in memory.

---

## 🚀 How to Use

- **Start the live Command Center & API server (port 3000):**
  ```bash
  npm run dev
  ```
  Open `http://localhost:3000` on desktop or mobile.

- **Run the automated test suite:**
  ```bash
  npm test
  ```

- **Run syntax checks (build & lint):**
  ```bash
  npm run build
  npm run lint
  ```

- **Run the standalone CLI demo:**
  ```bash
  npm run demo
  ```

### Key API Endpoints

| Method & Route | Purpose |
|---|---|
| `GET /api/health` | Service version, active sequence ID, and coordinator Ed25519 key fingerprint |
| `GET /api/stream` | Real-time SSE stream broadcasting job, frame, node, and audit events |
| `GET /api/director` | Current sequence snapshot, frame ownership map, and replay guard metrics |
| `POST /api/demo/run` | Start a sequence job (`prompt`, `total_frames`, `strategy`, `preferred_region`, `seed`, `retries`) |
| `POST /api/jobs/:id/cancel` | Cancel an active running sequence |
| `GET /api/jobs` | Recent job execution history |
| `GET /api/nodes` / `GET /api/nodes/:id` | List all nodes or inspect telemetry & contribution history |
| `POST /api/nodes` / `PATCH /api/nodes/:id` / `DELETE /api/nodes/:id` | Register, update health/status, or remove volunteer devices |
| `GET /api/proof` / `GET /api/proof/:frameIndex` | Sequence proof JSON or frame proof + Merkle inclusion path |
| `POST /api/proof/verify` | Verify sequence proof (accepts optional `tamper_frame_index` for tamper testing) |
| `GET /api/models` / `POST /api/models/compatibility` | Model Registry specs, Compute HAL adapters, and node compatibility checks |
| `GET /api/p2p/status` | Active relay transport status and chunk SHA-256 self-check |
| `GET /api/audit` | Structured operational and security audit log |
| `GET /api/system/status` | Honest matrix separating implemented, simulated, interface-ready, and planned subsystems |

---

## 🏗️ Project Architecture

The project follows a modular architecture:

- **Input Layer:**
  - `public/index.html`, `public/app.js` — Sequence composer (prompt, presets, frame count, strategy, region preference, deterministic seed), device donation form, simulated health sliders, and REST API request bodies.
  - `src/security.js` — Security headers, sliding-window rate limiter, input sanitization, allowlists, and numeric bounds clamping.

- **Processing Layer:**
  - `src/coordinator.js` — Intelligent health-gated scheduler with weighted scoring (`balanced`, `latency`, `reliability`, `region`), bounded parallel workers, duplicate-task guard, retries, live cancellation, and bounded job history.
  - `src/node.js` — Simulated `PhoneNode` executing signed task assignments, updating dynamic reliability EMA, and tracking telemetry & contribution history.
  - `src/computeEngine.js` & `src/modelRegistry.js` — Hardware Abstraction Layer (HAL) adapters and versioned model compatibility evaluator.

- **Logic Layer:**
  - `src/cryptoProof.js` — Ed25519 keypairs, signed assignments, v2 frame proofs, legacy HMAC-SHA256 fallback, `ReplayGuard`, binary Merkle tree root, and inclusion path verification.
  - `src/p2pLayer.js` — Chunked transfer framing with per-chunk and full-payload SHA-256 integrity checks plus WebRTC transport blueprint.
  - `src/auditLog.js` — Bounded structured operational and security event ring buffer.

- **Output Layer:**
  - `server.js` — Express 5 server exposing REST endpoints, SSE live streams, and static assets.
  - `public/styles.css` & `branding/cloud_dynasty_tokens.css` — Cloud Dynasty Seven Pillars UI including the interactive Canvas player, SVG global mesh map, **Light Realm** architecture tabs, Trust & Verification Center, and downloadable proof JSON (`demo/sequence_proof.json`, `demo/live_log.json`).

For a detailed capability matrix and P0–P5 roadmap, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 💡 Why use this project?

- **Transparent Engineering:** Clearly distinguishes real implemented cryptography and scheduling from simulated edge hardware and future runtimes.
- **Zero Heavyweight Dependencies:** Built on Node.js 22 built-ins (`node:crypto`, `node:test`) and Express 5 — easy to audit, run, and extend.
- **Offline-Verifiable Integrity:** Anyone with the proof package and public keys can independently verify sequence ordering, frame hashes, nonces, and Merkle roots.
- **Privacy-First Defaults:** No external LLM or cloud compute API calls, zero hardcoded secret literals, private keys kept strictly in memory, and user-controlled device participation.
- **Cohesive Brand & UX:** Combines functional distributed systems observability with the Cloud Dynasty aesthetic on both desktop and mobile.

---

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
PhantomFrame Collective is an open-source reference platform demonstrating distributed frame scheduling across volunteer devices with Ed25519 cryptographic proofs, Merkle verification, and a live Director View.

### Is this project free?
Yes. It is open-source and runs completely locally with zero required paid cloud APIs or external compute bills.

### How can I install it?
Clone the repository, run `npm install`, and start the server with `npm run dev`. See the [Installation](#-installation) section or [`FAQ.md`](FAQ.md) for more details.

### Can developers contribute?
Yes! Contributions covering WebGPU execution, persistent storage, documentation, tests, and UI accessibility are welcome. Please read [`CONTRIBUTING.md`](CONTRIBUTING.md) first.

### Is it suitable for beginners?
Yes. The codebase uses clean, zero-build ES modules with minimal dependencies and clear documentation, making it easy to inspect, run, and experiment with.

---

## 🤝 Contributing

Contributions are welcome! Please review [`CONTRIBUTING.md`](CONTRIBUTING.md) for the fork/branch/PR workflow and coding guidelines.

---

## 🐛 Issues and Feedback

Found a bug or have a suggestion? Open an issue using the template at [`.github/ISSUE_TEMPLATE/bug_report.md`](.github/ISSUE_TEMPLATE/bug_report.md).

---

## 📄 License

Released under the **Apache-2.0** spirit (as noted in the repository's original license recommendation). Review the repository root before redistributing commercially.

---

## ⭐ Support

If you find PhantomFrame Collective helpful or inspiring, please consider giving the repository a **star**, sharing feedback, or connecting with the author — see [`AUTHOR/ABOUT.md`](AUTHOR/ABOUT.md).

---

### Relevant GitHub Profile README Keywords

`distributed-computing` · `edge-ai` · `cryptography` · `ed25519` · `merkle-tree` · `replay-protection` · `zero-cloud` · `privacy-first` · `nodejs` · `express` · `server-sent-events` · `webgpu` · `onnx-runtime` · `litert` · `open-source` · `distributed-scheduler` · `cloud-dynasty` · `phantomframe-collective`
