/**
 * PhantomFrame Collective — Test Suite (Node.js port)
 * Verifies cryptographic proofs, node behaviour, coordinator end-to-end.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  createFrameProof,
  verifyFrameProof,
  merkleRoot,
  computeMerklePath,
  verifyMerklePath,
  buildSequenceProof,
  verifySequenceProof,
  sha256Hex,
} from "../src/cryptoProof.js";
import { PhoneNode } from "../src/node.js";
import { Coordinator } from "../src/coordinator.js";

test("sha and merkle", () => {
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

test("frame proof roundtrip", () => {
  const payload = Buffer.from("PF1|0|128x72|test-prompt|node-abc");
  const proof = createFrameProof({
    frameIndex: 0,
    payload,
    nodeId: "node-abc",
    deviceFingerprint: "fp-xyz",
    capabilityClaim: "npu:test",
  });
  assert.equal(verifyFrameProof(proof, payload), true);
  // Tamper
  assert.equal(verifyFrameProof(proof, Buffer.concat([payload, Buffer.from("x")])), false);
});

test("sequence proof", () => {
  const payloads = [0, 1, 2, 3].map((i) => Buffer.from(`frame-${i}`));
  const proofs = payloads.map((payload, i) =>
    createFrameProof({
      frameIndex: i,
      payload,
      nodeId: `n${i}`,
      deviceFingerprint: `fp${i}`,
      capabilityClaim: "npu:x",
    })
  );
  const seq = buildSequenceProof("seq-test", payloads, proofs);
  const res = verifySequenceProof(seq, payloads);
  assert.equal(res.ok, true, res.message);
  // Wrong order
  const bad = [...payloads].reverse();
  const res2 = verifySequenceProof(seq, bad);
  assert.equal(res2.ok, false);
});

test("phone node generate", async () => {
  const node = PhoneNode.create("TestPhone", "npu:mock", "test-region", 1.0);
  const { payload, proof } = await node.generateFrame(0, "a quiet lake at dawn");
  assert.ok(payload !== null);
  assert.ok(proof !== null);
  assert.equal(proof.frame_index, 0);
  assert.equal(verifyFrameProof(proof, payload), true);
  assert.equal(node.framesCompleted, 1);
});

test("coordinator end to end", async () => {
  const coord = new Coordinator(4);
  for (let i = 0; i < 5; i++) {
    const n = PhoneNode.create(`Phone-${i}`, "npu:mock", `r${i}`, 0.98);
    coord.registerNode(n);
  }

  const job = coord.createJob("cinematic test sequence", 8);
  const result = await coord.runJob(job.sequenceId, 3);
  assert.equal(result.status, "verified");
  assert.ok(result.sequenceProof !== null);
  assert.equal(result.sequenceProof.total_frames, 8);

  const director = coord.directorView(job.sequenceId);
  assert.equal(director.status, "verified");
  assert.equal(director.progress, 1.0);
  assert.equal(director.frames.length, 8);
  assert.ok(director.frames.every((f) => f.status === "completed"));
});

test("director view unknown", () => {
  const coord = new Coordinator();
  const view = coord.directorView("does-not-exist");
  assert.ok("error" in view);
});
