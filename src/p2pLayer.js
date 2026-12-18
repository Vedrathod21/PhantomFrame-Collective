/**
 * PhantomFrame Collective — Peer-to-Peer Transport & Chunking Layer
 *
 * Truthfulness contract:
 * Active transport in this single-server runtime is HTTP + SSE relay.
 * WebRTC direct data channels require a separate signaling peer / STUN-TURN
 * deployment; this module provides the real chunking & SHA-256 transfer
 * integrity engine plus the clean transport configuration blueprint.
 */

import { sha256Hex } from "./cryptoProof.js";

export function createChunkedTransfer(buffer, chunkSize = 64) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const safeSize = Math.max(16, Math.min(1024 * 1024, Number(chunkSize) || 64));
  const totalChunks = Math.ceil(buf.length / safeSize) || 1;
  const chunks = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * safeSize;
    const data = buf.subarray(start, Math.min(buf.length, start + safeSize));
    chunks.push({
      index: i,
      total: totalChunks,
      byte_length: data.length,
      sha256: sha256Hex(data),
      data: data.toString("base64"),
    });
  }

  return {
    total_bytes: buf.length,
    total_chunks: totalChunks,
    chunk_size: safeSize,
    payload_sha256: sha256Hex(buf),
    chunks,
  };
}

export function reassembleChunks(chunks, expectedPayloadSha256) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return { ok: false, message: "No chunks received", buffer: null };
  }
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  const expectedTotal = sorted[0].total;
  if (sorted.length !== expectedTotal) {
    return { ok: false, message: `Chunk count mismatch (${sorted.length}/${expectedTotal})`, buffer: null };
  }

  const parts = [];
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i];
    if (c.index !== i) {
      return { ok: false, message: `Chunk index disorder at ${i}`, buffer: null };
    }
    const buf = Buffer.from(c.data, "base64");
    if (sha256Hex(buf) !== c.sha256) {
      return { ok: false, message: `Chunk ${i} checksum failed`, buffer: null };
    }
    parts.push(buf);
  }

  const assembled = Buffer.concat(parts);
  if (expectedPayloadSha256 && sha256Hex(assembled) !== expectedPayloadSha256) {
    return { ok: false, message: "Assembled transfer SHA-256 mismatch", buffer: null };
  }
  return { ok: true, message: "OK", buffer: assembled };
}

export function getTransportStatus({ experimentalWebRtc = false } = {}) {
  return {
    active_transport: "http-sse-relay",
    direct_p2p_active: false,
    webrtc_signaling_enabled: Boolean(experimentalWebRtc),
    fallback_mode: "automatic-relay",
    encryption: "transport-tls (HTTPS at edge) + Ed25519 message signatures",
    nat_traversal_blueprint: {
      stun_configured: false,
      turn_configured: false,
      note: "Configure external STUN/TURN servers and WSS signaling before enabling direct WebRTC peer data channels.",
    },
    chunking_engine: {
      implemented: true,
      integrity: "per-chunk SHA-256 + full payload SHA-256",
    },
  };
}
