"""
Build the self-contained static GitHub Pages Web Demo into `_site/`.

Reads directly from `static/`, `docs/`, `sample_data/`, and `web_demo/` so UI,
styles, documentation guides, and sample presets stay automatically synchronized
with the main Annomate platform on every commit to `main`.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import markdown as md_lib
import plotly as plotly_pkg

ROOT_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT_DIR / "static"
WEB_DEMO_DIR = ROOT_DIR / "web_demo"
SAMPLE_DATA_DIR = ROOT_DIR / "sample_data"
DOCS_DIR = ROOT_DIR / "docs"
DEFAULT_OUT_DIR = ROOT_DIR / "_site"

GUIDE_SECTIONS = [
    ("quickstart", "00 · Quick Start & Setup", "00_QUICKSTART_AND_OVERVIEW.md"),
    ("find", "01 · Find & Filter Data", "01_FIND_AND_FILTER_GUIDE.md"),
    ("review", "02 · Marimo Review Studio", "02_MARIMO_REVIEW_STUDIO_GUIDE.md"),
    ("export", "03 · Export Data & Audio", "03_EXPORT_STUDIO_GUIDE.md"),
    ("align", "04 · Add & Align Annotations", "04_ADD_AND_ALIGN_ANNOTATIONS_GUIDE.md"),
    ("schema", "NMFS Schema & Data Architecture", "ANNOTATION_DATA_GUIDE.md"),
    ("web_demo", "Web Demo & AI Sync Guide", "WEB_DEMO_MAINTENANCE.md"),
]


def _render_static_guide_hub() -> str:
    sections_payload: dict[str, dict[str, str]] = {}
    for slug, label, fname in GUIDE_SECTIONS:
        md_path = DOCS_DIR / fname
        if md_path.exists():
            md_text = md_path.read_text(encoding="utf-8")
            html_body = md_lib.markdown(md_text, extensions=["tables", "fenced_code"])
            sections_payload[slug] = {"label": label, "html": html_body}

    nav_links = "\n      ".join(
        f'<a class="nav-item" data-sec="{slug}" href="?section={slug}">{info["label"]}</a>'
        for slug, info in sections_payload.items()
    )
    sections_json = json.dumps(sections_payload)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Annomate · Component &amp; Schema Documentation Hub</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0; background: #050c17; color: #e2e8f0;
      font-family: 'Plus Jakarta Sans', sans-serif; line-height: 1.72;
    }}
    .topbar {{
      position: sticky; top: 0; z-index: 20; backdrop-filter: blur(16px);
      background: rgba(5, 12, 23, 0.88); border-bottom: 1px solid rgba(56,189,248,0.16);
      padding: 14px 32px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
    }}
    .brand {{ font-family: 'Instrument Sans', sans-serif; font-size: 19px; font-weight: 700; color: #f8fafc; }}
    .brand span {{ font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #22d3ee; margin-left: 10px; letter-spacing: 0.08em; }}
    .layout {{
      max-width: 1280px; margin: 0 auto; padding: 32px 28px 80px;
      display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 36px; align-items: start;
    }}
    .sidebar {{
      position: sticky; top: 82px; background: #0b1829; border: 1px solid rgba(56,189,248,0.18);
      border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 5px;
    }}
    .sidebar-title {{
      font-family: 'JetBrains Mono', monospace; font-size: 10.5px; color: #94a3b8;
      letter-spacing: 0.12em; text-transform: uppercase; padding: 6px 10px 8px;
    }}
    .nav-item {{
      padding: 9px 12px; border-radius: 9px; color: #cbd5e1; text-decoration: none;
      font-size: 13px; font-weight: 500; transition: all 0.15s ease; border: 1px solid transparent;
    }}
    .nav-item:hover {{ background: rgba(34,211,238,0.08); color: #f8fafc; }}
    .nav-item.active {{
      background: rgba(34,211,238,0.15); border-color: rgba(34,211,238,0.4);
      color: #22d3ee; font-weight: 600;
    }}
    .content-card {{
      background: #0a1525; border: 1px solid rgba(125,211,252,0.14); border-radius: 16px;
      padding: 34px 40px; box-shadow: 0 20px 44px -18px rgba(2,6,18,0.7);
    }}
    a {{ color: #22d3ee; text-decoration: none; }}
    a:hover {{ text-decoration: underline; }}
    h1, h2, h3 {{ font-family: 'Instrument Sans', sans-serif; color: #f8fafc; letter-spacing: -0.02em; }}
    h1 {{ font-size: 30px; margin-top: 0; }}
    h2 {{ font-size: 20px; margin-top: 34px; padding-bottom: 8px; border-bottom: 1px solid rgba(148,163,184,0.14); color: #38bdf8; }}
    code {{
      font-family: 'JetBrains Mono', monospace; font-size: 0.88em; background: rgba(15, 23, 42, 0.9);
      padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(56,189,248,0.18); color: #67e8f9;
    }}
    pre {{
      background: #040b15; border: 1px solid rgba(56,189,248,0.2); border-radius: 10px;
      padding: 14px 16px; overflow-x: auto;
    }}
    pre code {{ background: none; border: none; padding: 0; color: #a5f3fc; }}
    blockquote {{
      margin: 20px 0; padding: 14px 20px; background: rgba(34,211,238,0.08);
      border-left: 3px solid #22d3ee; border-radius: 0 10px 10px 0;
    }}
    table {{ width: 100%; border-collapse: collapse; margin: 20px 0; background: #07111f; border-radius: 10px; overflow: hidden; }}
    th, td {{ text-align: left; padding: 11px 15px; border-bottom: 1px solid rgba(148,163,184,0.14); font-size: 13.5px; }}
    th {{ background: #0f2036; color: #22d3ee; font-family: 'JetBrains Mono', monospace; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; }}
    hr {{ border: none; border-top: 1px solid rgba(148,163,184,0.14); margin: 30px 0; }}
    .btn {{
      padding: 7px 14px; border-radius: 8px; background: rgba(34,211,238,0.14);
      border: 1px solid rgba(34,211,238,0.4); color: #22d3ee; font-weight: 600; font-size: 12.5px; text-decoration: none;
    }}
    @media (max-width: 900px) {{ .layout {{ grid-template-columns: 1fr; }} .sidebar {{ position: static; }} }}
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand" style="display:flex; align-items:center; gap:10px;">
      <img src="../assets/annomate_tile_no_background.png" alt="annomate" style="width:34px; height:34px; object-fit:contain;" />
      annomate <span>DOCUMENTATION HUB</span>
    </div>
    <div style="display:flex; gap:10px; flex-wrap:wrap;">
      <a class="btn" href="../">← Back to Annomate Web Demo</a>
      <a class="btn" href="https://anndb-frontend-app-948464146942.us-east4.run.app/" target="_blank" rel="noopener">Interactive ERD ↗</a>
    </div>
  </header>
  <div class="layout">
    <nav class="sidebar" aria-label="Component Guides">
      <div class="sidebar-title">Component Guides</div>
      {nav_links}
    </nav>
    <article class="content-card" id="guideArticle"></article>
  </div>
  <script>
    const GUIDE_DATA = {sections_json};
    function renderSection() {{
      const params = new URLSearchParams(window.location.search);
      const sec = params.get("section") || "quickstart";
      const entry = GUIDE_DATA[sec] || GUIDE_DATA["quickstart"];
      document.getElementById("guideArticle").innerHTML = entry ? entry.html : "";
      document.querySelectorAll(".nav-item").forEach((el) => {{
        el.classList.toggle("active", el.dataset.sec === (GUIDE_DATA[sec] ? sec : "quickstart"));
      }});
    }}
    document.querySelectorAll(".nav-item").forEach((el) => {{
      el.addEventListener("click", (e) => {{
        e.preventDefault();
        const s = el.dataset.sec;
        history.pushState(null, "", `?section=${{s}}`);
        renderSection();
        window.scrollTo({{ top: 0, behavior: "smooth" }});
      }});
    }});
    window.addEventListener("popstate", renderSection);
    renderSection();
  </script>
</body>
</html>
"""


def build_pages_site(out_dir: Path = DEFAULT_OUT_DIR) -> Path:
    """Assemble the complete static GitHub Pages bundle at `out_dir`."""
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Copy core static UI assets (styles.css, app.js, assets/*)
    for item in STATIC_DIR.iterdir():
        if item.name == "index.html":
            continue
        dest = out_dir / item.name
        if item.is_dir():
            shutil.copytree(item, dest)
        else:
            shutil.copy2(item, dest)

    # 2. Bundle local Plotly.js so charts work reliably offline & without external CDN lag
    vendor_dir = out_dir / "vendor"
    vendor_dir.mkdir(parents=True, exist_ok=True)
    plotly_js = Path(plotly_pkg.__file__).resolve().parent / "package_data" / "plotly.min.js"
    shutil.copy2(plotly_js, vendor_dir / "plotly.min.js")

    # 3. Copy web_demo overlay runtime, tour, Review Studio, DCLDE_2013 sample, bathymetry & PAMpal plots
    web_out = out_dir / "web_demo"
    shutil.copytree(WEB_DEMO_DIR, web_out)

    # 4. Copy sample annotation tables (Raven Pro, Triton Logger, PAMGuard) into web_demo/samples/
    samples_out = web_out / "samples"
    samples_out.mkdir(parents=True, exist_ok=True)
    for sample_file in SAMPLE_DATA_DIR.iterdir():
        if sample_file.is_file():
            shutil.copy2(sample_file, samples_out / sample_file.name)

    # 5. Transform static/index.html -> relative paths + inject web_demo CSS & JS
    raw_html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    pages_html = (
        raw_html.replace('src="/vendor/plotly.min.js"', 'src="./vendor/plotly.min.js"')
        .replace(
            '<link rel="stylesheet" href="/styles.css" />',
            '<link rel="icon" type="image/png" href="./assets/annomate_tile_no_background.png" />\n'
            '  <link rel="stylesheet" href="./styles.css" />\n'
            '  <link rel="stylesheet" href="./web_demo/pages_tour_and_studio.css" />',
        )
        .replace('src="/assets/', 'src="./assets/')
        .replace('href="/guide?section=', 'href="./guide/?section=')
        .replace(
            '<script src="/app.js" defer></script>',
            '<script src="./web_demo/pages_runtime.js" defer></script>\n'
            '  <script src="./app.js" defer></script>\n'
            '  <script src="./web_demo/pages_tour_and_studio.js" defer></script>',
        )
    )
    (out_dir / "index.html").write_text(pages_html, encoding="utf-8")

    # 6. Build static Documentation Hub at guide/index.html
    guide_dir = out_dir / "guide"
    guide_dir.mkdir(parents=True, exist_ok=True)
    (guide_dir / "index.html").write_text(_render_static_guide_hub(), encoding="utf-8")

    # 7. Write .nojekyll so GitHub Pages serves all subdirectories verbatim
    (out_dir / ".nojekyll").write_text("", encoding="utf-8")
    return out_dir


if __name__ == "__main__":
    built = build_pages_site()
    print(f"Built static GitHub Pages Web Demo at: {built}")
