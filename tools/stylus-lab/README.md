# Stylus Lab (`stylus-lab/`)

Self-contained, zero-build HTML/CSS/JS toolkit for stylus telemetry diagnostics, pen-only palm-rejection testing, and handwriting stroke-trajectory capture — built for a **Xiaomi Pad 7 + Xiaomi Focus Pen** (plus desktop mouse/trackpad sanity testing).

## File Structure

- `index.html` — Landing hub showing `window.isSecureContext`, protocol, API support, and links to all three tools.
- `sanity.html` — Minimal canvas sanity check (`pointerdown` / `move` / `up` / `cancel` + `pen` / `touch` / `mouse` counters).
- `diagnostic.html` — Environment probe, toggleable **Pen-only gate**, palm-rejection & `pointercancel` counters, pressure/tilt/altitude/azimuth/twist telemetry, coalesced Hz estimate, and JSON verdict report export.
- `capture.html` — Time-indexed handwriting recorder (`schema_version: "1.0"`) with prompt selector, custom prompt input, session ID, baseline guide lines toggle, undo/clear, interruption flagging on `pointercancel`, and JSON download/copy.
- `assets/style.css` — Shared dark-mode responsive stylesheet.
- `assets/pointer-core.js` — Classic script helper providing error banners, environment probing, `try/catch`-guarded `getCoalescedEvents()` / `getPredictedEvents()`, `requestAnimationFrame` throttling, DPR-clamped `ResizeObserver` canvas fitting, and clipboard/download helpers.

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

