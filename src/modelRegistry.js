/**
 * PhantomFrame Collective — Versioned Model Registry
 * Tracks workload model specifications, resource requirements, and compatibility
 * checks against connected volunteer nodes. No untrusted code is ever loaded.
 */

import { parseCapabilityTags } from "./computeEngine.js";

const BUILTIN_MODELS = [
  {
    id: "pf-frame-sim",
    name: "PhantomFrame Deterministic Descriptor",
    version: "2.0.0",
    task_type: "frame-generation",
    execution_mode: "simulated",
    preferred_accelerator: "cpu",
    min_ram_mb: 256,
    min_battery_pct: 10,
    max_temp_c: 48,
    artifact_format: "binary-descriptor",
    weights_verified: false,
    description: "Active prototype engine that produces seeded frame descriptors for testing scheduling, retries, and Ed25519 + Merkle proofs.",
  },
  {
    id: "pf-latent-preview",
    name: "Compact Latent Frame Spec",
    version: "0.4.0-spec",
    task_type: "image-synthesis",
    execution_mode: "interface-ready",
    preferred_accelerator: "npu",
    min_ram_mb: 2048,
    min_battery_pct: 25,
    max_temp_c: 43,
    artifact_format: "onnx-int8",
    weights_verified: false,
    description: "Target quantized diffusion-step spec for mobile NPUs (ONNX Runtime / LiteRT). Requires native runtime and model weights distribution.",
  },
  {
    id: "pf-temporal-interp",
    name: "Optical Temporal Consistency Spec",
    version: "0.2.0-spec",
    task_type: "frame-interpolation",
    execution_mode: "interface-ready",
    preferred_accelerator: "gpu",
    min_ram_mb: 1536,
    min_battery_pct: 20,
    max_temp_c: 44,
    artifact_format: "litert-fp16",
    weights_verified: false,
    description: "Planned optical-flow blending specification to smooth transitions across independently generated neighbor frames.",
  },
  {
    id: "pf-edge-upscale",
    name: "Mobile Tile Upscaler Spec",
    version: "0.3.0-spec",
    task_type: "super-resolution",
    execution_mode: "interface-ready",
    preferred_accelerator: "webgpu",
    min_ram_mb: 1024,
    min_battery_pct: 18,
    max_temp_c: 45,
    artifact_format: "wgsl-fp16",
    weights_verified: false,
    description: "Browser-compatible tiled upscaling workload spec designed for WebGPU execution without native app installation.",
  },
];

export class ModelRegistry {
  constructor() {
    this.models = new Map();
    for (const m of BUILTIN_MODELS) {
      this.models.set(m.id, { ...m });
    }
  }

  list() {
    return [...this.models.values()];
  }

  get(modelId) {
    return this.models.get(modelId) || this.models.get("pf-frame-sim");
  }

  checkNodeCompatibility(modelId, nodeStatus) {
    const model = this.get(modelId);
    const reasons = [];
    const tags = nodeStatus.capability_tags || parseCapabilityTags(nodeStatus.capability);

    if (!nodeStatus.active) reasons.push("Device is paused/offline");
    if ((nodeStatus.ram_available_mb ?? 4096) < model.min_ram_mb) {
      reasons.push(`Needs ${model.min_ram_mb} MB RAM (${nodeStatus.ram_available_mb} MB free)`);
    }
    if ((nodeStatus.battery_pct ?? 100) < model.min_battery_pct && !nodeStatus.charging) {
      reasons.push(`Battery ${nodeStatus.battery_pct}% below ${model.min_battery_pct}% floor`);
    }
    if ((nodeStatus.temperature_c ?? 32) > model.max_temp_c) {
      reasons.push(`Thermal ${nodeStatus.temperature_c}°C above ${model.max_temp_c}°C limit`);
    }
    if (model.preferred_accelerator !== "cpu" && !tags.includes(model.preferred_accelerator)) {
      reasons.push(`Lacks preferred ${model.preferred_accelerator.toUpperCase()} tag (fallback required)`);
    }

    const hardBlocked = reasons.some(
      (r) =>
        r.includes("paused") ||
        r.includes("RAM") ||
        r.includes("Battery") ||
        r.includes("Thermal")
    );

    return {
      node_id: nodeStatus.node_id,
      device_name: nodeStatus.device_name,
      region: nodeStatus.region,
      model_id: model.id,
      compatible: !hardBlocked,
      preferred_match: !hardBlocked && reasons.length === 0,
      reasons,
    };
  }

  summarizeCompatibility(modelId, nodeStatuses) {
    const checks = nodeStatuses.map((n) => this.checkNodeCompatibility(modelId, n));
    return {
      model: this.get(modelId),
      compatible_count: checks.filter((c) => c.compatible).length,
      preferred_count: checks.filter((c) => c.preferred_match).length,
      total_nodes: checks.length,
      checks,
    };
  }
}
