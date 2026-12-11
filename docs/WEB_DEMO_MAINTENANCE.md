# GitHub Pages Web Demo Architecture & Maintenance Guide

**annomate** includes a zero-install, browser-native **Interactive Web Demo** published automatically via **GitHub Pages** (`https://shannonrankin.github.io/annomate/`) whenever `main` is updated.

---

## 1. How It Works Without Interfering With the Local Platform

The local FastAPI + Marimo platform (`Start_Annomate.bat`, `Start_Annomate_Demo.bat`, `app/`, `notebooks/review_studio.py`) is **100% untouched**:

- **`static/index.html`, `static/styles.css`, and `static/app.js`** remain the single source of truth for the core UI.
- During a GitHub Pages build, **`scripts/build_pages_demo.py`** generates a static `_site/` bundle (git-ignored locally, deployed in CI via `.github/workflows/pages.yml`) that:
  1. Rewrites root-relative asset/guide URLs (`/styles.css`, `/assets/...`, `/guide?section=...`) to relative paths (`./styles.css`, `./assets/...`, `./guide/?section=...`) so the site works cleanly at `https://<user>.github.io/annomate/`.
  2. Injects **`web_demo/pages_runtime.js`** (which intercepts `/api/*` `fetch` calls in the browser), **`web_demo/pages_tour_and_studio.css`**, and **`web_demo/pages_tour_and_studio.js`** (which provides the opening **"Give me a Tour"** spotlight experience and the instant built-in Tab `02` Review Studio).
  3. Compiles all Markdown component guides in `docs/*.md` into a static, instant-switching Documentation Hub at `_site/guide/index.html`.
  4. Bundles `vendor/plotly.min.js`, the 3 sample alignment files from `sample_data/`, 300 `PUBLIC`-scope `DCLDE_2013` Right Whale Upcall metadata rows (`web_demo/data/dclde_2013_public_300.csv`), cached NOAA ETOPO 2022 bathymetry (`web_demo/data/etopo_sbnms.json`), and pre-rendered R `PAMpal`/`PAMscapes` plots (`web_demo/assets/pampal_*.png`).

---

## 2. Enabling GitHub Pages Once on GitHub

1. Push the repository to GitHub (`https://github.com/shannonrankin/annomate`).
2. On GitHub.com, open **Settings** → **Pages** (left sidebar).
3. Under **Build and deployment → Source**, select **`GitHub Actions`**.
4. Every push to `main` (or manual click on **Actions → Deploy GitHub Pages Web Demo → Run workflow**) builds `_site/` and publishes to **`https://shannonrankin.github.io/annomate/`** automatically!

---

## 3. Previewing the GitHub Pages Bundle Locally

```powershell
# Build static site into _site/
.\.venv\Scripts\python.exe scripts\build_pages_demo.py

# Serve _site/ locally on port 8090 to test in browser
.\.venv\Scripts\python.exe -m http.server 8090 --directory _site
```
Then open **http://127.0.0.1:8090** in your browser.

---

## 4. Instructions for Future AI & Developer Updates

*(Also codified in root [`AGENTS.md`](../AGENTS.md) so AI coding assistants follow them automatically.)*

- **Adding/Changing UI in `static/`:** Changes to `static/index.html`, `static/styles.css`, and `static/app.js` flow automatically into `_site/` when `scripts/build_pages_demo.py` runs.
- **Adding/Changing `/api/*` Endpoints:** Mirror any new or modified `/api/*` route in `web_demo/pages_runtime.js`.
- **Updating Review Studio (`notebooks/review_studio.py`):** Mirror user-facing enhancements in `web_demo/pages_tour_and_studio.js` (`mountInteractiveReviewStudio`). If R `PAMpal` plot styling changes, regenerate `web_demo/assets/pampal_*.png`.
- **Updating Guided Tour (`TOUR_STEPS`):** If any spotlighted section changes, update `TOUR_STEPS` in `web_demo/pages_tour_and_studio.js`.
- **Single Synthesized Call Policy:** Keep `/api/spectrogram` and the Tab `02` Spectrogram Inspector in `web_demo/` restricted strictly to the single synthesized Right Whale FM upcall (`computeSynthesizedSpectrogram`)—never bundle private GCS audio files.
- **Automated Verification:** `tests/test_annomate.py` (`test_github_pages_web_demo_build_and_sync`) automatically builds the site and checks DOM sync, guide compilation, and `PUBLIC`-only data invariants on every `pytest` run.
