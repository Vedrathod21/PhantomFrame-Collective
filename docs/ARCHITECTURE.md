# PhantomFrame Collective — Architecture & Evolution Audit (v2.0)

## 1. Honest Capability Matrix

| Subsystem | Status | Notes |
|---|---|---|
| Ed25519 Signed Assignments & Frame Proofs | **Implemented** | Uses Node.js `node:crypto` Ed25519 keypairs for coordinator and every registered node. Private keys never leave memory or appear in API responses. |
| SHA-256 & Binary Merkle Proofs | **Implemented** | Per-frame content hash, binary Merkle root, inclusion path verification, duplicate-nonce check, and live tamper testing. |
| Replay Protection | **Implemented** | `ReplayGuard` enforces nonce uniqueness and timestamp skew limits (`PROOF_MAX_SKEW_SECONDS`). |
| Intelligent Scored Scheduler | **Implemented** | Health gating (battery, temperature, RAM), capability bonus, weighted strategies (`balanced`, `latency`, `reliability`, `region`), duplicate-task guard, retries, cancellation, and execution history. |
| Security Hardening & Audit Trail | **Implemented** | Zero hardcoded secret literals (ephemeral CSPRNG fallback if `PHANTOMFRAME_SECRET` is unset), `timingSafeEqual` HMAC check, security headers, sliding-window rate limiter, input validation, and bounded structured `AuditLog`. |
| P2P Chunk Integrity Engine | **Implemented** | Deterministic chunking with per-chunk and full-payload SHA-256 verification (`src/p2pLayer.js`). |
| Phone NPU / GPU Execution | **Simulated** | Deterministic binary frame descriptors emulate edge compute; no real neural inference runs on phone silicon yet. |
| Hardware TEE Attestation | **Planned** | Keystore / Secure Enclave / App Attest proof requires native Android/iOS client apps. |
| ONNX / LiteRT / Core ML / WebGPU | **Interface Ready** | Modular Compute HAL (`src/computeEngine.js`) and versioned Model Registry (`src/modelRegistry.js`) defined without bundling heavyweight native binaries. |
| Direct WebRTC Peer Mesh | **Interface Ready** | Active transport is HTTP + SSE relay; STUN/TURN + WSS signaling are required for direct P2P data channels. |

## 2. Prioritized Roadmap (P0–P5)

- **P0 (Completed)**: Removed hardcoded secret literal; added Ed25519 signatures, signed assignments, replay protection, timing-safe HMAC verification, security headers, rate limiting, and safe error handling.
- **P1 (Completed)**: Upgraded `Coordinator` into a health-gated, capability-aware scored scheduler with cancellation, duplicate-task guard, dynamic reliability EMA, and job history.
- **P2 (Completed)**: Added `computeEngine.js` (HAL), `modelRegistry.js`, `p2pLayer.js`, `auditLog.js`, node telemetry profiles, and truthful Director Command Center UI.
- **P3 (Next)**: Real browser WebGPU shader execution for tiled frame workloads + persistent SQLite/Cloud SQL backing store for multi-session history.
- **P4 (Next)**: Native Android/iOS companion node app using LiteRT / Core ML + Keystore/App Attest hardware attestation.
- **P5 (Future)**: Production WSS signaling server + STUN/TURN relays for direct WebRTC peer-to-peer chunk transfers and distributed model weight caching.

## 3. Core Modules

- `src/cryptoProof.js` — Ed25519 keys, signed assignments, v2 frame proofs, legacy v1 HMAC fallback, `ReplayGuard`, Merkle root/paths.
- `src/node.js` — `PhoneNode` with Ed25519 identity, telemetry profile, dynamic reliability EMA, and contribution history.
- `src/coordinator.js` — Intelligent scheduler, health gating, cancellation, history buffer, SSE event emitter hook.
- `src/computeEngine.js` — Compute HAL and capability tag parser.
- `src/modelRegistry.js` — Versioned model specs and live node compatibility evaluator.
- `src/p2pLayer.js` — Chunked SHA-256 transfer integrity engine and transport blueprint.
- `src/security.js` — Security headers, rate limiter, input validation helpers.
- `src/auditLog.js` — Bounded operational & security event log.
- `server.js` — Express 5 server (port 3000) with backwards-compatible v1 routes + v2 observability routes.
