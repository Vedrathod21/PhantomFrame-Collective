"""
PhantomFrame Collective — Coordinator
Assigns frames to volunteer phone nodes, collects proofs, reassembles sequence.
All compute happens on nodes; coordinator only schedules and verifies.
"""

from __future__ import annotations

import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Tuple

from node import PhoneNode
from crypto_proof import (
    FrameProof,
    SequenceProof,
    build_sequence_proof,
    verify_sequence_proof,
    merkle_root,
)


@dataclass
class FrameAssignment:
    frame_index: int
    node_id: Optional[str] = None
    status: str = "pending"  # pending | assigned | completed | failed
    payload: Optional[bytes] = None
    proof: Optional[FrameProof] = None
    latency: float = 0.0
    attempts: int = 0


@dataclass
class SequenceJob:
    sequence_id: str
    prompt: str
    total_frames: int
    width: int
    height: int
    assignments: List[FrameAssignment] = field(default_factory=list)
    status: str = "created"  # created | running | assembling | verified | failed
    sequence_proof: Optional[SequenceProof] = None
    started_at: float = 0.0
    finished_at: float = 0.0
    live_log: List[dict] = field(default_factory=list)

    def progress(self) -> float:
        done = sum(1 for a in self.assignments if a.status == "completed")
        return done / max(1, self.total_frames)


class Coordinator:
    def __init__(self, max_workers: int = 8):
        self.nodes: Dict[str, PhoneNode] = {}
        self.jobs: Dict[str, SequenceJob] = {}
        self.max_workers = max_workers

    def register_node(self, node: PhoneNode) -> None:
        self.nodes[node.node_id] = node

    def list_active_nodes(self) -> List[PhoneNode]:
        return [n for n in self.nodes.values() if n.active]

    def create_job(
        self,
        prompt: str,
        total_frames: int = 24,
        width: int = 128,
        height: int = 72,
    ) -> SequenceJob:
        sid = f"seq-{uuid.uuid4().hex[:12]}"
        job = SequenceJob(
            sequence_id=sid,
            prompt=prompt,
            total_frames=total_frames,
            width=width,
            height=height,
            assignments=[FrameAssignment(frame_index=i) for i in range(total_frames)],
        )
        self.jobs[sid] = job
        return job

    def _log(self, job: SequenceJob, event: str, **kwargs) -> None:
        entry = {"ts": time.time(), "event": event, **kwargs}
        job.live_log.append(entry)

    def run_job(self, sequence_id: str, retries: int = 2) -> SequenceJob:
        job = self.jobs[sequence_id]
        job.status = "running"
        job.started_at = time.time()
        self._log(job, "job_started", frames=job.total_frames)

        active = self.list_active_nodes()
        if not active:
            job.status = "failed"
            self._log(job, "no_nodes")
            return job

        # Round-robin + load-aware assignment
        node_list = list(active)
        node_idx = 0

        def work(assignment: FrameAssignment) -> FrameAssignment:
            nonlocal node_idx
            for attempt in range(retries + 1):
                if not node_list:
                    assignment.status = "failed"
                    return assignment
                node = node_list[node_idx % len(node_list)]
                node_idx += 1
                assignment.node_id = node.node_id
                assignment.attempts += 1
                assignment.status = "assigned"
                self._log(
                    job,
                    "frame_assigned",
                    frame=assignment.frame_index,
                    node=node.node_id,
                    device=node.device_name,
                    region=node.region,
                )
                payload, proof, latency = node.generate_frame(
                    frame_index=assignment.frame_index,
                    prompt=job.prompt,
                    width=job.width,
                    height=job.height,
                )
                if payload is not None and proof is not None:
                    assignment.payload = payload
                    assignment.proof = proof
                    assignment.latency = latency
                    assignment.status = "completed"
                    self._log(
                        job,
                        "frame_completed",
                        frame=assignment.frame_index,
                        node=node.node_id,
                        latency=round(latency, 4),
                        content_hash=proof.content_hash[:16],
                    )
                    return assignment
                self._log(job, "frame_failed", frame=assignment.frame_index, node=node.node_id)
            assignment.status = "failed"
            return assignment

        with ThreadPoolExecutor(max_workers=self.max_workers) as pool:
            futures = {pool.submit(work, a): a for a in job.assignments}
            for fut in as_completed(futures):
                fut.result()  # updates assignment in place

        # Assemble
        job.status = "assembling"
        completed = [a for a in job.assignments if a.status == "completed"]
        if len(completed) < job.total_frames:
            job.status = "failed"
            self._log(job, "incomplete", completed=len(completed), total=job.total_frames)
            job.finished_at = time.time()
            return job

        ordered_payloads = [a.payload for a in sorted(job.assignments, key=lambda x: x.frame_index)]
        ordered_proofs = [a.proof for a in sorted(job.assignments, key=lambda x: x.frame_index)]

        seq_proof = build_sequence_proof(
            sequence_id=job.sequence_id,
            ordered_payloads=ordered_payloads,
            frame_proofs=ordered_proofs,
        )
        ok, msg = verify_sequence_proof(seq_proof, ordered_payloads)
        job.sequence_proof = seq_proof
        if ok:
            job.status = "verified"
            self._log(job, "verified", merkle_root=seq_proof.merkle_root[:24])
        else:
            job.status = "failed"
            self._log(job, "verification_failed", reason=msg)

        job.finished_at = time.time()
        return job

    def director_view(self, sequence_id: str) -> dict:
        """Live director snapshot for mobile / web UI."""
        job = self.jobs.get(sequence_id)
        if not job:
            return {"error": "unknown sequence"}
        frames = []
        for a in job.assignments:
            frames.append({
                "index": a.frame_index,
                "status": a.status,
                "node_id": a.node_id,
                "device": self.nodes[a.node_id].device_name if a.node_id and a.node_id in self.nodes else None,
                "region": self.nodes[a.node_id].region if a.node_id and a.node_id in self.nodes else None,
                "latency": round(a.latency, 4) if a.latency else None,
                "hash": a.proof.content_hash[:20] if a.proof else None,
            })
        return {
            "sequence_id": job.sequence_id,
            "prompt": job.prompt,
            "status": job.status,
            "progress": round(job.progress(), 3),
            "total_frames": job.total_frames,
            "frames": frames,
            "merkle_root": job.sequence_proof.merkle_root if job.sequence_proof else None,
            "live_log_tail": job.live_log[-12:],
            "nodes_online": len(self.list_active_nodes()),
            "elapsed": round((job.finished_at or time.time()) - job.started_at, 3) if job.started_at else 0,
        }
