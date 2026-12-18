# 🧑‍🔬 Frequently Asked Questions (FAQ) — PhantomFrame Collective

---

## General Questions

### What is PhantomFrame Collective?
PhantomFrame Collective is an open-source distributed frame-scheduling prototype styled under the **Cloud Dynasty** brand architecture. It demonstrates how idle device compute can execute parallel frame tasks across regions, stream live progress to a mobile or desktop Director View, and return results backed by **Ed25519** signatures and **SHA-256 / Merkle tree** proofs.

### Why was this project created?
To explore privacy-first, community-powered parallel computing without relying on expensive centralized cloud GPU bills — and to prove that every distributed frame result can be independently verified against tampering, reordering, and replay attacks.

### Who can use this project?
- **Developers & Architects** studying distributed task scheduling, health gating, Ed25519 message signing, and Merkle inclusion proofs.
- **Students & Beginners** learning modular Node.js, Express, Server-Sent Events (SSE), and security-first web design.
- **Researchers & Contributors** looking to plug real WebGPU, ONNX Runtime, LiteRT, or Core ML execution adapters into the Hardware Abstraction Layer (HAL).

---

## Installation Questions

### How do I install this project?
```bash
git clone https://github.com/Vedrathod21/PhantomFrame-Collective.git
cd PhantomFrame-Collective
npm install
npm run dev
```
Then open `http://localhost:3000` in your browser.

### What are the requirements?
- **Node.js 22** (or a modern Node.js version with ES Module support, built-in `node:crypto` Ed25519, and `node:test`).
- **npm** (ships with Node.js).
- Any modern desktop or mobile browser (Chrome, Edge, Safari, Firefox) for the Live Director View.
- No external API keys, database server, or GPU drivers are required to run the prototype.

---

## Technical Questions

### Which technologies are used?
- **Backend:** Node.js 22 (ESM), Express 5, Server-Sent Events (SSE).
- **Security & Proofs:** `node:crypto` (Ed25519 asymmetric signatures, SHA-256, HMAC-SHA256 fallback, `timingSafeEqual`, CSPRNG), `ReplayGuard`, sliding-window rate limiter, input validation, and structured `AuditLog`.
- **Frontend:** Pure HTML5, CSS3 (Cloud Dynasty permanent design tokens), ES Modules, HTML5 Canvas 2D, and inline SVG.
- **Testing:** Built-in `node:test` and `node:assert/strict`.

### Can I modify the source code?
Yes. The codebase is modular and intentionally avoids heavy build toolchains so you can edit files under `src/`, `public/`, or `server.js`, run `npm test` and `npm run lint`, and immediately see your changes.

### Does it support APIs?
Yes. Express exposes a complete REST + SSE API including:
- `GET /api/health` and `GET /api/system/status`
- `GET /api/stream` (real-time SSE events)
- `GET /api/director` and `GET /api/jobs`
- `POST /api/demo/run` and `POST /api/jobs/:id/cancel`
- `GET / POST / PATCH / DELETE /api/nodes`
- `GET /api/proof`, `GET /api/proof/:frameIndex`, and `POST /api/proof/verify`
- `GET /api/models`, `POST /api/models/compatibility`, `GET /api/p2p/status`, and `GET /api/audit`

---

## Contribution Questions

### How can I contribute?
Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for the step-by-step fork, branch, test, and pull request workflow. High-value areas include WebGPU compute kernels, persistent database storage, native mobile delegate integrations (LiteRT / Core ML), and WebRTC signaling.

### How can I report bugs?
Open a GitHub Issue using [`.github/ISSUE_TEMPLATE/bug_report.md`](.github/ISSUE_TEMPLATE/bug_report.md) with clear reproduction steps, environment info, and relevant logs or screenshots.

### Support
For questions, ideas, or collaborations, check [`AUTHOR/ABOUT.md`](AUTHOR/ABOUT.md) or open a discussion/issue on GitHub at [Vedrathod21/PhantomFrame-Collective](https://github.com/Vedrathod21/PhantomFrame-Collective).
