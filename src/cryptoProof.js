/**
 * PhantomFrame Collective — Cryptographic Trust & Proof Layer (v2.0.0)
 * Cloud Dynasty · Open Source · Zero Hardcoded Secrets · Ed25519 + Merkle
 *
 * Provides:
 * - Per-frame SHA-256 content hashing
 * - Binary Merkle tree root + inclusion path computation & verification
 * - Real Ed25519 asymmetric identity keypairs & signatures (via node:crypto)
 * - Signed coordinator task assignments & signed node frame results
 * - Replay protection (bounded nonce store + timestamp skew check)
 * - Legacy HMAC-SHA256 verification using env secret or ephemeral CSPRNG key
 *
 * Trust boundary note:
 * Ed25519 proves key possession for a registered node identity in memory.
 * It does NOT prove physical NPU/GPU silicon authenticity without hardware TEE
 * attestation (e.g., Android Key Attestation / Apple App Attest).
 */

import crypto from "node:crypto";

// Never use a hardcoded string secret literal; generate an ephemeral CSPRNG key if env var is unset.
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32);

export function getHmacSecret() {
  const envVal = process.env.PHANTOMFRAME_SECRET;
  if (typeof envVal === "string" && envVal.length > 0) {
    return Buffer.from(envVal, "utf-8");
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export const DEFAULT_MAX_SKEW_SECONDS = Math.max(
  30,
  Math.min(3600, Number(process.env.PROOF_MAX_SKEW_SECONDS) || 300)
);

export function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function sha256OfStr(s) {
  return sha256Hex(Buffer.from(s, "utf-8"));
}

export function generateIdentityKeypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
  return {
    publicKey,
    privateKey,
    publicKeyPem,
    keyFingerprint: `ed25519:${sha256OfStr(publicKeyPem).slice(0, 16)}`,
  };
}

export function signEd25519(message, privateKey) {
  const buf = Buffer.isBuffer(message) ? message : Buffer.from(String(message), "utf-8");
  return crypto.sign(null, buf, privateKey).toString("base64");
}

export function verifyEd25519(message, signatureBase64, publicKeyOrPem) {
  try {
    const buf = Buffer.isBuffer(message) ? message : Buffer.from(String(message), "utf-8");
    const sigBuf = Buffer.from(String(signatureBase64 || ""), "base64");
    const pubKey =
      typeof publicKeyOrPem === "string"
        ? crypto.createPublicKey(publicKeyOrPem)
        : publicKeyOrPem;
    return crypto.verify(null, buf, pubKey, sigBuf);
  } catch {
    return false;
  }
}

export function hmacSha256Hex(message, secret = getHmacSecret()) {
  const buf = Buffer.isBuffer(message) ? message : Buffer.from(String(message), "utf-8");
  return crypto.createHmac("sha256", secret).update(buf).digest("hex");
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Bounded replay protection guard combining nonce deduplication and timestamp skew check.
 */
export class ReplayGuard {
  constructor({ maxSkewSeconds = DEFAULT_MAX_SKEW_SECONDS, maxEntries = 5000 } = {}) {
    this.maxSkewSeconds = maxSkewSeconds;
    this.maxEntries = maxEntries;
    this.seenNonces = new Map(); // nonce -> expiresAtSec
  }

  _prune(nowSec) {
    for (const [nonce, expiresAt] of this.seenNonces.entries()) {
      if (expiresAt <= nowSec) {
        this.seenNonces.delete(nonce);
      }
    }
    while (this.seenNonces.size > this.maxEntries) {
      const oldest = this.seenNonces.keys().next().value;
      this.seenNonces.delete(oldest);
    }
  }

  checkAndConsume(nonce, timestampSec, nowSec = Date.now() / 1000) {
    if (!nonce || typeof nonce !== "string" || nonce.length < 8) {
      return { ok: false, reason: "Invalid or missing nonce" };
    }
    if (!Number.isFinite(timestampSec)) {
      return { ok: false, reason: "Invalid timestamp" };
    }
    const skew = Math.abs(nowSec - timestampSec);
    if (skew > this.maxSkewSeconds) {
      return { ok: false, reason: `Timestamp skew ${Math.round(skew)}s exceeds ${this.maxSkewSeconds}s limit` };
    }
    this._prune(nowSec);
    if (this.seenNonces.has(nonce)) {
      return { ok: false, reason: "Replay detected: nonce already used" };
    }
    this.seenNonces.set(nonce, nowSec + this.maxSkewSeconds * 2);
    return { ok: true, reason: "OK" };
  }

  size() {
    return this.seenNonces.size;
  }
}

/**
 * Coordinator signs every frame task assignment so nodes can verify authenticity.
 */
export function signTaskAssignment(
  { sequenceId, frameIndex, promptHash, nodeId, attempt, seed, deadlineTs, modelId = "pf-frame-sim" },
  coordinatorPrivateKey
) {
  const nonce = crypto.randomBytes(16).toString("hex");
  const issuedAt = Date.now() / 1000;
  const canonical = [
    "PF-ASSIGN-V2",
    sequenceId,
    frameIndex,
    promptHash,
    nodeId,
    attempt,
    seed,
    modelId,
    deadlineTs ?? 0,
    issuedAt,
    nonce,
  ].join("|");
  const signature = signEd25519(canonical, coordinatorPrivateKey);
  return {
    sequence_id: sequenceId,
    frame_index: frameIndex,
    prompt_hash: promptHash,
    node_id: nodeId,
    attempt,
    seed,
    model_id: modelId,
    deadline_ts: deadlineTs ?? 0,
    issued_at: issuedAt,
    nonce,
    assignment_signature: signature,
  };
}

export function verifyTaskAssignment(assignment, coordinatorPublicKey) {
  if (!assignment || !assignment.assignment_signature) return false;
  const canonical = [
    "PF-ASSIGN-V2",
    assignment.sequence_id,
    assignment.frame_index,
    assignment.prompt_hash,
    assignment.node_id,
    assignment.attempt,
    assignment.seed,
    assignment.model_id,
    assignment.deadline_ts ?? 0,
    assignment.issued_at,
    assignment.nonce,
  ].join("|");
  return verifyEd25519(canonical, assignment.assignment_signature, coordinatorPublicKey);
}

/**
 * Compute a simple binary Merkle root from ordered leaf hashes.
 */
export function merkleRoot(hashes) {
  if (!hashes || hashes.length === 0) {
    return sha256OfStr("");
  }
  let level = [...hashes];
  while (level.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      nextLevel.push(sha256OfStr(left + right));
    }
    level = nextLevel;
  }
  return level[0];
}

/**
 * Compute binary Merkle inclusion proof for a leaf at targetIndex.
 */
export function computeMerklePath(hashes, targetIndex) {
  if (!hashes || hashes.length === 0 || targetIndex < 0 || targetIndex >= hashes.length) {
    return [];
  }
  const path = [];
  let level = [...hashes];
  let idx = targetIndex;

  while (level.length > 1) {
    const isRight = idx % 2 === 1;
    const siblingIdx = isRight ? idx - 1 : idx + 1;
    const siblingHash = siblingIdx < level.length ? level[siblingIdx] : level[idx];
    path.push({
      position: isRight ? "left" : "right",
      hash: siblingHash,
    });

    const nextLevel = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      nextLevel.push(sha256OfStr(left + right));
    }
    level = nextLevel;
    idx = Math.floor(idx / 2);
  }
  return path;
}

export function verifyMerklePath(leafHash, path, expectedRoot) {
  let current = leafHash;
  for (const step of path || []) {
    if (step.position === "left") {
      current = sha256OfStr(step.hash + current);
    } else {
      current = sha256OfStr(current + step.hash);
    }
  }
  return current === expectedRoot;
}

export function createFrameProof({
  frameIndex,
  payload,
  nodeId,
  deviceFingerprint,
  capabilityClaim,
  privateKey = null,
  publicKeyPem = null,
  assignmentHash = null,
  seed = null,
  secret = null,
}) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const contentHash = sha256Hex(buf);
  const nonce = crypto.randomBytes(16).toString("hex");
  const timestamp = Date.now() / 1000;

  if (privateKey && publicKeyPem) {
    const material = [
      "PF-PROOF-V2",
      frameIndex,
      contentHash,
      nodeId,
      deviceFingerprint,
      capabilityClaim,
      assignmentHash || "",
      seed ?? "",
      timestamp,
      nonce,
    ].join("|");
    const proofSignature = signEd25519(material, privateKey);
    return {
      schema_version: "2.0.0",
      algorithm: "Ed25519",
      frame_index: frameIndex,
      content_hash: contentHash,
      node_id: nodeId,
      device_fingerprint: deviceFingerprint,
      capability_claim: capabilityClaim,
      assignment_hash: assignmentHash || null,
      seed: seed ?? null,
      timestamp,
      nonce,
      public_key_pem: publicKeyPem,
      proof_signature: proofSignature,
      hardware_attested: false,
    };
  }

  // Legacy HMAC-SHA256 fallback (uses ephemeral secret if none supplied)
  const effectiveSecret = secret || getHmacSecret();
  const material = `${frameIndex}|${contentHash}|${nodeId}|${deviceFingerprint}|${capabilityClaim}|${timestamp}|${nonce}`;
  const proofSignature = hmacSha256Hex(material, effectiveSecret);
  return {
    schema_version: "1.0.0",
    algorithm: "HMAC-SHA256",
    frame_index: frameIndex,
    content_hash: contentHash,
    node_id: nodeId,
    device_fingerprint: deviceFingerprint,
    capability_claim: capabilityClaim,
    timestamp,
    nonce,
    proof_signature: proofSignature,
    hardware_attested: false,
  };
}

export function verifyFrameProof(proof, payload, secret = null, options = {}) {
  const { replayGuard = null, expectedPublicKeyPem = null, checkSkew = false } = options;
  if (!proof || !payload) return false;
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const expectedHash = sha256Hex(buf);
  if (!timingSafeHexEqual(expectedHash, proof.content_hash)) {
    return false;
  }

  if (replayGuard) {
    const replay = replayGuard.checkAndConsume(proof.nonce, proof.timestamp);
    if (!replay.ok) return false;
  } else if (checkSkew) {
    const skew = Math.abs(Date.now() / 1000 - proof.timestamp);
    if (!Number.isFinite(skew) || skew > DEFAULT_MAX_SKEW_SECONDS) return false;
  }

  if (proof.algorithm === "Ed25519" || proof.schema_version === "2.0.0") {
    const pubPem = expectedPublicKeyPem || proof.public_key_pem;
    if (!pubPem) return false;
    if (expectedPublicKeyPem && proof.public_key_pem && expectedPublicKeyPem !== proof.public_key_pem) {
      return false;
    }
    const material = [
      "PF-PROOF-V2",
      proof.frame_index,
      proof.content_hash,
      proof.node_id,
      proof.device_fingerprint,
      proof.capability_claim,
      proof.assignment_hash || "",
      proof.seed ?? "",
      proof.timestamp,
      proof.nonce,
    ].join("|");
    return verifyEd25519(material, proof.proof_signature, pubPem);
  }

  // Legacy HMAC-SHA256 verification
  const effectiveSecret = secret || getHmacSecret();
  const material =
    `${proof.frame_index}|${proof.content_hash}|${proof.node_id}|` +
    `${proof.device_fingerprint}|${proof.capability_claim}|${proof.timestamp}|${proof.nonce}`;
  const expectedSig = hmacSha256Hex(material, effectiveSecret);
  return timingSafeHexEqual(expectedSig, proof.proof_signature);
}

export function buildSequenceProof(
  sequenceId,
  orderedPayloads,
  frameProofs,
  meta = {}
) {
  const sortedProofs = [...frameProofs].sort((a, b) => a.frame_index - b.frame_index);
  const leafHashes = sortedProofs.map((p) => p.content_hash);
  const root = merkleRoot(leafHashes);
  const assembled = Buffer.concat(
    orderedPayloads.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))
  );
  const assembledHash = sha256Hex(assembled);
  const hasEd25519 = sortedProofs.some((p) => p.algorithm === "Ed25519");

  return {
    sequence_id: sequenceId,
    total_frames: orderedPayloads.length,
    merkle_root: root,
    frame_proofs: sortedProofs,
    assembled_hash: assembledHash,
    created_at: Date.now() / 1000,
    version: hasEd25519 ? "2.0.0" : "1.0.0",
    coordinator_key_fingerprint: meta.coordinatorKeyFingerprint || null,
    prompt_hash: meta.promptHash || null,
    model_id: meta.modelId || "pf-frame-sim",
    hardware_attested: false,
  };
}

export function verifySequenceProof(seq, orderedPayloads, secret = null, options = {}) {
  const { nodeKeyMap = null } = options;
  if (!seq || !Array.isArray(orderedPayloads)) {
    return { ok: false, message: "Missing sequence proof or payloads" };
  }
  if (orderedPayloads.length !== seq.total_frames) {
    return { ok: false, message: "Frame count mismatch" };
  }
  if (seq.frame_proofs.length !== seq.total_frames) {
    return { ok: false, message: "Proof count mismatch" };
  }

  const seenNonces = new Set();
  for (let i = 0; i < orderedPayloads.length; i++) {
    const payload = orderedPayloads[i];
    const proof = seq.frame_proofs[i];
    if (proof.frame_index !== i) {
      return { ok: false, message: `Frame index disorder at ${i}` };
    }
    if (seenNonces.has(proof.nonce)) {
      return { ok: false, message: `Duplicate nonce detected at frame ${i}` };
    }
    seenNonces.add(proof.nonce);

    const expectedPublicKeyPem = nodeKeyMap ? nodeKeyMap.get(proof.node_id) || null : null;
    if (!verifyFrameProof(proof, payload, secret, { expectedPublicKeyPem })) {
      return { ok: false, message: `Frame ${i} proof invalid` };
    }
  }

  const leafHashes = seq.frame_proofs.map((p) => p.content_hash);
  if (merkleRoot(leafHashes) !== seq.merkle_root) {
    return { ok: false, message: "Merkle root mismatch" };
  }

  const assembled = Buffer.concat(
    orderedPayloads.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))
  );
  if (!timingSafeHexEqual(sha256Hex(assembled), seq.assembled_hash)) {
    return { ok: false, message: "Assembled hash mismatch" };
  }

  return { ok: true, message: "OK" };
}
