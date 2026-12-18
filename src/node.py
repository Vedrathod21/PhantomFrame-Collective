"""
PhantomFrame Collective — Simulated Phone Node
Represents a user's device that donates idle NPU/GPU for frame work.
"""

from __future__ import annotations

import time
import uuid
import random
from dataclasses import dataclass, field
from typing import Optional, Tuple

from crypto_proof import create_frame_proof, FrameProof


@dataclass
class PhoneNode:
    node_id: str
    device_name: str
    fingerprint: str
    capability: str          # "npu:hexagon|gpu:adreno-640"
    region: str
    max_concurrent: int = 2
    reliability: float = 0.92  # probability of successful generation
    active: bool = True
    frames_completed: int = 0
    last_seen: float = field(default_factory=time.time)

    @classmethod
    def create(
        cls,
        device_name: str,
        capability: str,
        region: str = "unknown",
        reliability: float = 0.92,
    ) -> "PhoneNode":
        nid = f"node-{uuid.uuid4().hex[:10]}"
        fp = f"fp-{uuid.uuid4().hex[:16]}"
        return cls(
            node_id=nid,
            device_name=device_name,
            fingerprint=fp,
            capability=capability,
            region=region,
            reliability=reliability,
        )

    def generate_frame(
        self,
        frame_index: int,
        prompt: str,
        width: int = 128,
        height: int = 72,
        seed: Optional[int] = None,
    ) -> Tuple[Optional[bytes], Optional[FrameProof], float]:
        """
        Simulate NPU/GPU frame generation.
        Returns (payload_bytes, proof, latency_seconds) or (None, None, latency) on failure.
        """
        start = time.time()
        # Simulate variable compute time
        latency = random.uniform(0.08, 0.45)
        time.sleep(min(latency, 0.05))  # keep tests fast; real latency recorded

        if not self.active or random.random() > self.reliability:
            return None, None, time.time() - start

        # Deterministic pseudo-frame payload (in production this would be real pixels / latent)
        rng = random.Random(seed if seed is not None else frame_index * 7919 + hash(self.node_id) % 10_000)
        # Create a compact binary "frame" descriptor that can be hashed
        header = f"PF1|{frame_index}|{width}x{height}|{prompt[:64]}|{self.node_id}".encode("utf-8")
        noise = bytes(rng.getrandbits(8) for _ in range(64))
        payload = header + b"|" + noise

        proof = create_frame_proof(
            frame_index=frame_index,
            payload=payload,
            node_id=self.node_id,
            device_fingerprint=self.fingerprint,
            capability_claim=self.capability,
        )
        self.frames_completed += 1
        self.last_seen = time.time()
        return payload, proof, time.time() - start

    def to_status(self) -> dict:
        return {
            "node_id": self.node_id,
            "device_name": self.device_name,
            "region": self.region,
            "capability": self.capability,
            "active": self.active,
            "frames_completed": self.frames_completed,
            "reliability": self.reliability,
            "last_seen": self.last_seen,
        }
