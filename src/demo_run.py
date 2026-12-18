#!/usr/bin/env python3
"""
PhantomFrame Collective — End-to-End Demo Runner
Simulates a global pool of phone nodes, runs a cinematic sequence job,
verifies cryptographic proofs, and writes a director-view HTML report.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

# Allow running from project root or src/
sys.path.insert(0, str(Path(__file__).resolve().parent))

from node import PhoneNode
from coordinator import Coordinator
from crypto_proof import verify_sequence_proof

# Optional visual frames
try:
    from PIL import Image, ImageDraw, ImageFont
    HAS_PIL = True
except ImportError:
    HAS_PIL = False


def make_visual_frame(index: int, total: int, prompt: str, node_name: str, out_path: Path) -> None:
    if not HAS_PIL:
        return
    w, h = 320, 180
    img = Image.new("RGB", (w, h), (3, 5, 9))  # Infinite Black
    draw = ImageDraw.Draw(img)
    # Celestial gradient-ish bars
    for y in range(h):
        t = y / h
        r = int(3 + t * 20)
        g = int(5 + t * 25)
        b = int(9 + t * 40)
        draw.line([(0, y), (w, y)], fill=(r, g, b))
    # Gold accent line
    draw.rectangle([0, 0, w, 3], fill=(200, 169, 107))
    draw.text((12, 20), f"FRAME {index:03d} / {total:03d}", fill=(244, 243, 239))
    draw.text((12, 50), f"NODE: {node_name[:28]}", fill=(169, 183, 200))
    draw.text((12, 80), f"PROMPT: {prompt[:40]}", fill=(146, 156, 171))
    draw.text((12, 140), "PHANTOMFRAME · CLOUD DYNASTY", fill=(200, 169, 107))
    img.save(out_path)


def build_demo_html(director: dict, out_path: Path, frame_dir: Path) -> None:
    rows = []
    for f in director["frames"]:
        status_color = {
            "completed": "#C8A96B",
            "failed": "#c44",
            "pending": "#6550A0",
            "assigned": "#315D91",
        }.get(f["status"], "#929CAB")
        img_tag = ""
        img_file = frame_dir / f"frame_{f['index']:04d}.png"
        if img_file.exists():
            img_tag = f'<img src="../demo/frames/frame_{f["index"]:04d}.png" width="120" style="border-radius:8px;border:1px solid #252F3D"/>'
        rows.append(f"""
        <tr>
          <td>{f['index']}</td>
          <td style="color:{status_color}">{f['status']}</td>
          <td>{f.get('device') or '—'}</td>
          <td>{f.get('region') or '—'}</td>
          <td>{f.get('latency') or '—'}</td>
          <td style="font-family:monospace;font-size:11px">{f.get('hash') or '—'}</td>
          <td>{img_tag}</td>
        </tr>""")

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>PhantomFrame · Director View · Cloud Dynasty</title>
<style>
  :root {{
    --cd-black: #030509;
    --cd-midnight: #080F1D;
    --cd-surface: #101827;
    --cd-ivory: #F4F3EF;
    --cd-muted: #929CAB;
    --cd-silver: #D9E0E8;
    --cd-platinum: #AAB7C8;
    --cd-gold: #C8A96B;
    --cd-blue: #315D91;
    --cd-violet: #6550A0;
    --cd-border: #252F3D;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    background: var(--cd-black);
    color: var(--cd-ivory);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    line-height: 1.5;
    padding: 40px 24px;
  }}
  .container {{ max-width: 1100px; margin: 0 auto; }}
  h1 {{
    font-size: 2.4rem;
    font-weight: 400;
    letter-spacing: 0.04em;
    color: var(--cd-gold);
    margin-bottom: 4px;
  }}
  .tagline {{ color: var(--cd-muted); font-size: 0.95rem; margin-bottom: 32px; }}
  .card {{
    background: var(--cd-midnight);
    border: 1px solid var(--cd-border);
    border-radius: 14px;
    padding: 24px;
    margin-bottom: 24px;
  }}
  .meta {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; }}
  .meta div span {{ display: block; font-size: 0.75rem; color: var(--cd-muted); text-transform: uppercase; letter-spacing: 0.08em; }}
  .meta div strong {{ font-size: 1.15rem; color: var(--cd-silver); }}
  table {{ width: 100%; border-collapse: collapse; font-size: 0.9rem; }}
  th {{ text-align: left; color: var(--cd-platinum); padding: 10px 8px; border-bottom: 1px solid var(--cd-border); font-weight: 500; }}
  td {{ padding: 10px 8px; border-bottom: 1px solid #151c28; vertical-align: middle; }}
  .progress-bar {{
    height: 6px; background: var(--cd-surface); border-radius: 3px; overflow: hidden; margin-top: 8px;
  }}
  .progress-bar > div {{ height: 100%; background: linear-gradient(90deg, var(--cd-blue), var(--cd-gold)); }}
  footer {{ margin-top: 48px; color: var(--cd-muted); font-size: 0.8rem; text-align: center; }}
</style>
</head>
<body>
  <div class="container">
    <h1>PHANTOMFRAME</h1>
    <p class="tagline">Director View · Cloud Dynasty · Beyond Boundaries, Beyond Time</p>

    <div class="card">
      <div class="meta">
        <div><span>Sequence</span><strong>{director['sequence_id']}</strong></div>
        <div><span>Status</span><strong style="color:var(--cd-gold)">{director['status'].upper()}</strong></div>
        <div><span>Progress</span><strong>{int(director['progress']*100)}%</strong></div>
        <div><span>Nodes Online</span><strong>{director['nodes_online']}</strong></div>
        <div><span>Elapsed</span><strong>{director['elapsed']}s</strong></div>
        <div><span>Merkle Root</span><strong style="font-size:0.7rem;font-family:monospace">{(director.get('merkle_root') or '—')[:28]}…</strong></div>
      </div>
      <div class="progress-bar"><div style="width:{int(director['progress']*100)}%"></div></div>
      <p style="margin-top:16px;color:var(--cd-muted)">Prompt: {director['prompt']}</p>
    </div>

    <div class="card">
      <h2 style="font-size:1.1rem;color:var(--cd-platinum);margin-bottom:16px;font-weight:500">Live Frame Map</h2>
      <table>
        <thead>
          <tr>
            <th>#</th><th>Status</th><th>Device</th><th>Region</th><th>Latency</th><th>Content Hash</th><th>Preview</th>
          </tr>
        </thead>
        <tbody>
          {''.join(rows)}
        </tbody>
      </table>
    </div>

    <footer>
      PHANTOMFRAME COLLECTIVE · CLOUD DYNASTY<br/>
      Built on Vision · United by Purpose · Defined by Infinity<br/>
      Open Source · Zero Cloud Bill · Full Privacy · Cryptographic Proof
    </footer>
  </div>
</body>
</html>"""
    out_path.write_text(html, encoding="utf-8")


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    demo_dir = root / "demo"
    frames_dir = demo_dir / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    print("=" * 60)
    print("  PHANTOMFRAME COLLECTIVE")
    print("  Cloud Dynasty · Distributed Frame Donation Demo")
    print("=" * 60)

    coord = Coordinator(max_workers=6)

    # Register a global pool of simulated phones
    devices = [
        ("Pixel 8 Pro", "npu:tensor-g3|gpu:mali-g715", "us-west", 0.96),
        ("Galaxy S24 Ultra", "npu:hexagon|gpu:adreno-750", "eu-central", 0.94),
        ("iPhone 15 Pro", "npu:ane|gpu:a17", "us-east", 0.97),
        ("OnePlus 12", "npu:hexagon|gpu:adreno-750", "asia-south", 0.91),
        ("Xiaomi 14", "npu:hexagon|gpu:adreno-750", "asia-east", 0.93),
        ("Nothing Phone 2", "npu:hexagon|gpu:adreno-740", "eu-west", 0.90),
        ("Pixel 7a", "npu:tensor-g2|gpu:mali-g68", "us-central", 0.88),
        ("Galaxy A54", "npu:exynos|gpu:mali-g68", "latam", 0.85),
    ]
    for name, cap, region, rel in devices:
        node = PhoneNode.create(name, cap, region, reliability=rel)
        coord.register_node(node)
        print(f"  + registered {name} ({region})  [{node.node_id}]")

    prompt = "Cinematic aerial shot of a neon-lit vertical city at dusk, volumetric fog, ultra detailed"
    job = coord.create_job(prompt=prompt, total_frames=16, width=128, height=72)
    print(f"\n  Job created: {job.sequence_id}")
    print(f"  Prompt: {prompt[:60]}…")
    print(f"  Frames: {job.total_frames}")
    print("\n  Running distributed generation…\n")

    t0 = time.time()
    result = coord.run_job(job.sequence_id, retries=2)
    elapsed = time.time() - t0

    print(f"  Status   : {result.status}")
    print(f"  Elapsed  : {elapsed:.2f}s")
    if result.sequence_proof:
        print(f"  Merkle   : {result.sequence_proof.merkle_root[:40]}…")
        print(f"  Assembled: {result.sequence_proof.assembled_hash[:40]}…")

    # Verify again independently
    if result.status == "verified":
        payloads = [a.payload for a in sorted(result.assignments, key=lambda x: x.frame_index)]
        ok, msg = verify_sequence_proof(result.sequence_proof, payloads)
        print(f"  Re-verify: {'PASS' if ok else 'FAIL'} ({msg})")

    # Generate visual previews + director HTML
    for a in result.assignments:
        if a.status == "completed" and a.node_id:
            node = coord.nodes[a.node_id]
            make_visual_frame(
                a.frame_index,
                result.total_frames,
                prompt,
                node.device_name,
                frames_dir / f"frame_{a.frame_index:04d}.png",
            )

    director = coord.director_view(job.sequence_id)
    html_path = demo_dir / "director_view.html"
    build_demo_html(director, html_path, frames_dir)

    # Save machine-readable proof
    proof_path = demo_dir / "sequence_proof.json"
    if result.sequence_proof:
        proof_path.write_text(
            json.dumps(result.sequence_proof.to_dict(), indent=2),
            encoding="utf-8",
        )

    # Live log
    log_path = demo_dir / "live_log.json"
    log_path.write_text(json.dumps(result.live_log, indent=2), encoding="utf-8")

    print(f"\n  Director view → {html_path}")
    print(f"  Proof package → {proof_path}")
    print(f"  Live log      → {log_path}")
    print("\n  Done.")
    return 0 if result.status == "verified" else 1


if __name__ == "__main__":
    raise SystemExit(main())
