# PhantomFrame Collective

**Cloud Dynasty** · Beyond Boundaries, Beyond Time.

> Users open idle phone NPU/GPU for frame donation.  
> Cinematic sequences are generated in parallel worldwide.  
> Frames reassemble with cryptographic proof.  
> Live director view on any device.  
> Pure open-source · Zero cloud compute bill · Full privacy.

---

## What this prototype demonstrates

| Layer | Implementation |
|-------|----------------|
| **Phone Nodes** | Simulated devices with capability claims, regional identity, reliability, concurrent work |
| **Frame Generation** | Deterministic pseudo-frames (replaceable with real on-device diffusion / neural codecs) |
| **Cryptographic Proof** | Per-frame SHA-256 + device attestation + Merkle tree over the sequence |
| **Coordinator** | Schedules frames across volunteer nodes, retries, verifies, assembles |
| **Director View** | Live HTML dashboard (Cloud Dynasty visual system) showing which phone owns which frame |
| **Privacy / Zero-Cloud** | No external model API; all “compute” stays on simulated edge nodes |

This is a **working, tested reference implementation** of the architecture.  
Real mobile NPU/GPU acceleration, WebRTC/P2P transport, and TEE attestation are the natural next layer.

---

## Quick start

```bash
cd PhantomFrame-Collective

# Run tests
python -m pytest tests/ -v

# Run full demo (generates frames + director HTML + proof JSON)
python src/demo_run.py

# Open the director view
# open demo/director_view.html   (or any browser)
```

---

## Project layout

```
PhantomFrame-Collective/
├── src/
│   ├── crypto_proof.py   # Hashing, Merkle, frame & sequence proofs
│   ├── node.py           # Phone node simulator
│   ├── coordinator.py    # Job scheduling, verification, director API
│   └── demo_run.py       # End-to-end runner + HTML report
├── tests/
│   └── test_crypto_and_coord.py
├── demo/
│   ├── director_view.html
│   ├── sequence_proof.json
│   ├── live_log.json
│   └── frames/           # Visual previews
├── branding/             # Cloud Dynasty tokens & manifesto
├── docs/                 # Architecture notes
└── README.md
```

---

## Cloud Dynasty Branding

PhantomFrame inherits the **Celestial Sovereignty** system:

- **Palette** — Infinite Black `#030509`, Dynasty Gold `#C8A96B`, Cloud Silver, Cosmic Blue, Nebula Violet
- **Typography** — Cormorant Garamond / Instrument Serif / Manrope / IBM Plex Mono
- **Voice** — Royal in presence · Futuristic in execution · Eternal in identity
- **Seven Pillars** adapted for the product experience (Entrance → Identity → Empire → Creation → Vision → Legacy → Connection)

See `branding/` and the full DOCX/PDF deliverable for the complete brand constitution applied to PhantomFrame.

---

## Cryptographic model (current)

1. Each frame payload → SHA-256 content hash  
2. Node produces a lightweight attestation (device fingerprint + capability + nonce + HMAC-style signature)  
3. Ordered leaf hashes → binary Merkle root  
4. Full sequence proof package is offline-verifiable  

Production path: replace the demo secret with device-bound keys / Android Keystore / Secure Enclave / remote attestation.

---

## License

Apache-2.0 (recommended for the public release).  
This prototype is released for evaluation and extension under the same spirit.

---

**CLOUD DYNASTY**  
Built on Vision · United by Purpose · Defined by Infinity
