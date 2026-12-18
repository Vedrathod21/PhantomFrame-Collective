"""
PhantomFrame Collective — Test Suite
Verifies cryptographic proofs, node behaviour, coordinator end-to-end.
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from crypto_proof import (
    create_frame_proof,
    verify_frame_proof,
    merkle_root,
    build_sequence_proof,
    verify_sequence_proof,
    sha256_hex,
)
from node import PhoneNode
from coordinator import Coordinator


def test_sha_and_merkle():
    h1 = sha256_hex(b"frame-0")
    h2 = sha256_hex(b"frame-1")
    root = merkle_root([h1, h2])
    assert len(root) == 64
    assert root == merkle_root([h1, h2])  # deterministic
    assert merkle_root([]) == sha256_hex(b"")


def test_frame_proof_roundtrip():
    payload = b"PF1|0|128x72|test-prompt|node-abc"
    proof = create_frame_proof(
        frame_index=0,
        payload=payload,
        node_id="node-abc",
        device_fingerprint="fp-xyz",
        capability_claim="npu:test",
    )
    assert verify_frame_proof(proof, payload) is True
    # Tamper
    assert verify_frame_proof(proof, payload + b"x") is False


def test_sequence_proof():
    payloads = [f"frame-{i}".encode() for i in range(4)]
    proofs = [
        create_frame_proof(i, payloads[i], f"n{i}", f"fp{i}", "npu:x")
        for i in range(4)
    ]
    seq = build_sequence_proof("seq-test", payloads, proofs)
    ok, msg = verify_sequence_proof(seq, payloads)
    assert ok, msg
    # Wrong order
    bad = list(reversed(payloads))
    ok2, _ = verify_sequence_proof(seq, bad)
    assert not ok2


def test_phone_node_generate():
    node = PhoneNode.create("TestPhone", "npu:mock", "test-region", reliability=1.0)
    payload, proof, latency = node.generate_frame(0, "a quiet lake at dawn")
    assert payload is not None
    assert proof is not None
    assert proof.frame_index == 0
    assert verify_frame_proof(proof, payload)
    assert node.frames_completed == 1


def test_coordinator_end_to_end():
    coord = Coordinator(max_workers=4)
    for i in range(5):
        n = PhoneNode.create(f"Phone-{i}", "npu:mock", f"r{i}", reliability=0.98)
        coord.register_node(n)

    job = coord.create_job("cinematic test sequence", total_frames=8)
    result = coord.run_job(job.sequence_id, retries=3)
    assert result.status == "verified"
    assert result.sequence_proof is not None
    assert result.sequence_proof.total_frames == 8

    director = coord.director_view(job.sequence_id)
    assert director["status"] == "verified"
    assert director["progress"] == 1.0
    assert len(director["frames"]) == 8
    assert all(f["status"] == "completed" for f in director["frames"])


def test_director_view_unknown():
    coord = Coordinator()
    view = coord.director_view("does-not-exist")
    assert "error" in view
