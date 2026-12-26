# Stylus Lab (`stylus-lab/`)

Self-contained, zero-build HTML/CSS/JS toolkit for stylus telemetry diagnostics, pen-only palm-rejection testing, and handwriting stroke-trajectory capture — built for a **Xiaomi Pad 7 + Xiaomi Focus Pen** (plus desktop mouse/trackpad sanity testing).

## File Structure

- `index.html` — Landing hub showing `window.isSecureContext`, protocol, API support, and links to all three tools.
- `sanity.html` — Minimal canvas sanity check (`pointerdown` / `move` / `up` / `cancel` + `pen` / `touch` / `mouse` counters).
- `diagnostic.html` — Environment probe, toggleable **Pen-only gate**, palm-rejection & `pointercancel` counters, pressure/tilt/altitude/azimuth/twist telemetry, coalesced Hz estimate, and JSON verdict report export.
- `capture.html` — Time-indexed handwriting recorder (`schema_version: "1.0"`) with inline URL passage queue (`?q=`, `#b64=`), prompt selector, custom prompt input, session ID, baseline guide lines toggle, undo/clear, interruption flagging on `pointercancel`, and JSON download/copy.
- `launcher.html` — Companion URL encoder & `postMessage` bridge for loading inline `en` / `bn` / `hi` passages or JSON gap lists into `capture.html`.
- `gcode-replay.html` — FluidNC G-code kinematic animator with two-layer offscreen accumulation canvas, feedrate heatmap, `MediaRecorder` video export, high-DPI `preview.png`, and `gcode_stats.json` export.
- `assets/style.css` — Shared dark-mode responsive stylesheet.
- `assets/pointer-core.js` — Classic script helper providing error banners, environment probing, `try/catch`-guarded `getCoalescedEvents()` / `getPredictedEvents()`, `requestAnimationFrame` throttling, DPR-clamped `ResizeObserver` canvas fitting, and clipboard/download helpers.
- `assets/gcode-parser.js` — Modular FluidNC G-code parser, kinematic timeline builder, and telemetry aggregator.
- `assets/gcode-exporter.js` — `MediaRecorder` codec-probing video recorder plus 150/300 DPI `preview.png` and `gcode_stats.json` exporters.

All internal links use relative paths (`./`, `../`) with zero external CDNs, npm dependencies, or build steps.

## Local Testing

From the repository root:

```bash
python3 -m http.server 8000
```

Then open:

- Desktop / tablet browser: `http://localhost:8000/stylus-lab/`
- Sanity check: `http://localhost:8000/stylus-lab/sanity.html`
- Diagnostic: `http://localhost:8000/stylus-lab/diagnostic.html`
- Capture: `http://localhost:8000/stylus-lab/capture.html`

> **Note:** On Android Chrome over plain `http://<LAN-IP>:8000`, `window.isSecureContext` may be `false`. Use `localhost` or GitHub Pages HTTPS for accurate secure-context parity.

## Deploying to GitHub Pages

1. Commit and push the `stylus-lab/` directory to your `arpanhalder.github.io` repository:
   ```bash
   git add stylus-lab
   git commit -m "Add stylus-lab diagnostics and stroke capture tools"
   git push
   ```
2. Wait for GitHub Pages to publish (Actions or branch deploy).
3. Verify HTTPS access on your Xiaomi Pad 7 in Chrome:
   - `https://arpanhalder.github.io/stylus-lab/`
   - `https://arpanhalder.github.io/stylus-lab/diagnostic.html`
4. Confirm `isSecureContext` reports `true` and `protocol` reports `https:`.

## Two-Environment A/B Test

To isolate browser/WebView quirks from hardware issues:

1. **Environment A (Baseline — GitHub Pages HTTPS in Chrome):**
   Open `diagnostic.html` on the Xiaomi Pad 7 in Chrome. Draw several strokes with varying pressure and tilt while resting your palm on the screen (with **Pen-only gate** enabled). Click **Generate Report → Download JSON**.
2. **Environment B (Localhost / Embedded Preview / Secondary Browser):**
   Repeat the exact same strokes and palm-rest gesture in `localhost` or an embedded WebView preview. Download its JSON report.
3. **Compare both JSON reports:**
   - `environment.isSecureContext` & `environment.protocol`
   - `telemetry.pressure.unique_levels` (confirm dynamic pressure vs. flat `0.5`/`1.0`)
   - `telemetry.coalesced.multi_sample_batches` and `telemetry.sampling_hz`
   - `counts.rejected_touch` and `counts.pointercancel_accepted`
   - `verdict` array items

## Capture JSON Schema (`schema_version: "1.0"`)

```json
{
  "schema_version": "1.0",
  "tool": "stylus-lab/capture",
  "session_id": "session-20261226-173000",
  "exported_at": "2026-12-26T12:00:00.000Z",
  "canvas": { "css_width": 960, "css_height": 480, "dpr": 2 },
  "settings": { "pen_only_gate": true, "guide_lines": true },
  "counters": {
    "stroke_count": 1,
    "point_count": 42,
    "interrupted_strokes": 0,
    "rejected_touch": 3,
    "rejected_mouse": 0
  },
  "strokes": [
    {
      "stroke_id": 1,
      "prompt": "the quick brown fox jumps over the lazy dog",
      "pointer_type": "pen",
      "interrupted": false,
      "started_at": "2026-12-26T12:00:00.000Z",
      "points": [
        { "t": 1234.56, "x": 120.5, "y": 240.25, "dx": 0, "dy": 0, "p": 0.42, "tx": 12, "ty": -4, "alt": 1.32, "azi": 0.41, "c": false }
      ]
    }
  ]
}
```

## Verification Checklist

- [ ] **Desktop mouse (`sanity.html`):** Drawing draws cyan ink and increments `mouse`, `pointerdown`, `pointermove`, and `pointerup` counters; **Clear Canvas** resets pad and counters.
- [ ] **GitHub Pages HTTPS (`diagnostic.html`):** `isSecureContext` is `true`, `protocol` is `https:`, Focus Pen emits `pen` events with multiple unique pressure levels and tilt values, and `verdict` populates cleanly.
- [ ] **Palm rejection & interruptions (`capture.html`):** With **Pen-only gate** enabled, resting a finger/palm increments `Rejected touch` without drawing ink. Any `pointercancel` mid-stroke flags that stroke with `"interrupted": true`, turns it red, and increments `Interrupted`.
- [ ] **Exported JSON schema:** Download from `capture.html` produces valid JSON containing `schema_version: "1.0"`, `session_id`, and `strokes[].points[]` with keys `t`, `x`, `y`, `dx`, `dy`, `p`, `tx`, `ty`, `alt`, `azi`, `c`.


## FluidNC G-Code Replay (`gcode-replay.html`)

### Default FluidNC Parameters
- **Paper:** `A4 (210 × 297 mm)`, Origin `Y-up (Bottom-Left)`, Margins `L=20, R=20, T=25, B=25 mm`.
- **Pen Detection:** `Z <= Z_threshold` (auto-filled to `(Z_UP + Z_DOWN) / 2` from header; sample sets `2.0 mm`), with optional **Invert Z** and **M3/M5 Servo Mode** toggles.
- **Kinematics:** `G0 Rapid XY = 4500 mm/min`, `Z Travel = 1200 mm/min`, `G4 Dwell Unit = Seconds (FluidNC)` (switchable to `Milliseconds (Marlin/legacy)`).
- **Rendering:** `Ink Width = 0.45 mm` (`0.20`–`1.20 mm`), Warm Paper (`#fdfcf8`) or Dark Blueprint (`#020617`), **Stroke Kind** (`ink`, `matra`, `join`) or **Feedrate Heatmap** with on-canvas legend bar.
- **Shortcuts:** `Space` to Play/Pause, `R` to Restart.

### Video, PNG & Telemetry Exports
- **Record Video (`.mp4` / `.webm`):** Probes `MediaRecorder.isTypeSupported()` in strict priority order (`video/mp4;codecs=avc1.42E01E` → `video/mp4` → `video/webm;codecs=vp9` → `video/webm;codecs=vp8` → `video/webm`), rewinds to `t = 0`, locks controls, holds the final frame for `0.6 s`, and assembles the downloadable Blob strictly inside `recorder.onstop`.
- **Export `preview.png`:** Renders the full completed plot at `150 DPI` or `300 DPI` onto a dedicated offscreen canvas and downloads `<gcode_stem>_preview.png` for `PLOTTER_QA_GATE.md`.
- **Export `gcode_stats.json`:** Downloads the computed kinematic telemetry (`total_time_s`, `pen_down_dist_mm`, `pen_up_dist_mm`, `z_time_s`, `dwell_time_s`, `dwell_count`, `pen_lifts`, `stroke_count`, `segment_count`, `ink_bbox`, and `min/median/max` ink feedrate).
