/**
 * PhantomFrame Collective — Compute Hardware Abstraction Layer (HAL)
 * Decouples task scheduling from specific ML runtimes and hardware accelerators.
 *
 * Truthfulness contract:
 * Only "simulated-edge" executes frames today. All hardware runtime adapters
 * are documented integration contracts marked "interface-ready" until verified
 * on physical devices.
 */

export class BaseComputeAdapter {
  constructor({ id, name, runtime, status, platforms, supportsNpu, supportsGpu, notes }) {
    this.id = id;
    this.name = name;
    this.runtime = runtime;
    this.status = status; // active-simulated | interface-ready | planned
    this.platforms = platforms;
    this.supportsNpu = supportsNpu;
    this.supportsGpu = supportsGpu;
    this.notes = notes;
  }

  describe() {
    return {
      id: this.id,
      name: this.name,
      runtime: this.runtime,
      status: this.status,
      platforms: this.platforms,
      supports_npu: this.supportsNpu,
      supports_gpu: this.supportsGpu,
      hardware_verified: false,
      notes: this.notes,
    };
  }
}

export const COMPUTE_ADAPTERS = [
  new BaseComputeAdapter({
    id: "simulated-edge",
    name: "Simulated Edge Worker",
    runtime: "node-deterministic-v2",
    status: "active-simulated",
    platforms: ["linux", "macos", "windows", "mobile-web"],
    supportsNpu: false,
    supportsGpu: false,
    notes: "Generates deterministic binary frame descriptors with real Ed25519 signatures for protocol verification. Not real neural inference.",
  }),
  new BaseComputeAdapter({
    id: "webgpu",
    name: "WebGPU Compute Adapter",
    runtime: "webgpu-wgsl",
    status: "interface-ready",
    platforms: ["chrome", "edge", "safari-modern"],
    supportsNpu: false,
    supportsGpu: true,
    notes: "Target browser compute backend for sandboxed WGSL shaders without native installs. Requires physical GPU benchmark validation.",
  }),
  new BaseComputeAdapter({
    id: "onnxruntime",
    name: "ONNX Runtime Mobile / Web",
    runtime: "onnxruntime-ep",
    status: "interface-ready",
    platforms: ["android", "ios", "desktop", "web"],
    supportsNpu: true,
    supportsGpu: true,
    notes: "Unified execution provider abstraction (NNAPI/QNN/CoreML/WebGPU/DirectML). Integration contract defined; runtime binary not bundled.",
  }),
  new BaseComputeAdapter({
    id: "litert",
    name: "LiteRT (formerly TFLite)",
    runtime: "litert-delegate",
    status: "interface-ready",
    platforms: ["android", "ios", "embedded"],
    supportsNpu: true,
    supportsGpu: true,
    notes: "Low-footprint delegate interface for mobile NPUs and Mali/Adreno GPUs. Requires native companion app.",
  }),
  new BaseComputeAdapter({
    id: "coreml",
    name: "Core ML / Apple Neural Engine",
    runtime: "coreml-ane",
    status: "planned",
    platforms: ["ios", "ipados", "macos"],
    supportsNpu: true,
    supportsGpu: true,
    notes: "Apple silicon integration target for ANE-accelerated quantized models. Requires iOS native client.",
  }),
  new BaseComputeAdapter({
    id: "vulkan-opencl",
    name: "Vulkan / OpenCL Compute",
    runtime: "vulkan-compute",
    status: "planned",
    platforms: ["android", "linux", "windows"],
    supportsNpu: false,
    supportsGpu: true,
    notes: "Cross-vendor mobile/desktop GPU fallback where higher-level NPU delegates are unavailable.",
  }),
];

export function listComputeAdapters() {
  return COMPUTE_ADAPTERS.map((a) => a.describe());
}

/**
 * Derive normalized capability tags from a node capability string such as
 * "npu:tensor-g3|gpu:mali-g715" or "webgpu|threads:8".
 */
export function parseCapabilityTags(capabilityStr) {
  const raw = String(capabilityStr || "").toLowerCase();
  const tags = new Set(["cpu"]);
  if (raw.includes("npu:") || raw.includes("ane") || raw.includes("hexagon") || raw.includes("tensor")) {
    tags.add("npu");
  }
  if (raw.includes("gpu:") || raw.includes("adreno") || raw.includes("mali") || raw.includes("a17") || raw.includes("vulkan")) {
    tags.add("gpu");
  }
  if (raw.includes("webgpu")) {
    tags.add("webgpu");
    tags.add("gpu");
  }
  if (raw.includes("ane") || raw.includes("a17") || raw.includes("apple")) {
    tags.add("coreml");
  }
  if (raw.includes("hexagon") || raw.includes("tensor") || raw.includes("exynos")) {
    tags.add("litert");
  }
  return [...tags];
}
