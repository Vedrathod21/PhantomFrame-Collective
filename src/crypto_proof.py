"""
PhantomFrame Collective — Cryptographic Proof Layer
Cloud Dynasty · Open Source · Zero-Cloud · Privacy-First

Provides:
- Per-frame content hashing (SHA-256)
- Merkle tree for sequence integrity
- Simple node attestation (device identity + capability claim)
- Proof packages that can be verified offline
"""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from dataclasses import dataclass, asdict, field
from typing import List, Dict, Optional, Tuple


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_of_str(s: str) -> str:
    return sha256_hex(s.encode("utf-8"))


@dataclass
class FrameProof:
    frame_index: int
    content_hash: str          # SHA-256 of frame payload
    node_id: str
    device_fingerprint: str
    capability_claim: str      # e.g. "npu:media-pipe|gpu:adreno"
    timestamp: float
    nonce: str
    proof_signature: str       # HMAC-like attestation over the above

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "FrameProof":
        return cls(**d)


@dataclass
class SequenceProof:
    sequence_id: str
    total_frames: int
    merkle_root: str
    frame_proofs: List[FrameProof]
    assembled_hash: str
    created_at: float
    version: str = "1.0.0"

    def to_dict(self) -> dict:
        return {
            "sequence_id": self.sequence_id,
            "total_frames": self.total_frames,
            "merkle_root": self.merkle_root,
            "frame_proofs": [fp.to_dict() for fp in self.frame_proofs],
            "assembled_hash": self.assembled_hash,
            "created_at": self.created_at,
            "version": self.version,
        }


def merkle_root(hashes: List[str]) -> str:
    """Compute a simple binary Merkle root from ordered leaf hashes."""
    if not hashes:
        return sha256_of_str("")
    level = list(hashes)
    while len(level) > 1:
        next_level = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else left
            next_level.append(sha256_of_str(left + right))
        level = next_level
    return level[0]


def create_frame_proof(
    frame_index: int,
    payload: bytes,
    node_id: str,
    device_fingerprint: str,
    capability_claim: str,
    secret: bytes = b"phantomframe-demo-secret",
) -> FrameProof:
    content_hash = sha256_hex(payload)
    nonce = uuid.uuid4().hex
    timestamp = time.time()
    material = f"{frame_index}|{content_hash}|{node_id}|{device_fingerprint}|{capability_claim}|{timestamp}|{nonce}"
    # Lightweight attestation (in production replace with real device key / TEE)
    proof_signature = hashlib.sha256(secret + material.encode("utf-8")).hexdigest()
    return FrameProof(
        frame_index=frame_index,
        content_hash=content_hash,
        node_id=node_id,
        device_fingerprint=device_fingerprint,
        capability_claim=capability_claim,
        timestamp=timestamp,
        nonce=nonce,
        proof_signature=proof_signature,
    )


def verify_frame_proof(proof: FrameProof, payload: bytes, secret: bytes = b"phantomframe-demo-secret") -> bool:
    expected_hash = sha256_hex(payload)
    if expected_hash != proof.content_hash:
        return False
    material = (
        f"{proof.frame_index}|{proof.content_hash}|{proof.node_id}|"
        f"{proof.device_fingerprint}|{proof.capability_claim}|{proof.timestamp}|{proof.nonce}"
    )
    expected_sig = hashlib.sha256(secret + material.encode("utf-8")).hexdigest()
    return expected_sig == proof.proof_signature


def build_sequence_proof(
    sequence_id: str,
    ordered_payloads: List[bytes],
    frame_proofs: List[FrameProof],
) -> SequenceProof:
    # Order proofs by frame_index
    sorted_proofs = sorted(frame_proofs, key=lambda p: p.frame_index)
    leaf_hashes = [p.content_hash for p in sorted_proofs]
    root = merkle_root(leaf_hashes)
    assembled = b"".join(ordered_payloads)
    assembled_hash = sha256_hex(assembled)
    return SequenceProof(
        sequence_id=sequence_id,
        total_frames=len(ordered_payloads),
        merkle_root=root,
        frame_proofs=sorted_proofs,
        assembled_hash=assembled_hash,
        created_at=time.time(),
    )


def verify_sequence_proof(seq: SequenceProof, ordered_payloads: List[bytes]) -> Tuple[bool, str]:
    if len(ordered_payloads) != seq.total_frames:
        return False, "Frame count mismatch"
    if len(seq.frame_proofs) != seq.total_frames:
        return False, "Proof count mismatch"

    # Verify each frame
    for i, (payload, proof) in enumerate(zip(ordered_payloads, seq.frame_proofs)):
        if proof.frame_index != i:
            return False, f"Frame index disorder at {i}"
        if not verify_frame_proof(proof, payload):
            return False, f"Frame {i} proof invalid"

    # Merkle
    leaf_hashes = [p.content_hash for p in seq.frame_proofs]
    if merkle_root(leaf_hashes) != seq.merkle_root:
        return False, "Merkle root mismatch"

    # Assembled
    assembled = b"".join(ordered_payloads)
    if sha256_hex(assembled) != seq.assembled_hash:
        return False, "Assembled hash mismatch"

    return True, "OK"
