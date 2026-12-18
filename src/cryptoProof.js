/**
 * PhantomFrame Collective — Cryptographic Proof Layer
 * Cloud Dynasty · Open Source · Zero-Cloud · Privacy-First
 *
 * Provides:
 * - Per-frame content hashing (SHA-256)
 * - Merkle tree for sequence integrity
 * - Simple node attestation (device identity + capability claim)
 * - Proof packages that can be verified offline
 */

import crypto from "node:crypto";

export const DEFAULT_SECRET = Buffer.from(
  process.env.PHANTOMFRAME_SECRET || "phantomframe-demo-secret",
  "utf-8"
);

export function sha256Hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function sha256OfStr(s) {
  return sha256Hex(Buffer.from(s, "utf-8"));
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
 * Returns array of { position: "left" | "right", hash: string } from leaf to root.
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
  secret = DEFAULT_SECRET,
}) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const contentHash = sha256Hex(buf);
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const timestamp = Date.now() / 1000;
  const material = `${frameIndex}|${contentHash}|${nodeId}|${deviceFingerprint}|${capabilityClaim}|${timestamp}|${nonce}`;
  // Lightweight attestation (in production replace with real device key / TEE)
  const proofSignature = crypto
    .createHash("sha256")
    .update(secret)
    .update(Buffer.from(material, "utf-8"))
    .digest("hex");

  return {
    frame_index: frameIndex,
    content_hash: contentHash,
    node_id: nodeId,
    device_fingerprint: deviceFingerprint,
    capability_claim: capabilityClaim,
    timestamp,
    nonce,
    proof_signature: proofSignature,
  };
}

export function verifyFrameProof(proof, payload, secret = DEFAULT_SECRET) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const expectedHash = sha256Hex(buf);
  if (expectedHash !== proof.content_hash) {
    return false;
  }
  const material =
    `${proof.frame_index}|${proof.content_hash}|${proof.node_id}|` +
    `${proof.device_fingerprint}|${proof.capability_claim}|${proof.timestamp}|${proof.nonce}`;
  const expectedSig = crypto
    .createHash("sha256")
    .update(secret)
    .update(Buffer.from(material, "utf-8"))
    .digest("hex");
  return expectedSig === proof.proof_signature;
}

export function buildSequenceProof(sequenceId, orderedPayloads, frameProofs) {
  const sortedProofs = [...frameProofs].sort((a, b) => a.frame_index - b.frame_index);
  const leafHashes = sortedProofs.map((p) => p.content_hash);
  const root = merkleRoot(leafHashes);
  const assembled = Buffer.concat(
    orderedPayloads.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))
  );
  const assembledHash = sha256Hex(assembled);
  return {
    sequence_id: sequenceId,
    total_frames: orderedPayloads.length,
    merkle_root: root,
    frame_proofs: sortedProofs,
    assembled_hash: assembledHash,
    created_at: Date.now() / 1000,
    version: "1.0.0",
  };
}

export function verifySequenceProof(seq, orderedPayloads, secret = DEFAULT_SECRET) {
  if (orderedPayloads.length !== seq.total_frames) {
    return { ok: false, message: "Frame count mismatch" };
  }
  if (seq.frame_proofs.length !== seq.total_frames) {
    return { ok: false, message: "Proof count mismatch" };
  }

  for (let i = 0; i < orderedPayloads.length; i++) {
    const payload = orderedPayloads[i];
    const proof = seq.frame_proofs[i];
    if (proof.frame_index !== i) {
      return { ok: false, message: `Frame index disorder at ${i}` };
    }
    if (!verifyFrameProof(proof, payload, secret)) {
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
  if (sha256Hex(assembled) !== seq.assembled_hash) {
    return { ok: false, message: "Assembled hash mismatch" };
  }

  return { ok: true, message: "OK" };
}
