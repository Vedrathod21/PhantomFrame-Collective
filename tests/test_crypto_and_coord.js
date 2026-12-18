/**
 * PhantomFrame Collective — Comprehensive Test Suite (v2)
 * Validates Ed25519 asymmetric proofs, signed task assignments, replay protection,
 * legacy HMAC compatibility, Merkle proofs, intelligent scheduler, health gating,
 * cancellation, model compatibility, P2P chunk integrity, and audit log.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  ReplayGuard,
  buildSequenceProof,
  computeMerklePath,
  createFrameProof,
  generateIdentityKeypair,
  merkleRoot,
  sha256Hex,
  signTaskAssignment,
  verifyFrameProof,
  verifyMerklePath,
  verifySequenceProof,
  verifyTaskAssignment,
} from "../src/cryptoProof.js";
import { PhoneNode } from "../src/node.js";
import { Coordinator } from "../src/coordinator.js";
import { ModelRegistry } from "../src/modelRegistry.js";
import { createChunkedTransfer, reassembleChunks } from "../src/p2pLayer.js";
import { AuditLog } from "../src/auditLog.js";

test("sha, merkle root, and inclusion paths", () => {
  const h1 = sha256Hex(Buffer.from("frame-0"));
  const h2 = sha256Hex(Buffer.from("frame-1"));
  const root = merkleRoot([h1, h2]);
  assert.equal(root.length, 64);
  assert.equal(root, merkleRoot([h1, h2]));
  assert.equal(merkleRoot([]), sha256Hex(Buffer.from("")));

  const leaves = ["a", "b", "c", "d", "e"].map((s) => sha256Hex(Buffer.from(s)));
  const fullRoot = merkleRoot(leaves);
  for (let i = 0; i < leaves.length; i++) {
    const proofPath = computeMerklePath(leaves, i);
    assert.equal(verifyMerklePath(leaves[i], proofPath, fullRoot), true);
    assert.equal(verifyMerklePath(sha256Hex(Buffer.from("tampered")), proofPath, fullRoot), false);
  }
});

test("Ed25519 frame proof roundtrip and key mismatch rejection", () => {
  const idA = generateIdentityKeypair();
  const idB = generateIdentityKeypair();
  const payload = Buffer.from("PF2|0|128x72|test-prompt|node-abc");
  const proof = createFrameProof({
    frameIndex: 0,
    payload,
    nodeId: "node-abc",
    deviceFingerprint: "fp-xyz",
    capabilityClaim: "npu:test",
    privateKey: idA.privateKey,
    publicKeyPem: idA.publicKeyPem,
  });
  assert.equal(proof.algorithm, "Ed25519");
  assert.equal(proof.schema_version, "2.0.0");
  assert.equal(verifyFrameProof(proof, payload, null, { expectedPublicKeyPem: idA.publicKeyPem }), true);
  assert.equal(verifyFrameProof(proof, payload, null, { expectedPublicKeyPem: idB.publicKeyPem }), false);
  assert.equal(verifyFrameProof(proof, Buffer.concat([payload, Buffer.from("x")])), false);
});

test("legacy HMAC-SHA256 proof backwards compatibility", () => {
  const payload = Buffer.from("PF1|0|128x72|legacy|node-1");
  const proof = createFrameProof({
    frameIndex: 0,
    payload,
    nodeId: "node-1",
    deviceFingerprint: "fp-1",
    capabilityClaim: "cpu",
  });
  assert.equal(proof.algorithm, "HMAC-SHA256");
  assert.equal(verifyFrameProof(proof, payload), true);
  assert.equal(verifyFrameProof(proof, Buffer.from("modified")), false);
});

test("signed task assignments and replay protection", () => {
  const coordKeys = generateIdentityKeypair();
  const rogueKeys = generateIdentityKeypair();
  const assignment = signTaskAssignment(
    {
      sequenceId: "seq-1",
      frameIndex: 0,
      promptHash: sha256Hex(Buffer.from("city")),
      nodeId: "node-1",
      attempt: 1,
      seed: 42,
      deadlineTs: Date.now() / 1000 + 60,
    },
    coordKeys.privateKey
  );
  assert.equal(verifyTaskAssignment(assignment, coordKeys.publicKey), true);
  assert.equal(verifyTaskAssignment(assignment, rogueKeys.publicKey), false);
  assert.equal(verifyTaskAssignment({ ...assignment, seed: 999 }, coordKeys.publicKey), false);

  const guard = new ReplayGuard({ maxSkewSeconds: 60 });
  const now = Date.now() / 1000;
  assert.equal(guard.checkAndConsume("nonce-unique-1", now, now).ok, true);
  assert.equal(guard.checkAndConsume("nonce-unique-1", now, now).ok, false);
  assert.equal(guard.checkAndConsume("nonce-stale-1", now - 120, now).ok, false);
});

test("sequence proof rejects wrong order and duplicate nonce", () => {
  const id = generateIdentityKeypair();
  const payloads = [0, 1, 2, 3].map((i) => Buffer.from(`frame-${i}`));
  const proofs = payloads.map((payload, i) =>
    createFrameProof({
      frameIndex: i,
      payload,
      nodeId: `n${i}`,
      deviceFingerprint: `fp${i}`,
      capabilityClaim: "npu:x",
      privateKey: id.privateKey,
      publicKeyPem: id.publicKeyPem,
    })
  );
  const seq = buildSequenceProof("seq-test", payloads, proofs);
  assert.equal(verifySequenceProof(seq, payloads).ok, true);
  assert.equal(verifySequenceProof(seq, [...payloads].reverse()).ok, false);

  const dupSeq = structuredClone(seq);
  dupSeq.frame_proofs[1].nonce = dupSeq.frame_proofs[0].nonce;
  assert.equal(verifySequenceProof(dupSeq, payloads).ok, false);
});

test("phone node verifies assignment signature and updates telemetry", async () => {
  const coordKeys = generateIdentityKeypair();
  const rogueKeys = generateIdentityKeypair();
  const node = PhoneNode.create("TestPhone", "npu:mock", "asia-south", 1.0);

  const badAssignment = signTaskAssignment(
    {
      sequenceId: "seq-x",
      frameIndex: 0,
      promptHash: sha256Hex(Buffer.from("lake")),
      nodeId: node.nodeId,
      attempt: 1,
      seed: 100,
    },
    rogueKeys.privateKey
  );
  const rejected = await node.generateFrame(0, "a quiet lake", 128, 72, 100, 1, {
    assignment: badAssignment,
    coordinatorPublicKey: coordKeys.publicKey,
  });
  assert.equal(rejected.payload, null);
  assert.equal(node.framesFailed, 1);

  const goodAssignment = signTaskAssignment(
    {
      sequenceId: "seq-x",
      frameIndex: 0,
      promptHash: sha256Hex(Buffer.from("lake")),
      nodeId: node.nodeId,
      attempt: 2,
      seed: 100,
    },
    coordKeys.privateKey
  );
  const accepted = await node.generateFrame(0, "a quiet lake", 128, 72, 100, 1, {
    assignment: goodAssignment,
    coordinatorPublicKey: coordKeys.publicKey,
  });
  assert.ok(accepted.payload !== null);
  assert.equal(accepted.proof.algorithm, "Ed25519");
  assert.equal(node.framesCompleted, 1);
  assert.equal("privateKey" in node.toStatus(), false);
  assert.equal("_privateKey" in node.toStatus(), false);
});

test("coordinator scheduling strategies, health gating, history, and cancellation", async () => {
  const coord = new Coordinator(4);
  const fastHealthy = PhoneNode.create("FastPhone", "npu:hexagon", "asia-south", 1.0, {
    batteryPct: 90,
    temperatureC: 30,
    networkRttMs: 18,
  });
  const hotLowBat = PhoneNode.create("HotPhone", "npu:hexagon", "eu-west", 1.0, {
    batteryPct: 8,
    charging: false,
    temperatureC: 50,
    networkRttMs: 15,
  });
  coord.registerNode(fastHealthy);
  coord.registerNode(hotLowBat);

  const job = coord.createJob("cinematic test sequence", 6, 128, 72, {
    strategy: "latency",
    priority: "high",
    seed: 777,
  });
  const result = await coord.runJob(job.sequenceId, 2);
  assert.equal(result.status, "verified");
  assert.equal(result.sequenceProof.version, "2.0.0");
  // Health gate should route frames to fastHealthy, skipping hotLowBat
  assert.ok(result.assignments.every((a) => a.nodeId === fastHealthy.nodeId));
  assert.equal(coord.jobHistory.length, 1);

  const cancelTarget = coord.createJob("to cancel", 8);
  const cancelled = coord.cancelJob(cancelTarget.sequenceId);
  assert.equal(cancelled.cancelled, true);
  const afterRun = await coord.runJob(cancelTarget.sequenceId, 1);
  assert.equal(afterRun.status, "cancelled");
  assert.equal("error" in coord.directorView("does-not-exist"), true);
});

test("model registry compatibility and P2P chunked transfer integrity", () => {
  const registry = new ModelRegistry();
  const nodeA = PhoneNode.create("Flagship", "npu:hexagon|gpu:adreno-750", "asia-south", 0.95, {
    ramAvailableMb: 6144,
    batteryPct: 80,
    temperatureC: 34,
  }).toStatus();
  const nodeB = PhoneNode.create("LowRam", "cpu", "latam", 0.9, {
    ramAvailableMb: 512,
    batteryPct: 12,
    temperatureC: 46,
  }).toStatus();

  const summary = registry.summarizeCompatibility("pf-latent-preview", [nodeA, nodeB]);
  assert.equal(summary.compatible_count, 1);
  assert.equal(summary.preferred_count, 1);

  const payload = Buffer.from("PhantomFrame distributed chunk integrity test payload 0123456789");
  const transfer = createChunkedTransfer(payload, 16);
  assert.ok(transfer.total_chunks > 1);
  const ok = reassembleChunks(transfer.chunks, transfer.payload_sha256);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.buffer, payload);

  const badChunks = structuredClone(transfer.chunks);
  badChunks[0].sha256 = "0".repeat(64);
  assert.equal(reassembleChunks(badChunks, transfer.payload_sha256).ok, false);

  const audit = new AuditLog(3);
  audit.record("crypto", "ok", {}, "info");
  audit.record("security", "warn", {}, "warn");
  audit.record("job", "ok", {}, "info");
  audit.record("system", "latest", {}, "info");
  assert.equal(audit.list({ limit: 10 }).length, 3);
  assert.equal(audit.list({ limit: 10 })[0].action, "latest");
});
