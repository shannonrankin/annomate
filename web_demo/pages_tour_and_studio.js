/* ==========================================================================
   annomate · GitHub Pages Interactive Tour & Built-In Review Studio
   ========================================================================== */

(function () {
  "use strict";

  const studioState = {
    sourceMode: "staged", // "staged" | "dclde" | "upload"
    uploadedRows: [],
    subsetMode: "random", // "random" | "all"
    sampleN: 120,
    stratifyBy: "none",
    seed: 42,
    activeSubset: [],
    selectedIds: new Set(),
    tableSearch: "",
    polarTz: "est",
  };

  function esc(v) {
    if (v === null || v === undefined) return "";
    return String(v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function median(nums) {
    if (!nums.length) return 0;
    const s = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function quantile(nums, q) {
    if (!nums.length) return 0;
    const s = [...nums].sort((a, b) => a - b);
    const pos = (s.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    return s[base + 1] !== undefined ? s[base] + rest * (s[base + 1] - s[base]) : s[base];
  }

  /* ------------------------------------------------------------------------
     1. Adapt Top Header & Tab 02 Shell for Static GitHub Pages Demo
     ------------------------------------------------------------------------ */
  function customizeHeaderForWebDemo() {
    const strip = document.querySelector(".telemetry-strip");
    if (strip && !document.getElementById("startTourHeaderBtn")) {
      const tourBtn = document.createElement("button");
      tourBtn.type = "button";
      tourBtn.id = "startTourHeaderBtn";
      tourBtn.className = "tour-trigger-pill";
      tourBtn.innerHTML = `<span>✦</span><span>Give me a Tour</span>`;
      tourBtn.addEventListener("click", () => startSpotlightTour(0));
      strip.insertBefore(tourBtn, strip.firstChild);
    }

    // Update Demo Mode pill label to make clear this is the live GitHub Pages Web Demo
    const demoBtn = document.getElementById("demoModeToggleBtn");
    const demoTxt = document.getElementById("demoStatusText");
    const dbTxt = document.getElementById("dbStatusText");
    if (demoBtn && demoTxt) {
      demoBtn.title = "Running interactive GitHub Pages Web Demo (DCLDE_2013 sample + synthesized call)";
      const obs = new MutationObserver(() => {
        if (demoTxt.textContent === "Demo Mode: ON") {
          demoTxt.textContent = "Web Demo · GitHub Pages";
        }
      });
      obs.observe(demoTxt, { childList: true, characterData: true, subtree: true });
    }
    if (dbTxt) {
      const dbObs = new MutationObserver(() => {
        if (dbTxt.textContent.includes("3 sites")) {
          dbTxt.textContent = "DCLDE_2013 · 300 calls · Public";
        }
      });
      dbObs.observe(dbTxt, { childList: true, characterData: true, subtree: true });
    }

    // Hide the localhost:2718 external tab link in Tab 02 since Review Studio runs right inside Tab 02
    const extLink = document.getElementById("openMarimoNewTabLink");
    if (extLink) {
      extLink.hidden = true;
    }
    const launchBtn = document.getElementById("launchMarimoStudioBtn");
    if (launchBtn) {
      launchBtn.textContent = "Refresh Active Dataset in Studio";
      launchBtn.addEventListener("click", (ev) => {
        ev.stopImmediatePropagation();
        studioState.sourceMode = "staged";
        const sel = document.getElementById("wsSourceSelect");
        if (sel) sel.value = "staged";
        recomputeSubsetAndRender();
      }, true);
    }
  }

  /* ------------------------------------------------------------------------
     2. Built-In Interactive Bioacoustic Review Studio (Tab 02)
     ------------------------------------------------------------------------ */
  function mountInteractiveReviewStudio() {
    const shell = document.getElementById("marimoFrameShell");
    if (!shell || document.getElementById("webReviewStudioRoot")) return;

    shell.style.height = "auto";
    shell.style.minHeight = "0";
    shell.style.background = "transparent";
    shell.style.border = "none";
    shell.innerHTML = `
      <div id="marimoPlaceholder" hidden><h3></h3></div>
      <iframe id="marimoIframe" title="Hidden stub" hidden></iframe>
      <div class="web-studio-wrap" id="webReviewStudioRoot">
        <!-- 1. Source & Reproducible Random Subsetting -->
        <div class="ws-card ws-callout-info" id="wsSubsettingCard">
          <div class="ws-section-head">
            <div>
              <span class="eyebrow-badge">REPRODUCIBLE RANDOM &amp; STRATIFIED SUBSETTING</span>
              <h3>Dataset Source &amp; Sampling Controls</h3>
              <p class="muted-sm">Large passive acoustic catalogs can contain thousands of detections. Subset reproducibly with a random seed or stratify by granularity, label, call type, or analyst.</p>
            </div>
            <label class="btn-subtle file-label" style="cursor:pointer;">
              <input type="file" id="wsCustomCsvInput" accept=".csv,.tsv" hidden />
              Upload Custom CSV
            </label>
          </div>
          <div class="ws-controls-row">
            <div class="field">
              <label for="wsSourceSelect">Dataset Source</label>
              <select id="wsSourceSelect">
                <option value="staged">Staged Results from Find &amp; Filter</option>
                <option value="dclde">Full DCLDE_2013 Public Sample (300 calls)</option>
              </select>
            </div>
            <div class="field">
              <label for="wsSamplingMode">Sampling Mode</label>
              <select id="wsSamplingMode">
                <option value="random" selected>Random Subset (Recommended)</option>
                <option value="all">All Loaded Rows</option>
              </select>
            </div>
            <div class="field">
              <label for="wsSampleN">Subset Size (<span id="wsSampleNVal">120</span> calls)</label>
              <input type="range" id="wsSampleN" min="15" max="300" step="5" value="120" />
            </div>
            <div class="field">
              <label for="wsStratify">Stratification</label>
              <select id="wsStratify">
                <option value="none">None (Uniform Random)</option>
                <option value="granularity_code">Granularity (granularity_code)</option>
                <option value="label_code">Verification Label (label_code)</option>
                <option value="call_type_code">Call Type (call_type_code)</option>
                <option value="analyst">Analyst (analyst)</option>
              </select>
            </div>
            <div class="field">
              <label for="wsRandomSeed">Random Seed</label>
              <input type="number" id="wsRandomSeed" value="42" min="1" max="99999" />
            </div>
          </div>
        </div>

        <!-- 2. KPI Strip -->
        <div class="ws-kpi-strip" id="wsKpiStrip"></div>

        <!-- 3. Exploratory Plotly & NOAA ETOPO Bathymetry Charts -->
        <div class="ws-card" id="wsExploratoryPlotsCard">
          <div class="ws-section-head">
            <div>
              <span class="eyebrow-badge">EXPLORATORY BIOACOUSTIC &amp; BATHYMETRIC VISUALIZATIONS</span>
              <h3>Diel Activity, Time–Frequency Space &amp; Hydrophone Bathymetry</h3>
            </div>
          </div>
          <div class="ws-plots-grid">
            <div class="ws-plot-box" id="wsPlotDiel"></div>
            <div class="ws-plot-box" id="wsPlotFreq"></div>
            <div class="ws-plot-box" id="wsPlotLabels"></div>
            <div class="ws-plot-box" id="wsPlotBathy"></div>
          </div>
        </div>

        <!-- 4. Authentic R PAMpal / PAMscapes Acoustic Analysis Suite -->
        <div class="ws-card" id="wsPampalCard">
          <div class="ws-section-head">
            <div>
              <span class="eyebrow-badge">NOAA SWFSC FOSSA SUITE · R PAMPAL / PAMSCAPES</span>
              <h3><code>plotDetectionBoxplot</code>, <code>plotAcousticScene</code> &amp; <code>plotPolarDetections</code></h3>
              <p class="muted-sm">Rendered on the <code>DCLDE_2013</code> Stellwagen Bank dataset, with dataset-aware Standard Time Zone selection for 24-hour polar diel detections.</p>
            </div>
            <div class="field" style="min-width:270px;">
              <label for="wsPolarTzSelect">Polar Plot Time Zone</label>
              <select id="wsPolarTzSelect">
                <option value="est" selected>Dataset Default · US Eastern Standard (UTC-05:00)</option>
                <option value="utc">UTC · Database Native (UTC+00:00)</option>
              </select>
            </div>
          </div>
          <div style="font-family:'JetBrains Mono',monospace; font-size:11.5px; color:#34d399; margin-bottom:6px;" id="wsPolarTzCaption">
            ✓ R PAMscapes / PAMpal · Polar Time Zone: US Eastern Standard · UTC-05:00 (NW Atlantic)
          </div>
          <div class="ws-pampal-grid">
            <div class="ws-pampal-item"><img src="./web_demo/assets/pampal_boxplot.png" alt="PAMpal plotDetectionBoxplot" /></div>
            <div class="ws-pampal-item"><img src="./web_demo/assets/pampal_scene.png" alt="PAMpal plotAcousticScene" /></div>
            <div class="ws-pampal-item"><img id="wsPolarImg" src="./web_demo/assets/pampal_polar_est.png" alt="PAMpal plotPolarDetections" /></div>
          </div>
        </div>

        <!-- 5. Interactive Call Review Table & Export Staging -->
        <div class="ws-card" id="wsReviewTableCard">
          <div class="ws-section-head">
            <div>
              <span class="eyebrow-badge">INTERACTIVE CALL TABLE &amp; EXPORT HANDOFF</span>
              <h3>Inspect Subset Rows &amp; Stage for Downstream Export</h3>
            </div>
            <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
              <input type="search" id="wsTableSearch" placeholder="Filter rows (e.g. 001500.aif)…" style="width:210px;" />
              <button class="btn-emerald" id="wsSaveSubsetBtn" type="button">Save Reviewed Subset to Export Studio →</button>
            </div>
          </div>
          <div class="data-table-scroll compact-scroll">
            <table class="data-table" id="wsReviewTable">
              <thead></thead>
              <tbody></tbody>
            </table>
          </div>
        </div>

        <!-- 6. Embedded Call Spectrogram & Single Synthesized Audio Inspector -->
        <div class="ws-card" id="wsSpectrogramCard">
          <div class="ws-section-head">
            <div>
              <span class="eyebrow-badge">INTERACTIVE STFT SPECTROGRAM &amp; AUDIO PLAYER</span>
              <h3>Embedded Call Spectrogram &amp; Audio Inspector</h3>
            </div>
          </div>

          <div class="ws-synth-notice">
            <div>
              <span class="ws-synth-badge">★ SINGLE SYNTHESIZED REFERENCE CALL</span>
              <span style="margin-left:8px;">In this public GitHub Pages web demo, spectrogram &amp; audio inspection uses the single calibrated <strong>Right Whale Concave FM Upcall (65–215 Hz)</strong> reference signal. Run Annomate locally with <code class="gcloud-highlight">gcloud auth login</code> to stream private <code>gs://</code> hydrophone recordings.</span>
            </div>
            <audio id="wsAudioPlayer" controls style="height:36px;"></audio>
          </div>

          <div class="ws-controls-row" style="margin-bottom:14px;">
            <div class="field ws-field-wide">
              <label for="wsFocalCallSelect">Focal Call to Inspect</label>
              <select id="wsFocalCallSelect">
                <option value="synthetic" selected>★ SYNTHETIC REFERENCE CALL (Calibrated Right Whale FM Upcall)</option>
              </select>
            </div>
            <div class="field">
              <label for="wsSpecNfft">FFT Window (NFFT)</label>
              <select id="wsSpecNfft">
                <option value="128">128 pts (High Time Res)</option>
                <option value="256" selected>256 pts (Balanced)</option>
                <option value="512">512 pts (High Freq Res)</option>
                <option value="1024">1024 pts (Ultra Narrowband)</option>
              </select>
            </div>
            <div class="field">
              <label for="wsSpecOverlap">Overlap (<span id="wsSpecOverlapVal">85</span>%)</label>
              <input type="range" id="wsSpecOverlap" min="50" max="92" step="3" value="85" />
            </div>
            <div class="field">
              <label for="wsSpecWindow">Window Function</label>
              <select id="wsSpecWindow">
                <option value="hann" selected>Hann</option>
                <option value="hamming">Hamming</option>
                <option value="blackman">Blackman</option>
                <option value="kaiser">Kaiser (β≈8)</option>
              </select>
            </div>
            <div class="field">
              <label for="wsSpecPad">Context Padding (±<span id="wsSpecPadVal">2.5</span>s)</label>
              <input type="range" id="wsSpecPad" min="1.0" max="6.0" step="0.5" value="2.5" />
            </div>
            <div class="field">
              <label for="wsSpecFmax">Max Freq (<span id="wsSpecFmaxVal">500</span> Hz)</label>
              <input type="range" id="wsSpecFmax" min="250" max="1000" step="50" value="500" />
            </div>
            <div class="field">
              <label for="wsSpecDb">Dynamic Range (<span id="wsSpecDbVal">55</span> dB)</label>
              <input type="range" id="wsSpecDb" min="30" max="80" step="5" value="55" />
            </div>
            <div class="field">
              <label for="wsSpecCmap">Colormap</label>
              <select id="wsSpecCmap">
                <option value="Magma" selected>Magma</option>
                <option value="Viridis">Viridis</option>
                <option value="Cividis">Cividis</option>
                <option value="Inferno">Inferno</option>
                <option value="YlGnBu">Oceanic</option>
              </select>
            </div>
          </div>

          <div id="wsSpecPlotBox" class="spec-plot-box" style="min-height:470px;"></div>
        </div>

        <!-- 7. Embedded Bioacoustics Data Explorer Chatbot -->
        <div class="ws-card" id="wsChatbotCard">
          <div class="ws-section-head" style="margin-bottom:8px;">
            <div>
              <span class="eyebrow-badge">CONVERSATIONAL SUBSET EXPLORATION</span>
              <h3>Embedded Bioacoustics Data Explorer Chatbot</h3>
              <p class="muted-sm">Ask quantitative questions about your active subset's frequency bounds, call durations, diel peak calling hours, or cloud audio coverage.</p>
            </div>
          </div>
          <div class="preset-chips-wrap" style="margin-bottom:8px;">
            <span class="chips-label">Starter prompts:</span>
            <button class="chip ws-chat-chip" type="button" data-q="Summarize the frequency profile and bandwidth of this subset">Frequency &amp; Bandwidth Profile</button>
            <button class="chip ws-chat-chip" type="button" data-q="What are the peak diel calling hours in UTC and EST?">Peak Diel Calling Hours</button>
            <button class="chip ws-chat-chip" type="button" data-q="Show call duration statistics and 90th percentile">Call Duration Statistics</button>
            <button class="chip ws-chat-chip" type="button" data-q="How many distinct cloud audio files cover this subset?">Cloud Audio Coverage</button>
          </div>
          <div class="ws-chat-log" id="wsChatLog">
            <div class="ws-chat-msg bot">
              <strong>Annomate Bioacoustics Assistant:</strong> Ready to analyze your active subset! Click a starter prompt above or type a question below (e.g., <em>"What is the median frequency range?"</em> or <em>"When do calls peak?"</em>).
            </div>
          </div>
          <form class="ws-chat-input-row" id="wsChatForm">
            <input type="text" id="wsChatInput" placeholder="Ask a question about your active bioacoustic subset…" />
            <button class="btn-primary-sm" type="submit">Ask Assistant →</button>
          </form>
        </div>
      </div>
    `;

    bindStudioEvents();
  }

  function getFullStudioRows() {
    const store = window.AnnomatePagesDemo.getStore();
    if (studioState.sourceMode === "upload" && studioState.uploadedRows.length) {
      return studioState.uploadedRows;
    }
    if (studioState.sourceMode === "staged" && store.lastQueryRows.length) {
      return store.lastQueryRows;
    }
    return store.rows;
  }

  function recomputeSubsetAndRender() {
    const full = getFullStudioRows();
    const slider = document.getElementById("wsSampleN");
    if (slider) {
      slider.max = String(Math.max(15, full.length));
      if (studioState.sampleN > full.length) {
        studioState.sampleN = full.length;
        slider.value = String(studioState.sampleN);
      }
      document.getElementById("wsSampleNVal").textContent = String(studioState.sampleN);
    }

    let sub = [...full];
    if (studioState.subsetMode === "random" && studioState.sampleN < full.length) {
      const rand = window.AnnomatePagesDemo.mulberry32(studioState.seed || 42);
      const targetK = studioState.sampleN;
      const strat = studioState.stratifyBy;

      if (strat !== "none" && full.some((r) => r[strat] !== undefined)) {
        const groups = new Map();
        full.forEach((r) => {
          const k = String(r[strat] ?? "NA");
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(r);
        });
        sub = [];
        groups.forEach((arr) => {
          const take = Math.max(1, Math.round((arr.length / full.length) * targetK));
          const shuffled = [...arr].sort(() => rand() - 0.5);
          sub.push(...shuffled.slice(0, take));
        });
        sub = sub.slice(0, targetK);
      } else {
        sub = [...full].sort(() => rand() - 0.5).slice(0, targetK);
      }
      sub.sort((a, b) => String(a.start_time_utc || "").localeCompare(String(b.start_time_utc || "")));
    }

    studioState.activeSubset = sub;
    renderStudioKpis(sub, full.length);
    renderStudioPlotlyCharts(sub);
    renderStudioTable(sub);
  }

  function renderStudioKpis(sub, totalCount) {
    const kpi = document.getElementById("wsKpiStrip");
    if (!kpi) return;
    const nYes = sub.filter((r) => r.label_code === "YES").length;
    const durs = sub.map((r) => Number(r.duration_secs)).filter((n) => !Number.isNaN(n));
    const fmins = sub.map((r) => Number(r.freq_min_hz)).filter((n) => !Number.isNaN(n));
    const fmaxs = sub.map((r) => Number(r.freq_max_hz)).filter((n) => !Number.isNaN(n));
    const nAudio = sub.filter((r) => Boolean(r.obj_gsuri)).length;
    const freqSpan = fmins.length && fmaxs.length ? `${Math.round(Math.min(...fmins))}–${Math.round(Math.max(...fmaxs))} Hz` : "—";

    kpi.innerHTML = `
      <div class="ws-kpi-box"><div class="ws-kpi-lbl">Active Subset</div><div class="ws-kpi-val">${sub.length.toLocaleString()} <span style="font-size:12px;color:var(--text-muted)">/ ${totalCount}</span></div></div>
      <div class="ws-kpi-box"><div class="ws-kpi-lbl">Verified Positive (YES)</div><div class="ws-kpi-val" style="color:var(--accent-emerald)">${nYes.toLocaleString()}</div></div>
      <div class="ws-kpi-box"><div class="ws-kpi-lbl">Median Call Duration</div><div class="ws-kpi-val">${durs.length ? median(durs).toFixed(2) + "s" : "—"}</div></div>
      <div class="ws-kpi-box"><div class="ws-kpi-lbl">Frequency Envelope</div><div class="ws-kpi-val" style="color:var(--accent-cyan)">${freqSpan}</div></div>
      <div class="ws-kpi-box"><div class="ws-kpi-lbl">Linked Cloud Audio URIs</div><div class="ws-kpi-val">${nAudio.toLocaleString()}</div></div>
    `;
  }

  function renderStudioPlotlyCharts(sub) {
    if (!window.Plotly) return;
    const baseLayout = {
      paper_bgcolor: "#0b192b",
      plot_bgcolor: "#07111f",
      font: { family: "Plus Jakarta Sans, sans-serif", color: "#e2e8f0", size: 11.5 },
      height: 330,
      margin: { l: 52, r: 22, t: 46, b: 44 },
    };
    const cfg = { responsive: true, displayModeBar: false };

    // 1. Diel UTC Hour x Date Heatmap
    const dielCounts = new Map();
    const datesSet = new Set();
    sub.forEach((r) => {
      if (!r.start_time_utc) return;
      const d = String(r.start_time_utc).slice(0, 10);
      const h = parseInt(String(r.start_time_utc).slice(11, 13), 10);
      if (Number.isNaN(h)) return;
      datesSet.add(d);
      const key = `${d}|${h}`;
      dielCounts.set(key, (dielCounts.get(key) || 0) + 1);
    });
    const dates = Array.from(datesSet).sort();
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const zDiel = hours.map((h) => dates.map((d) => dielCounts.get(`${d}|${h}`) || 0));
    window.Plotly.react(
      "wsPlotDiel",
      [
        {
          type: "heatmap",
          x: dates,
          y: hours,
          z: zDiel,
          colorscale: [
            [0, "#07111f"],
            [0.25, "#0d4a6b"],
            [0.6, "#14b8a6"],
            [1, "#a7f3d0"],
          ],
          colorbar: { title: "Calls", thickness: 11 },
          hovertemplate: "UTC Date: %{x}<br>Hour: %{y}:00 UTC<br>Calls: %{z}<extra></extra>",
        },
      ],
      {
        ...baseLayout,
        title: "Diel & Daily Call Density (UTC Hour × Date)",
        xaxis: { title: "UTC Date", gridcolor: "rgba(148,163,184,0.1)" },
        yaxis: { title: "Hour of Day (UTC)", dtick: 4, gridcolor: "rgba(148,163,184,0.1)" },
      },
      cfg
    );

    // 2. Duration vs. Center Frequency Scatter
    const durX = [];
    const cfY = [];
    const bwSize = [];
    const hoverTxt = [];
    sub.forEach((r) => {
      if (r.duration_secs == null || r.freq_min_hz == null || r.freq_max_hz == null) return;
      const cf = (Number(r.freq_min_hz) + Number(r.freq_max_hz)) / 2;
      const bw = Math.max(10, Number(r.freq_max_hz) - Number(r.freq_min_hz));
      durX.push(Number(r.duration_secs));
      cfY.push(Number(cf.toFixed(1)));
      bwSize.push(Math.min(22, Math.max(7, bw / 14)));
      hoverTxt.push(`#${r.annotation_id} · ${r.call_type_code} [${r.label_code}]<br>${Number(r.freq_min_hz).toFixed(0)}–${Number(r.freq_max_hz).toFixed(0)} Hz`);
    });
    window.Plotly.react(
      "wsPlotFreq",
      [
        {
          type: "scatter",
          mode: "markers",
          x: durX,
          y: cfY,
          text: hoverTxt,
          marker: { size: bwSize, color: "#34d399", opacity: 0.78, line: { color: "#052e2b", width: 1 } },
          hovertemplate: "%{text}<br>Duration: %{x:.2f}s · Center: %{y:.1f} Hz<extra></extra>",
        },
      ],
      {
        ...baseLayout,
        title: "Call Duration vs. Center Frequency & Bandwidth",
        xaxis: { title: "Call Duration (s)", gridcolor: "rgba(148,163,184,0.12)" },
        yaxis: { title: "Center Frequency (Hz)", gridcolor: "rgba(148,163,184,0.12)" },
      },
      cfg
    );

    // 3. Call Type & Verification Label Bar
    const byType = new Map();
    sub.forEach((r) => {
      const k = `${r.call_type_code || "RW_UPCALL"} (${r.label_code || "YES"})`;
      byType.set(k, (byType.get(k) || 0) + 1);
    });
    window.Plotly.react(
      "wsPlotLabels",
      [
        {
          type: "bar",
          x: Array.from(byType.keys()),
          y: Array.from(byType.values()),
          marker: { color: "#22d3ee" },
          hovertemplate: "%{x}: %{y} calls<extra></extra>",
        },
      ],
      {
        ...baseLayout,
        title: "Annotations by Call Type & Verification Label",
        xaxis: { title: "Call Type · Label", gridcolor: "rgba(148,163,184,0.1)" },
        yaxis: { title: "Annotations", gridcolor: "rgba(148,163,184,0.12)" },
      },
      cfg
    );

    // 4. Hydrophone Coordinates on Real NOAA ETOPO 2022 Bathymetry/Topography
    const bathy = window.AnnomatePagesDemo.getStore().bathy;
    if (bathy) {
      const storeRows = window.AnnomatePagesDemo.getStore().rows;
      const latVal = Number((sub[0] && sub[0].latitude) ?? (storeRows[0] && storeRows[0].latitude) ?? 42.2051);
      const lonVal = Number((sub[0] && sub[0].longitude) ?? (storeRows[0] && storeRows[0].longitude) ?? -70.418);
      const depCode = (sub[0] && sub[0].deployment_code) || "NEFSC_SBNMS_200903_NOPP6_CH1";

      window.Plotly.react(
        "wsPlotBathy",
        [
          {
            type: "heatmap",
            x: bathy.lons,
            y: bathy.lats,
            z: bathy.z,
            zsmooth: "best",
            zmin: -260,
            zmax: 80,
            colorscale: [
              [0.0, "#031226"],
              [0.32, "#0a2c56"],
              [0.58, "#165388"],
              [0.74, "#2b7bb0"],
              [0.764, "#5da9cf"],
              [0.768, "#3a5a40"],
              [0.88, "#58724e"],
              [1.0, "#c2bfa8"],
            ],
            colorbar: { title: "Elev (m)", thickness: 11 },
            hovertemplate: "Lon: %{x:.3f}°<br>Lat: %{y:.3f}°<br>Depth/Elev: %{z:.0f} m<extra></extra>",
          },
          {
            type: "scatter",
            mode: "markers+text",
            x: [lonVal],
            y: [latVal],
            text: [depCode],
            textposition: "top center",
            textfont: { color: "#fef08a", size: 11, family: "JetBrains Mono, monospace" },
            marker: { size: 16, color: "#facc15", symbol: "diamond", line: { color: "#07111f", width: 2.4 } },
            hovertemplate: `<b>${esc(depCode)}</b><br>Lat: %{y:.4f}°N · Lon: %{x:.4f}°E<br>Active Subset: ${sub.length} calls<extra></extra>`,
          },
        ],
        {
          ...baseLayout,
          title: `Hydrophone Coordinates on ${bathy.source}`,
          showlegend: false,
          xaxis: { title: "Longitude (°E)", showgrid: false, zeroline: false },
          yaxis: { title: "Latitude (°N)", showgrid: false, zeroline: false },
        },
        cfg
      );
    }
  }

  function renderStudioTable(sub) {
    const thead = document.querySelector("#wsReviewTable thead");
    const tbody = document.querySelector("#wsReviewTable tbody");
    if (!thead || !tbody) return;

    const q = studioState.tableSearch.toLowerCase().trim();
    const filtered = q
      ? sub.filter((r) => Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)))
      : sub;

    const cols = [
      "annotation_id",
      "call_type_code",
      "label_code",
      "granularity_code",
      "start_time_utc",
      "duration_secs",
      "freq_min_hz",
      "freq_max_hz",
      "audio_file_name",
    ];
    thead.innerHTML = `<tr><th>Select</th>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>`;
    tbody.innerHTML = filtered
      .slice(0, 80)
      .map((r) => {
        const checked = studioState.selectedIds.has(r.annotation_id) ? "checked" : "";
        return `<tr>
          <td><input type="checkbox" class="ws-row-check" data-id="${r.annotation_id}" ${checked} /></td>
          ${cols
            .map((c) => {
              const v = r[c];
              if (c === "label_code") return `<td><span class="badge-pill badge-yes">${esc(v || "YES")}</span></td>`;
              if (c === "freq_min_hz" || c === "freq_max_hz") return `<td class="mono">${v != null ? Number(v).toFixed(1) : "—"}</td>`;
              return `<td>${esc(v ?? "—")}</td>`;
            })
            .join("")}
        </tr>`;
      })
      .join("");
  }

  function renderStudioSpectrogram() {
    const plotBox = document.getElementById("wsSpecPlotBox");
    if (!plotBox || !window.Plotly) return;

    const nfft = Number(document.getElementById("wsSpecNfft").value || 256);
    const overlap = Number(document.getElementById("wsSpecOverlap").value || 85);
    const winType = document.getElementById("wsSpecWindow").value || "hann";
    const padSec = Number(document.getElementById("wsSpecPad").value || 2.5);
    const fmax = Number(document.getElementById("wsSpecFmax").value || 500);
    const dbRange = Number(document.getElementById("wsSpecDb").value || 55);
    const cmapName = document.getElementById("wsSpecCmap").value || "Magma";

    document.getElementById("wsSpecOverlapVal").textContent = String(overlap);
    document.getElementById("wsSpecPadVal").textContent = padSec.toFixed(1);
    document.getElementById("wsSpecFmaxVal").textContent = String(fmax);
    document.getElementById("wsSpecDbVal").textContent = String(dbRange);

    const spec = window.AnnomatePagesDemo.computeSynthesizedSpectrogram({
      nfft,
      overlap_pct: overlap,
      window_type: winType,
      padding_sec: padSec,
      fmax_hz: fmax,
      db_range: dbRange,
    });

    const audioEl = document.getElementById("wsAudioPlayer");
    if (audioEl) {
      audioEl.src = `data:audio/wav;base64,${spec.audio_wav_b64}`;
    }

    const scales = {
      Magma: [[0, "#040714"], [0.22, "#221149"], [0.48, "#6f1d63"], [0.72, "#ca3e4b"], [0.9, "#f89540"], [1, "#fcfdbf"]],
      Inferno: [[0, "#030510"], [0.28, "#380962"], [0.58, "#932667"], [0.82, "#f1605d"], [1, "#fcffa4"]],
      YlGnBu: [[0, "#040b18"], [0.25, "#0a2e4d"], [0.52, "#0d6e82"], [0.78, "#22d3ee"], [1, "#ecfeff"]],
    };
    const resolvedScale = scales[cmapName] || cmapName;

    window.Plotly.react(
      plotBox,
      [
        {
          type: "heatmap",
          x: spec.times_s,
          y: spec.freqs_hz,
          z: spec.power_db,
          zmin: spec.z_min_db,
          zmax: spec.z_max_db,
          colorscale: resolvedScale,
          colorbar: { title: "PSD (dB)", len: 0.68, y: 0.66, thickness: 13 },
          xaxis: "x",
          yaxis: "y",
          hovertemplate: "Time: %{x:.3f}s<br>Freq: %{y:.1f} Hz<br>Power: %{z:.1f} dB<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          x: spec.waveform.t,
          y: spec.waveform.y,
          line: { color: "#facc15", width: 1.15 },
          xaxis: "x2",
          yaxis: "y2",
          hovertemplate: "Time: %{x:.3f}s<br>Amp: %{y:.3f}<extra></extra>",
        },
      ],
      {
        paper_bgcolor: "#0b192b",
        plot_bgcolor: "#07111f",
        font: { family: "Plus Jakarta Sans, sans-serif", color: "#e2e8f0", size: 11.5 },
        height: 485,
        margin: { l: 58, r: 28, t: 46, b: 56 },
        title: "SYNTHETIC REFERENCE CALL · Calibrated Right Whale FM Upcall (No Annotation ID · Demo Signal)",
        showlegend: false,
        xaxis: { anchor: "y", showticklabels: false, gridcolor: "rgba(148,163,184,0.1)" },
        yaxis: { title: "Frequency (Hz)", domain: [0.31, 1.0], gridcolor: "rgba(148,163,184,0.1)" },
        xaxis2: { anchor: "y2", matches: "x", title: "Window Time Offset (seconds)", gridcolor: "rgba(148,163,184,0.1)" },
        yaxis2: { title: "Norm. Amp", domain: [0.0, 0.23], gridcolor: "rgba(148,163,184,0.1)" },
        shapes: [
          {
            type: "rect",
            xref: "x",
            yref: "y",
            x0: spec.call_box.t0,
            x1: spec.call_box.t1,
            y0: spec.call_box.f0,
            y1: Math.min(spec.call_box.f1, fmax),
            line: { color: "#facc15", width: 2.3, dash: "dash" },
            fillcolor: "rgba(250, 204, 21, 0.08)",
          },
        ],
      },
      { responsive: true, displayModeBar: true }
    );
  }

  function answerSubsetQuestion(question) {
    const sub = studioState.activeSubset;
    if (!sub.length) return "No rows are currently in the active subset.";
    const q = question.toLowerCase();

    const fmins = sub.map((r) => Number(r.freq_min_hz)).filter((n) => !Number.isNaN(n));
    const fmaxs = sub.map((r) => Number(r.freq_max_hz)).filter((n) => !Number.isNaN(n));
    const bws = sub
      .filter((r) => r.freq_min_hz != null && r.freq_max_hz != null)
      .map((r) => Number(r.freq_max_hz) - Number(r.freq_min_hz));
    const durs = sub.map((r) => Number(r.duration_secs)).filter((n) => !Number.isNaN(n));

    if (/freq|hz|band|pitch/.test(q) && fmins.length) {
      return `<strong>Frequency &amp; Bandwidth Profile (${sub.length} calls):</strong><br/>• Low Frequency (<code>freq_min_hz</code>): median <strong>${median(fmins).toFixed(1)} Hz</strong> (range ${Math.min(...fmins).toFixed(1)}–${Math.max(...fmins).toFixed(1)} Hz)<br/>• High Frequency (<code>freq_max_hz</code>): median <strong>${median(fmaxs).toFixed(1)} Hz</strong> (range ${Math.min(...fmaxs).toFixed(1)}–${Math.max(...fmaxs).toFixed(1)} Hz)<br/>• Bandwidth: median <strong>${median(bws).toFixed(1)} Hz</strong> (IQR ${quantile(bws, 0.25).toFixed(1)}–${quantile(bws, 0.75).toFixed(1)} Hz)`;
    }
    if (/dur|long|short|percentile/.test(q) && durs.length) {
      return `<strong>Call Duration Summary (${durs.length} calls):</strong><br/>• Median duration: <strong>${median(durs).toFixed(2)} s</strong><br/>• Range: <code>${Math.min(...durs).toFixed(2)} s</code> to <code>${Math.max(...durs).toFixed(2)} s</code> (90th percentile: <strong>${quantile(durs, 0.9).toFixed(2)} s</strong>)`;
    }
    if (/hour|diel|peak|when|est|utc|time/.test(q)) {
      const hrMap = new Map();
      sub.forEach((r) => {
        const h = parseInt(String(r.start_time_utc || "").slice(11, 13), 10);
        if (!Number.isNaN(h)) hrMap.set(h, (hrMap.get(h) || 0) + 1);
      });
      const top = Array.from(hrMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const fmtTop = top
        .map(([h, c]) => {
          const estH = (h - 5 + 24) % 24;
          return `<strong>${String(h).padStart(2, "0")}:00 UTC</strong> / ${String(estH).padStart(2, "0")}:00 EST (${c} calls)`;
        })
        .join(", ");
      return `<strong>Diel Calling Activity (${sub.length} calls):</strong><br/>• Span: <code>${esc(sub[0].start_time_utc)}</code> → <code>${esc(sub[sub.length - 1].start_time_utc)}</code><br/>• Peak hours: ${fmtTop}`;
    }
    const files = new Set(sub.map((r) => r.audio_file_name || r.obj_gsuri).filter(Boolean));
    return `<strong>Subset Overview &amp; Cloud Audio Coverage:</strong><br/>• Active subset: <strong>${sub.length}</strong> <code>PUBLIC</code> detections across <strong>${files.size}</strong> 15-minute <code>.aif</code> archive containers in <code>gs://nefsc-1/...</code><br/>• Median call band: <strong>${fmins.length ? median(fmins).toFixed(0) : "—"}–${fmaxs.length ? median(fmaxs).toFixed(0) : "—"} Hz</strong> · Median duration: <strong>${durs.length ? median(durs).toFixed(2) : "—"} s</strong>`;
  }

  function bindStudioEvents() {
    document.getElementById("wsSourceSelect").addEventListener("change", (e) => {
      studioState.sourceMode = e.target.value;
      recomputeSubsetAndRender();
    });
    document.getElementById("wsSamplingMode").addEventListener("change", (e) => {
      studioState.subsetMode = e.target.value;
      recomputeSubsetAndRender();
    });
    document.getElementById("wsSampleN").addEventListener("input", (e) => {
      studioState.sampleN = Number(e.target.value);
      document.getElementById("wsSampleNVal").textContent = String(studioState.sampleN);
      recomputeSubsetAndRender();
    });
    document.getElementById("wsStratify").addEventListener("change", (e) => {
      studioState.stratifyBy = e.target.value;
      recomputeSubsetAndRender();
    });
    document.getElementById("wsRandomSeed").addEventListener("change", (e) => {
      studioState.seed = Number(e.target.value) || 42;
      recomputeSubsetAndRender();
    });

    document.getElementById("wsCustomCsvInput").addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const parsed = window.AnnomatePagesDemo.parseDelimitedText(await f.text(), /\.tsv$/i.test(f.name));
      studioState.uploadedRows = parsed.rows;
      studioState.sourceMode = "upload";
      const srcSel = document.getElementById("wsSourceSelect");
      if (!srcSel.querySelector("option[value='upload']")) {
        srcSel.insertAdjacentHTML("beforeend", `<option value="upload">Uploaded CSV (${esc(f.name)})</option>`);
      }
      srcSel.value = "upload";
      recomputeSubsetAndRender();
    });

    // Polar Plot Time Zone toggle (EST vs UTC)
    document.getElementById("wsPolarTzSelect").addEventListener("change", (e) => {
      const mode = e.target.value;
      const img = document.getElementById("wsPolarImg");
      const cap = document.getElementById("wsPolarTzCaption");
      if (mode === "utc") {
        img.src = "./web_demo/assets/pampal_polar_utc.png";
        cap.textContent = "✓ R PAMscapes / PAMpal · Polar Time Zone: UTC · UTC+00:00 (Database Native)";
      } else {
        img.src = "./web_demo/assets/pampal_polar_est.png";
        cap.textContent = "✓ R PAMscapes / PAMpal · Polar Time Zone: US Eastern Standard · UTC-05:00 (NW Atlantic)";
      }
    });

    // Review table search & checkbox selection
    document.getElementById("wsTableSearch").addEventListener("input", (e) => {
      studioState.tableSearch = e.target.value;
      renderStudioTable(studioState.activeSubset);
    });
    document.getElementById("wsReviewTable").addEventListener("change", (e) => {
      const cb = e.target.closest(".ws-row-check");
      if (!cb) return;
      const id = Number(cb.dataset.id);
      if (cb.checked) studioState.selectedIds.add(id);
      else studioState.selectedIds.delete(id);
    });

    document.getElementById("wsSaveSubsetBtn").addEventListener("click", () => {
      const chosen = studioState.selectedIds.size
        ? studioState.activeSubset.filter((r) => studioState.selectedIds.has(r.annotation_id))
        : studioState.activeSubset;
      window.AnnomatePagesDemo.saveReviewedSubset(chosen);
      if (typeof window.toast === "function") {
        window.toast(`Saved ${chosen.length} reviewed rows to Export Studio!`);
      }
    });

    // Spectrogram reactive controls
    ["wsSpecNfft", "wsSpecOverlap", "wsSpecWindow", "wsSpecPad", "wsSpecFmax", "wsSpecDb", "wsSpecCmap"].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener("input", renderStudioSpectrogram);
      el.addEventListener("change", renderStudioSpectrogram);
    });

    // Chatbot
    const appendChat = (qText) => {
      const log = document.getElementById("wsChatLog");
      log.insertAdjacentHTML("beforeend", `<div class="ws-chat-msg user">${esc(qText)}</div>`);
      const ans = answerSubsetQuestion(qText);
      log.insertAdjacentHTML("beforeend", `<div class="ws-chat-msg bot">${ans}</div>`);
      log.scrollTop = log.scrollHeight;
    };
    document.querySelectorAll(".ws-chat-chip").forEach((chip) => {
      chip.addEventListener("click", () => appendChat(chip.dataset.q));
    });
    document.getElementById("wsChatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("wsChatInput");
      const val = inp.value.trim();
      if (!val) return;
      inp.value = "";
      appendChat(val);
    });

    // Keep synced when Find & Filter runs a new query or stages review
    document.addEventListener("annomate:queryUpdated", () => {
      if (studioState.sourceMode === "staged") recomputeSubsetAndRender();
    });
    document.addEventListener("annomate:stageReview", () => {
      studioState.sourceMode = "staged";
      document.getElementById("wsSourceSelect").value = "staged";
      recomputeSubsetAndRender();
      setTimeout(() => {
        window.dispatchEvent(new Event("resize"));
        renderStudioSpectrogram();
      }, 80);
    });

    // Resize Plotly charts cleanly when switching to Tab 02
    document.querySelector(".module-tab[data-tab='review']")?.addEventListener("click", () => {
      setTimeout(() => {
        recomputeSubsetAndRender();
        renderStudioSpectrogram();
        window.dispatchEvent(new Event("resize"));
      }, 60);
    });
  }

  /* ------------------------------------------------------------------------
     3. "Give me a Tour" Welcome Modal + 8-Step Spotlight Coachmarks
     ------------------------------------------------------------------------ */
  const TOUR_STEPS = [
    {
      tab: "find",
      selector: ".top-shell",
      title: "Welcome to Annomate's 4-Module Workspace",
      body: "The top navigation bar connects all four bioacoustic workflows—Find & Filter, Review Studio, Export Studio, and Add & Align—alongside instant links to Component Guides and the NMFS Database ERD.",
    },
    {
      tab: "find",
      selector: "#panel-find .panel-card:first-child",
      title: "01 · Describe Bioacoustic Data by Voice or Text",
      body: "Type or speak what you need in plain English, pick a curated example chip, or expand 'Select Relational Metadata Scope' & 'Structured Filter Refinements' (hover over Granularity options for definitions).",
    },
    {
      tab: "find",
      selector: ".sql-studio-card",
      title: "Live-Updating Copy-Ready PostgreSQL",
      body: "As you adjust prompts or filters above, Annomate automatically composes a GiST-indexed PostgreSQL query ready to copy into R or Python—and previews matched DCLDE_2013 rows right below.",
    },
    {
      tab: "review",
      selector: "#wsSubsettingCard",
      title: "02 · Reproducible Random & Stratified Subsetting",
      body: "Inside the Review Studio, subset large call catalogs using a reproducible Random Seed and optional stratification (by Granularity, Verification Label, Call Type, or Analyst).",
    },
    {
      tab: "review",
      selector: "#wsPampalCard",
      title: "Bathymetry & R PAMpal / PAMscapes Suite",
      body: "Explore interactive diel/frequency charts, hydrophone coordinates overlaid on NOAA ETOPO 2022 bathymetry, and R PAMpal plots—complete with an EST vs. UTC Time Zone switcher on the Polar Plot.",
    },
    {
      tab: "review",
      selector: "#wsSpectrogramCard",
      title: "Live-Tunable Call Spectrogram & Audio",
      body: "Adjust NFFT, Overlap %, Window Function, Context Padding, Max Hz, Dynamic Range, and Colormap in real time—and press Play (▶) to hear the calibrated synthesized Right Whale FM upcall!",
    },
    {
      tab: "export",
      selector: "#panel-export .export-grid",
      title: "03 · Export Enriched Metadata & Cloud Audio URIs",
      body: "Package your query results or reviewed subset with Makara deployment/taxonomy metadata and guaranteed gs:// audio paths into CSV, Raven Pro (.txt), JSONL ML manifests, or a gcloud fetch script.",
    },
    {
      tab: "align",
      selector: "#panel-align",
      title: "04 · Standardize & Validate External Annotations",
      body: "Drop in Raven Pro, Triton Logger, PAMGuard, or custom CSVs (we pre-loaded a Raven sample here!), map columns & controlled codes to core.annotations, validate every row, and test a safe simulated DB commit.",
      onEnter: async () => {
        const sampleBtn = document.querySelector("[data-sample='raven_pro']");
        if (sampleBtn && !document.querySelector("#columnMapperContainer select")) {
          sampleBtn.click();
        }
      },
    },
  ];

  let activeTourIdx = -1;
  let ringEl = null;
  let popEl = null;

  function showWelcomeModal() {
    if (document.getElementById("annTourWelcomeBackdrop")) return;
    const backdrop = document.createElement("div");
    backdrop.id = "annTourWelcomeBackdrop";
    backdrop.className = "tour-welcome-backdrop";
    backdrop.innerHTML = `
      <div class="tour-welcome-card" role="dialog" aria-modal="true" aria-labelledby="tourWelcomeHeading">
        <div class="tour-welcome-brand">
          <img src="./assets/annomate_tile_no_background.png" alt="annomate logo" />
          <div>
            <div class="tour-welcome-eyebrow">INTERACTIVE GITHUB PAGES WEB DEMO</div>
            <h2 class="tour-welcome-title" id="tourWelcomeHeading">Welcome to annomate</h2>
          </div>
        </div>
        <p class="tour-welcome-lead">
          Explore NOAA Fisheries' bioacoustic annotation discovery, review, cloud-export, and standardization platform right in your browser—powered by a bundled <strong>300-call <code>DCLDE_2013</code> Right Whale Upcall</strong> dataset and a playable synthesized reference call.
        </p>
        <div class="tour-welcome-highlights">
          <div class="tour-hl-item"><strong>01 · FIND &amp; FILTER</strong>Voice/text prompt → live PostgreSQL + instant CSV</div>
          <div class="tour-hl-item"><strong>02 · REVIEW STUDIO</strong>Subsetting, ETOPO bathymetry, PAMpal, spectrogram &amp; chat</div>
          <div class="tour-hl-item"><strong>03 · EXPORT DATA</strong>CSV, Raven Pro, JSONL &amp; <code>gs://</code> audio scripts</div>
          <div class="tour-hl-item"><strong>04 · ADD &amp; ALIGN</strong>Standardize Raven, Triton &amp; PAMGuard tables</div>
        </div>
        <div class="tour-welcome-actions">
          <button type="button" class="btn-subtle" id="tourSkipBtn">Explore Freely</button>
          <button type="button" class="btn-primary" id="tourBeginBtn">✦ Give me a Tour →</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    document.getElementById("tourSkipBtn").addEventListener("click", () => backdrop.remove());
    document.getElementById("tourBeginBtn").addEventListener("click", () => {
      backdrop.remove();
      startSpotlightTour(0);
    });
  }

  function endSpotlightTour() {
    activeTourIdx = -1;
    ringEl?.remove();
    popEl?.remove();
    ringEl = null;
    popEl = null;
  }

  function positionTourOverlay() {
    if (activeTourIdx < 0 || activeTourIdx >= TOUR_STEPS.length || !ringEl || !popEl) return;
    const step = TOUR_STEPS[activeTourIdx];
    const target = document.querySelector(step.selector);
    if (!target) return;

    const rect = target.getBoundingClientRect();
    const pad = 8;
    const top = Math.max(8, rect.top - pad);
    const left = Math.max(8, rect.left - pad);
    const width = Math.min(window.innerWidth - left - 8, rect.width + pad * 2);
    const height = Math.min(window.innerHeight - 16, Math.min(rect.height + pad * 2, window.innerHeight * 0.72));

    ringEl.style.top = `${top}px`;
    ringEl.style.left = `${left}px`;
    ringEl.style.width = `${width}px`;
    ringEl.style.height = `${height}px`;

    const popRect = popEl.getBoundingClientRect();
    let popTop = top + height + 14;
    if (popTop + popRect.height > window.innerHeight - 12) {
      popTop = Math.max(14, top - popRect.height - 14);
    }
    let popLeft = Math.min(Math.max(14, left), window.innerWidth - popRect.width - 14);
    popEl.style.top = `${popTop}px`;
    popEl.style.left = `${popLeft}px`;
  }

  async function startSpotlightTour(idx = 0) {
    activeTourIdx = idx;
    const step = TOUR_STEPS[idx];
    if (!step) {
      endSpotlightTour();
      return;
    }

    // Switch tab if needed
    const tabBtn = document.querySelector(`.module-tab[data-tab='${step.tab}']`);
    if (tabBtn && !tabBtn.classList.contains("active")) {
      tabBtn.click();
    }
    if (step.onEnter) {
      await step.onEnter();
    }

    if (!ringEl) {
      ringEl = document.createElement("div");
      ringEl.className = "tour-spotlight-ring";
      document.body.appendChild(ringEl);
    }
    if (!popEl) {
      popEl = document.createElement("div");
      popEl.className = "tour-popover-card";
      document.body.appendChild(popEl);
    }

    const dotsHtml = TOUR_STEPS.map((_, i) => `<span class="tour-dot ${i === idx ? "active" : ""}"></span>`).join("");
    const isLast = idx === TOUR_STEPS.length - 1;
    popEl.innerHTML = `
      <div class="tour-popover-top">
        <span class="tour-step-badge">GUIDED TOUR · STEP ${idx + 1} OF ${TOUR_STEPS.length}</span>
        <button type="button" class="tour-close-x" id="tourCloseBtn" title="Close tour">✕</button>
      </div>
      <h4>${esc(step.title)}</h4>
      <p>${esc(step.body)}</p>
      <div class="tour-popover-footer">
        <div class="tour-dots">${dotsHtml}</div>
        <div class="tour-nav-btns">
          ${idx > 0 ? `<button type="button" class="btn-xs" id="tourPrevBtn">← Back</button>` : ""}
          <button type="button" class="btn-primary-sm" id="tourNextBtn">${isLast ? "Finish Tour ✓" : "Next →"}</button>
        </div>
      </div>
    `;

    document.getElementById("tourCloseBtn").addEventListener("click", endSpotlightTour);
    document.getElementById("tourPrevBtn")?.addEventListener("click", () => startSpotlightTour(idx - 1));
    document.getElementById("tourNextBtn").addEventListener("click", () => {
      if (isLast) {
        endSpotlightTour();
        document.querySelector(".module-tab[data-tab='find']")?.click();
      } else {
        startSpotlightTour(idx + 1);
      }
    });

    setTimeout(() => {
      const target = document.querySelector(step.selector);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(positionTourOverlay, 260);
    }, 80);
  }

  window.addEventListener("resize", positionTourOverlay);
  window.addEventListener("scroll", positionTourOverlay, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (activeTourIdx < 0) return;
    if (e.key === "Escape") endSpotlightTour();
    else if (e.key === "ArrowRight") startSpotlightTour(activeTourIdx + 1);
    else if (e.key === "ArrowLeft" && activeTourIdx > 0) startSpotlightTour(activeTourIdx - 1);
  });

  /* ------------------------------------------------------------------------
     4. Initialize After DOM + Demo Data Ready
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", async () => {
    customizeHeaderForWebDemo();
    await window.AnnomatePagesDemo.ensureDemoLoaded();
    mountInteractiveReviewStudio();
    recomputeSubsetAndRender();
    renderStudioSpectrogram();

    // Open with Welcome + "Give me a Tour" unless suppressed via ?notour=1
    const params = new URLSearchParams(window.location.search);
    if (params.get("notour") !== "1") {
      setTimeout(showWelcomeModal, 350);
    }
  });
})();
