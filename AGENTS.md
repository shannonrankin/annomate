# AI Development & Synchronization Guide (`AGENTS.md`)

**IMPORTANT FOR ALL AI AGENTS & DEVELOPERS WORKING IN THIS REPOSITORY:**

`annomate` ships in **two synchronized modes** from a single shared frontend (`static/`):

1. **Full Local Platform (`app/` + `static/` + `notebooks/review_studio.py`):**
   - FastAPI server (`http://127.0.0.1:8000`) + reactive Marimo Review Studio (`http://127.0.0.1:2718`).
   - Connects live to `nmfs_annotation_db` over NOAA VPN (`10.27.24.242`) and streams private hydrophone audio from Google Cloud Storage (`gs://`), plus supports local Offline Demo Mode (`ANNOMATE_DEMO_MODE=true`).
2. **Zero-Install GitHub Pages Web Demo (`web_demo/` + `scripts/build_pages_demo.py` + `.github/workflows/pages.yml`):**
   - Deployed automatically on every push to `main` at **`https://shannonrankin.github.io/annomate/`**.
   - Runs 100% client-side in the browser with no backend server, using the bundled 300-row `PUBLIC` `DCLDE_2013` Right Whale Upcall sample (`web_demo/data/dclde_2013_public_300.csv`) and **only the single synthesized reference call** for spectrogram/audio inspection, opening with an interactive **"Give me a Tour"** experience.

---

## Mandatory Synchronization Rules Whenever Updating the Platform

Whenever you modify `static/`, `app/`, `notebooks/review_studio.py`, `sample_data/`, or `docs/`, you **MUST** keep the GitHub Pages Web Demo synchronized and non-interfering:

1. **Never Break Local FastAPI / Marimo Behavior:**
   - Do **not** load `web_demo/pages_runtime.js` or `web_demo/pages_tour_and_studio.js` inside `static/index.html` directly. Those scripts are injected **only** into `_site/index.html` by `scripts/build_pages_demo.py` during the static GitHub Pages build.
2. **Keep `/api/*` Endpoints Mirrored in `web_demo/pages_runtime.js`:**
   - `static/app.js` is shared verbatim between the local FastAPI app and the GitHub Pages Web Demo.
   - If you add, rename, or change the request/response schema of any `/api/*` endpoint in `app/main.py` or `static/app.js`, update the matching client-side route handler in `web_demo/pages_runtime.js`.
3. **Keep Tab `02` Review Studio & Tour Selectors Synchronized (`web_demo/pages_tour_and_studio.js`):**
   - If you add new visual features or controls to `notebooks/review_studio.py`, mirror the user-facing capability in the built-in browser Review Studio (`mountInteractiveReviewStudio()` in `web_demo/pages_tour_and_studio.js`).
   - If you rename DOM IDs or CSS classes in `static/index.html` (especially `.top-shell`, `#panel-find`, `.sql-studio-card`, `#marimoFrameShell`, `#panel-export`, `#panel-align`), update `TOUR_STEPS` in `web_demo/pages_tour_and_studio.js`.
   - Keep `#marimoPlaceholder` and `#marimoIframe` present (hidden) inside `#marimoFrameShell` so `stageAndOpenMarimo()` in `static/app.js` never encounters null DOM references.
4. **Enforce Data Privacy & Single Synthesized Call Invariants in the Web Demo:**
   - Never commit database passwords (`.env`), private `ORG_INTERNAL` / `NOAA_INTERNAL` rows, or private `gs://` audio recordings into `web_demo/`.
   - Only `PUBLIC`-scope metadata rows (`sharing_code == 'PUBLIC'`) may be included in `web_demo/data/dclde_2013_public_300.csv`.
   - Spectrogram and audio playback in the GitHub Pages Web Demo must **only** display and play the single calibrated synthesized Right Whale FM upcall (`computeSynthesizedSpectrogram` in `web_demo/pages_runtime.js`).
5. **Keep Documentation Hub (`docs/`) Synchronized:**
   - If you add or rename a guide in `docs/` or `GUIDE_SECTIONS` in `app/main.py`, update `GUIDE_SECTIONS` in `scripts/build_pages_demo.py` as well.

---

## Pre-Commit Verification Checklist (Run Before Completing Any Task)

Always run all four checks and verify zero errors before finishing changes:

```powershell
# 1. Build the GitHub Pages static bundle into _site/
.\.venv\Scripts\python.exe scripts\build_pages_demo.py

# 2. Run Scientific Python repo-review, Ruff linter, and MyPy static type checks
.\.venv\Scripts\python.exe -m repo_review .
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\mypy.exe

# 3. Run the full Pytest suite (includes automated Web Demo sync tests)
.\.venv\Scripts\pytest.exe -v
```

See [docs/WEB_DEMO_MAINTENANCE.md](docs/WEB_DEMO_MAINTENANCE.md) for detailed architecture and local browser preview instructions.
