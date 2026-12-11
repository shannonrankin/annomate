/* ==========================================================================
   annomate · GitHub Pages Serverless Browser Runtime (pages_runtime.js)
   --------------------------------------------------------------------------
   Intercepts `/api/*` requests in the static GitHub Pages build so the exact
   same `static/index.html`, `static/styles.css`, and `static/app.js` run
   100% client-side in the browser with zero backend server required.
   Uses the bundled 300-row PUBLIC `DCLDE_2013` Right Whale Upcall dataset
   and restricts spectrogram/audio playback strictly to the single calibrated
   synthesized reference call.
   ========================================================================== */

(function () {
  "use strict";

  const origFetch = window.fetch.bind(window);

  const demoStore = {
    readyPromise: null,
    rows: [],
    bathy: null,
    samples: {},
    catalog: null,
    lastQueryRows: [],
    lastQueryMeta: { row_count: 300, prompt: "DCLDE_2013 Right Whale Upcalls" },
    reviewedRows: [],
    reviewedMeta: { row_count: 120, saved_from: "interactive_review_studio" },
    alignSessions: {},
    customProcedures: [],
  };

  /* ------------------------------------------------------------------------
     1. CSV / TSV Parser & Serializer
     ------------------------------------------------------------------------ */
  function parseDelimitedText(text, forceTab = false) {
    const clean = String(text || "").replace(/^\uFEFF/, "").trim();
    if (!clean) return { columns: [], rows: [] };
    const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (!lines.length) return { columns: [], rows: [] };

    const firstLine = lines[0];
    const delim = forceTab || (firstLine.split("\t").length > firstLine.split(",").length) ? "\t" : ",";

    function splitRow(line) {
      if (delim === "\t") return line.split("\t").map((s) => s.trim());
      const out = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          out.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      out.push(cur);
      return out;
    }

    const columns = splitRow(lines[0]).map((c) => c.trim());
    const numericCols = new Set([
      "annotation_id",
      "duration_secs",
      "freq_min_hz",
      "freq_max_hz",
      "probability",
      "confidence",
      "recording_channel_id",
      "procedure_id",
      "channel",
      "recording_id",
      "sample_rate_khz",
      "latitude",
      "longitude",
      "water_depth_m",
      "subfile_index",
      "file_channel",
      "sample_rate_hz",
      "bit_depth",
      "call_offset_in_seg_secs",
      "data_byte_offset",
      "data_byte_length",
    ]);

    const rows = [];
    for (let r = 1; r < lines.length; r++) {
      const vals = splitRow(lines[r]);
      const obj = {};
      for (let c = 0; c < columns.length; c++) {
        const key = columns[c];
        const raw = vals[c] !== undefined ? vals[c].trim() : "";
        if (raw === "") {
          obj[key] = null;
        } else if (numericCols.has(key) && !Number.isNaN(Number(raw))) {
          obj[key] = Number(raw);
        } else {
          obj[key] = raw;
        }
      }
      rows.push(obj);
    }
    return { columns, rows };
  }

  function toCsvString(rows, columns) {
    if (!rows || !rows.length) return (columns || []).join(",") + "\n";
    const cols = columns && columns.length ? columns : Object.keys(rows[0]);
    const esc = (v) => {
      if (v === null || v === undefined) return "";
      const s = String(v);
      if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const header = cols.map(esc).join(",");
    const body = rows.map((r) => cols.map((c) => esc(r[c])).join(",")).join("\n");
    return header + "\n" + body + "\n";
  }

  /* ------------------------------------------------------------------------
     2. Deterministic PRNG, Radix-2 FFT & Single Synthesized Call Engine
     ------------------------------------------------------------------------ */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fftRadix2(re, im) {
    const n = re.length;
    let j = 0;
    for (let i = 0; i < n; i++) {
      if (i < j) {
        const tr = re[i];
        const ti = im[i];
        re[i] = re[j];
        im[i] = im[j];
        re[j] = tr;
        im[j] = ti;
      }
      let m = n >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const ang = (-2 * Math.PI) / len;
      const wlenRe = Math.cos(ang);
      const wlenIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let wRe = 1.0;
        let wIm = 0.0;
        for (let k = 0; k < half; k++) {
          const uRe = re[i + k];
          const uIm = im[i + k];
          const vRe = re[i + k + half] * wRe - im[i + k + half] * wIm;
          const vIm = re[i + k + half] * wIm + im[i + k + half] * wRe;
          re[i + k] = uRe + vRe;
          im[i + k] = uIm + vIm;
          re[i + k + half] = uRe - vRe;
          im[i + k + half] = uIm - vIm;
          const nextWRe = wRe * wlenRe - wIm * wlenIm;
          wIm = wRe * wlenIm + wIm * wlenRe;
          wRe = nextWRe;
        }
      }
    }
  }

  function buildWindow(n, winType) {
    const w = new Float32Array(n);
    const t = String(winType || "hann").toLowerCase();
    for (let i = 0; i < n; i++) {
      const phase = (2 * Math.PI * i) / Math.max(1, n - 1);
      if (t === "hamming") {
        w[i] = 0.54 - 0.46 * Math.cos(phase);
      } else if (t === "blackman") {
        w[i] = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
      } else if (t === "kaiser") {
        // Smooth Kaiser(beta~8) approximation via raised-power Hann
        const h = 0.5 * (1 - Math.cos(phase));
        w[i] = Math.pow(Math.max(0, h), 1.35);
      } else {
        w[i] = 0.5 * (1 - Math.cos(phase));
      }
    }
    return w;
  }

  function encodeWavBase64Js(samples2k, srIn) {
    // Upsample 2,000 Hz -> 8,000 Hz via cubic-smooth interpolation for universal HTML5 <audio> support
    const up = srIn < 8000 ? Math.ceil(8000 / srIn) : 1;
    const srOut = srIn * up;
    const nOut = samples2k.length * up;
    const out = new Float32Array(nOut);
    let peak = 1e-6;
    for (let i = 0; i < nOut; i++) {
      const pos = i / up;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = samples2k[Math.min(idx, samples2k.length - 1)];
      const s1 = samples2k[Math.min(idx + 1, samples2k.length - 1)];
      const val = s0 + (s1 - s0) * frac;
      out[i] = val;
      const av = Math.abs(val);
      if (av > peak) peak = av;
    }
    const gain = 0.88 / peak;
    const dataBytes = nOut * 2;
    const buf = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buf);
    const writeStr = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, srOut, true);
    view.setUint32(28, srOut * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataBytes, true);
    let offset = 44;
    for (let i = 0; i < nOut; i++) {
      const s = Math.max(-1, Math.min(1, out[i] * gain));
      view.setInt16(offset, Math.round(s * 32767), true);
      offset += 2;
    }
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function computeSynthesizedSpectrogram(params = {}) {
    const sr = 2000;
    const callDur = 1.35;
    const f0 = 65.0;
    const f1 = 215.0;
    const padSec = Math.max(0.5, Math.min(10.0, Number(params.padding_sec ?? 2.5)));
    const totalDur = callDur + 2 * padSec;
    const nSamples = Math.max(512, Math.round(totalDur * sr));

    // Synthesize ocean 1/f ambient noise + calibrated Right Whale concave FM upcall
    const rand = mulberry32(42);
    const samples = new Float32Array(nSamples);
    let pinkB0 = 0;
    let pinkB1 = 0;
    let pinkB2 = 0;
    for (let i = 0; i < nSamples; i++) {
      const u1 = Math.max(1e-7, rand());
      const u2 = rand();
      const white = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      pinkB0 = 0.99765 * pinkB0 + white * 0.099046;
      pinkB1 = 0.96300 * pinkB1 + white * 0.2965164;
      pinkB2 = 0.57000 * pinkB2 + white * 1.0526913;
      samples[i] = (pinkB0 + pinkB1 + pinkB2 + white * 0.1848) * 0.018;
    }

    let phase = 0;
    for (let i = 0; i < nSamples; i++) {
      const t = i / sr;
      if (t >= padSec && t <= padSec + callDur) {
        const tau = (t - padSec) / callDur;
        const instFreq = f0 + (f1 - f0) * (0.35 * tau + 0.65 * Math.pow(tau, 2.1));
        phase += (2 * Math.PI * instFreq) / sr;
        const env = Math.pow(Math.max(0, Math.sin(Math.PI * tau)), 0.65);
        samples[i] += 0.65 * env * Math.sin(phase) + 0.17 * env * Math.sin(2 * phase + 0.4);
      }
    }

    // STFT
    const requestedNfft = Number(params.nfft || 256);
    const effNfft = [128, 256, 512, 1024, 2048].includes(requestedNfft) ? requestedNfft : 256;
    const overlapFrac = Math.min(0.94, Math.max(0.25, Number(params.overlap_pct ?? 85) / 100));
    const step = Math.max(4, Math.round(effNfft * (1 - overlapFrac)));
    const win = buildWindow(effNfft, params.window_type || "hann");
    let winEnergy = 0;
    for (let i = 0; i < effNfft; i++) winEnergy += win[i] * win[i];
    const psdScale = 1.0 / (sr * winEnergy);

    const nBinsAll = (effNfft >> 1) + 1;
    const nyquist = sr / 2;
    const maxHz = Math.min(nyquist, Math.max(60, Number(params.fmax_hz || 500)));
    const freqsHz = [];
    for (let b = 0; b < nBinsAll; b++) {
      const fh = (b * sr) / effNfft;
      if (fh <= maxHz + 1e-6) freqsHz.push(Number(fh.toFixed(2)));
    }
    const keptBins = freqsHz.length;

    const timesS = [];
    const framesDb = [];
    const allVals = [];
    const re = new Float64Array(effNfft);
    const im = new Float64Array(effNfft);

    for (let start = 0; start + effNfft <= nSamples; start += step) {
      timesS.push(Number(((start + effNfft / 2) / sr).toFixed(4)));
      for (let k = 0; k < effNfft; k++) {
        re[k] = samples[start + k] * win[k];
        im[k] = 0.0;
      }
      fftRadix2(re, im);
      const col = new Array(keptBins);
      for (let b = 0; b < keptBins; b++) {
        let p = (re[b] * re[b] + im[b] * im[b]) * psdScale;
        if (b > 0 && b < effNfft >> 1) p *= 2.0;
        const db = 10 * Math.log10(Math.max(p, 1e-16));
        col[b] = Number(db.toFixed(2));
        allVals.push(col[b]);
      }
      framesDb.push(col);
    }

    // Transpose framesDb [time][freq] -> power_db [freq][time] for Plotly heatmap
    const powerDb = Array.from({ length: keptBins }, (_, fIdx) =>
      framesDb.map((col) => col[fIdx])
    );

    allVals.sort((a, b) => a - b);
    const p99 = allVals.length ? allVals[Math.min(allVals.length - 1, Math.floor(allVals.length * 0.992))] : -40;
    const dbRange = Math.max(20, Number(params.db_range || 55));
    const zMax = Number(p99.toFixed(2));
    const zMin = Number((p99 - dbRange).toFixed(2));

    // Waveform preview (~550 points)
    const wfCount = Math.min(550, nSamples);
    const wfT = [];
    const wfY = [];
    for (let i = 0; i < wfCount; i++) {
      const idx = Math.floor((i * (nSamples - 1)) / Math.max(1, wfCount - 1));
      wfT.push(Number((idx / sr).toFixed(4)));
      wfY.push(Number(samples[idx].toFixed(4)));
    }

    return {
      ok: true,
      annotation: {
        annotation_id: "SYNTHETIC_DEMO",
        call_type_code: "RW_UPCALL (Synthesized Reference)",
        label_code: "DEMO",
        start_time_utc: "Synthesized Reference Signal",
        end_time_utc: `+${callDur.toFixed(2)}s`,
        freq_min_hz: f0,
        freq_max_hz: f1,
        data_byte_offset: "—",
        obj_gsuri: "synthesized://dclde_2013/rw_upcall_reference.wav",
      },
      source_status: "live_demo_synthetic",
      source_badge: "★ SINGLE SYNTHESIZED REFERENCE CALL (WEB DEMO)",
      gcs_note: null,
      gs_uri: "synthesized://dclde_2013/rw_upcall_reference.wav",
      byte_range: null,
      sample_rate_hz: sr,
      nfft: effNfft,
      overlap_pct: Number(params.overlap_pct ?? 85),
      window_type: params.window_type || "hann",
      duration_s: Number(totalDur.toFixed(3)),
      call_box: {
        t0: Number(padSec.toFixed(3)),
        t1: Number((padSec + callDur).toFixed(3)),
        f0: f0,
        f1: f1,
      },
      freqs_hz: freqsHz,
      times_s: timesS,
      power_db: powerDb,
      z_min_db: zMin,
      z_max_db: zMax,
      waveform: { t: wfT, y: wfY },
      audio_wav_b64: encodeWavBase64Js(samples, sr),
    };
  }

  /* ------------------------------------------------------------------------
     3. Client-Side PostgreSQL Query Generator & Evaluator
     ------------------------------------------------------------------------ */
  const LAYER_COLUMNS = {
    annotations: [
      "annotation_id",
      "organization_code",
      "call_type_code",
      "label_code",
      "granularity_code",
      "sharing_code",
      "start_time_utc",
      "end_time_utc",
      "duration_secs",
      "freq_min_hz",
      "freq_max_hz",
      "probability",
      "confidence",
      "analyst",
      "recording_channel_id",
      "procedure_id",
    ],
    provenance: ["procedure_name", "analysis_code", "analysis_name", "effort_names"],
    makara: [
      "channel",
      "call_type_name",
      "recording_id",
      "recording_code",
      "sample_rate_khz",
      "recording_uri",
      "deployment_code",
      "latitude",
      "longitude",
      "water_depth_m",
      "platform_type_code",
    ],
    audio: [
      "obj_gsuri",
      "format",
      "audio_file_name",
      "subfile_index",
      "file_channel",
      "sample_rate_hz",
      "bit_depth",
      "seg_start_utc",
      "seg_end_utc",
      "call_offset_in_seg_secs",
      "data_byte_offset",
      "data_byte_length",
    ],
    reconcile: ["reconciliation_state", "reconciliation_checked_at"],
  };

  function buildStructuredSqlJs(layers, filters) {
    const layerSet = new Set(layers && layers.length ? layers : ["annotations"]);
    layerSet.add("annotations");
    const selectCols = [
      "a.id AS annotation_id",
      "a.organization_code",
      "a.call_type_code",
      "a.label_code",
      "a.granularity_code",
      "a.sharing_code",
      "lower(a.tstzrange) AS start_time_utc",
      "upper(a.tstzrange) AS end_time_utc",
      "ROUND(EXTRACT(EPOCH FROM (upper(a.tstzrange) - lower(a.tstzrange)))::numeric, 3) AS duration_secs",
      "lower(a.freqrange) AS freq_min_hz",
      "upper(a.freqrange) AS freq_max_hz",
      "a.probability",
      "a.confidence",
      "a.analyst",
      "a.recording_channel_id",
      "a.procedure_id",
    ];
    const joins = [];
    if (layerSet.has("provenance")) {
      selectCols.push("p.name AS procedure_name", "an.code AS analysis_code", "an.name AS analysis_name", "eff_lookup.effort_names");
      joins.push("LEFT JOIN core.procedures p ON p.id = a.procedure_id");
      joins.push("LEFT JOIN core.analyses an ON an.id = p.analysis_id");
      joins.push("LEFT JOIN (\n    SELECT ep.procedure_id, string_agg(DISTINCT e.name, ', ' ORDER BY e.name) AS effort_names\n    FROM core.effort_procedures ep\n    JOIN core.effort e ON e.id = ep.effort_id\n    GROUP BY ep.procedure_id\n) eff_lookup ON eff_lookup.procedure_id = a.procedure_id");
    }
    if (layerSet.has("makara") || layerSet.has("audio") || layerSet.has("reconcile")) {
      joins.push("JOIN core.recording_channels rc ON rc.id = a.recording_channel_id");
      selectCols.push("rc.channel");
    }
    if (layerSet.has("makara") || layerSet.has("reconcile")) {
      joins.push("JOIN makara.recordings rec ON rec.id = rc.recording_id");
    }
    if (layerSet.has("makara")) {
      joins.push("LEFT JOIN makara.deployments dep ON dep.id = rec.deployment_id");
      joins.push("LEFT JOIN makara.call_types ct ON ct.code = a.call_type_code");
      selectCols.push(
        "ct.name AS call_type_name",
        "rec.id AS recording_id",
        "rec.code AS recording_code",
        "rec.sample_rate_khz",
        "rec.recording_uri",
        "dep.code AS deployment_code",
        "dep.latitude",
        "dep.longitude",
        "dep.water_depth_m",
        "dep.platform_type_code"
      );
    }
    if (layerSet.has("audio")) {
      joins.push("LEFT JOIN LATERAL (\n    SELECT s.*\n    FROM core.audio_segments s\n    WHERE s.recording_channel_id IS NOT NULL\n      AND s.recording_channel_id = a.recording_channel_id\n      AND s.tstzrange && a.tstzrange\n    ORDER BY lower(s.tstzrange) ASC\n    LIMIT 1\n) seg ON true");
      joins.push("LEFT JOIN core.acoustic_files af ON af.id = seg.acoustic_file_id");
      selectCols.push(
        "af.obj_gsuri",
        "af.format",
        "af.name AS audio_file_name",
        "af.channels AS container_channels",
        "seg.subfile_index",
        "seg.file_channel",
        "seg.sample_rate_hz",
        "seg.bit_depth",
        "lower(seg.tstzrange) AS seg_start_utc",
        "upper(seg.tstzrange) AS seg_end_utc",
        "ROUND(EXTRACT(EPOCH FROM (lower(a.tstzrange) - lower(seg.tstzrange)))::numeric, 3) AS call_offset_in_seg_secs",
        "seg.data_byte_offset",
        "seg.data_byte_length"
      );
    }
    if (layerSet.has("reconcile")) {
      joins.push("LEFT JOIN reconcile.recording_status rs ON rs.recording_id = rec.id");
      selectCols.push("rs.state AS reconciliation_state", "rs.last_checked_at AS reconciliation_checked_at");
    }

    const wheres = [];
    const expParts = [];
    const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

    if (filters.effort_name) {
      wheres.push(`EXISTS (\n        SELECT 1 FROM core.effort_procedures ep\n        JOIN core.effort e ON e.id = ep.effort_id\n        WHERE ep.procedure_id = a.procedure_id AND e.name ILIKE ${lit(filters.effort_name)}\n    )`);
      expParts.push(`effort '${filters.effort_name}'`);
    }
    if (filters.organization_code) {
      wheres.push(`a.organization_code = ${lit(filters.organization_code.toUpperCase())}`);
      expParts.push(`org '${filters.organization_code.toUpperCase()}'`);
    }
    if (filters.call_type_code) {
      wheres.push(`a.call_type_code ILIKE ${lit(filters.call_type_code)}`);
      expParts.push(`call type '${filters.call_type_code}'`);
    }
    if (filters.label_codes && filters.label_codes.length) {
      wheres.push(`a.label_code IN (${filters.label_codes.map((x) => lit(x.toUpperCase())).join(", ")})`);
      expParts.push(`label in (${filters.label_codes.join(", ")})`);
    }
    if (filters.granularity_code) {
      wheres.push(`a.granularity_code = ${lit(filters.granularity_code.toUpperCase())}`);
      expParts.push(`granularity '${filters.granularity_code.toUpperCase()}'`);
    }
    const fmin = filters.freq_min_hz !== "" && filters.freq_min_hz !== null && filters.freq_min_hz !== undefined ? Number(filters.freq_min_hz) : null;
    const fmax = filters.freq_max_hz !== "" && filters.freq_max_hz !== null && filters.freq_max_hz !== undefined ? Number(filters.freq_max_hz) : null;
    if (fmin !== null && !Number.isNaN(fmin) && fmax !== null && !Number.isNaN(fmax)) {
      wheres.push(`a.freqrange && '[${fmin}, ${fmax}]'::core.freqrange`);
      expParts.push(`frequency ${fmin}–${fmax} Hz`);
    } else if (fmin !== null && !Number.isNaN(fmin)) {
      wheres.push(`upper(a.freqrange) >= ${fmin}`);
      expParts.push(`frequency >= ${fmin} Hz`);
    } else if (fmax !== null && !Number.isNaN(fmax)) {
      wheres.push(`lower(a.freqrange) <= ${fmax}`);
      expParts.push(`frequency <= ${fmax} Hz`);
    }

    const lim = Math.max(1, Math.min(5000, Number(filters.limit || 500)));
    const orderSql = filters.random_sample ? "ORDER BY RANDOM()" : "ORDER BY lower(a.tstzrange) ASC, a.id ASC";
    const sql = [
      "SELECT",
      "    " + selectCols.join(",\n    "),
      "FROM core.annotations a",
      ...(joins.length ? joins : []),
      ...(wheres.length ? ["WHERE " + wheres.join("\n  AND ")] : []),
      orderSql,
      `LIMIT ${lim}`,
    ].join("\n");

    const scopeDesc = layerSet.size === 1 ? "core.annotations only" : `joined across ${Array.from(layerSet).join(", ")}`;
    const explanation = `Generated GiST-indexed PostgreSQL (${scopeDesc})${expParts.length ? " filtered by " + expParts.join(", ") : ""}.`;
    return { sql, explanation, layers_used: Array.from(layerSet) };
  }

  function nlToSqlJs(promptText, layers, uiFilters) {
    const lower = String(promptText || "").toLowerCase();
    let mergedLayers = Array.isArray(layers) && layers.length ? [...layers] : ["annotations"];
    const f = { ...(uiFilters || {}) };

    if (/only annotation|annotations only|just annotation/.test(lower)) {
      mergedLayers = ["annotations"];
    } else {
      if (/gcs|audio|wav|flac|aif|uri|path|byte/.test(lower) && !mergedLayers.includes("audio")) mergedLayers.push("audio");
      if (/deploy|lat|lon|coord|depth|site|makara/.test(lower) && !mergedLayers.includes("makara")) mergedLayers.push("makara");
      if (/effort|study|procedure|analysis|dclde/.test(lower) && !mergedLayers.includes("provenance")) mergedLayers.push("provenance");
      if (/reconcil|audit|status|finding/.test(lower) && !mergedLayers.includes("reconcile")) mergedLayers.push("reconcile");
    }

    if (!f.effort_name && lower.includes("dclde")) f.effort_name = "DCLDE_2013";
    if (!f.organization_code && lower.includes("nefsc")) f.organization_code = "NEFSC";
    if (!f.call_type_code && /upcall|rw_upcall|right whale/.test(lower)) f.call_type_code = "RW_UPCALL";
    if ((!f.label_codes || !f.label_codes.length) && /verified positive|verified right whale|\byes\b/.test(lower)) {
      f.label_codes = ["YES"];
    }
    const betweenMatch = lower.match(/between\s+(\d+(?:\.\d+)?)\s*(?:and|-|to)\s*(\d+(?:\.\d+)?)\s*hz/);
    if (betweenMatch && !f.freq_min_hz && !f.freq_max_hz) {
      f.freq_min_hz = Number(betweenMatch[1]);
      f.freq_max_hz = Number(betweenMatch[2]);
    }
    const limMatch = lower.match(/(?:limit|sample of|top)\s+(\d+)/);
    if (limMatch) f.limit = Number(limMatch[1]);
    if (lower.includes("random")) f.random_sample = true;

    const built = buildStructuredSqlJs(mergedLayers, f);
    return {
      transcript: promptText,
      sql: built.sql,
      explanation: built.explanation,
      layers_used: built.layers_used,
      engine: "Client-Side Schema SQL Engine (Web Demo)",
    };
  }

  function evaluateSqlJs(sqlText, maxRows = 500) {
    const s = String(sqlText || "");
    let out = [...demoStore.rows];

    // Filter by organization_code
    const orgM = s.match(/a\.organization_code\s*=\s*'([^']+)'/i);
    if (orgM) out = out.filter((r) => String(r.organization_code).toUpperCase() === orgM[1].toUpperCase());

    // Filter by call_type_code
    const ctM = s.match(/a\.call_type_code\s+(?:=|ILIKE)\s*'([^']+)'/i);
    if (ctM) out = out.filter((r) => String(r.call_type_code).toUpperCase() === ctM[1].toUpperCase());

    // Filter by granularity_code
    const grM = s.match(/a\.granularity_code\s*=\s*'([^']+)'/i);
    if (grM) out = out.filter((r) => String(r.granularity_code).toUpperCase() === grM[1].toUpperCase());

    // Filter by label_code IN (...)
    const lblM = s.match(/a\.label_code\s+IN\s*\(([^)]+)\)/i);
    if (lblM) {
      const allowed = lblM[1]
        .split(",")
        .map((x) => x.replace(/'/g, "").trim().toUpperCase())
        .filter(Boolean);
      if (allowed.length) out = out.filter((r) => allowed.includes(String(r.label_code).toUpperCase()));
    }

    // Filter by frequency range
    const frBoth = s.match(/a\.freqrange\s*&&\s*'\[([\d.]+),\s*([\d.]+)\]'/i);
    if (frBoth) {
      const lo = Number(frBoth[1]);
      const hi = Number(frBoth[2]);
      out = out.filter((r) => Number(r.freq_max_hz) >= lo && Number(r.freq_min_hz) <= hi);
    } else {
      const frMin = s.match(/upper\(a\.freqrange\)\s*>=\s*([\d.]+)/i);
      if (frMin) out = out.filter((r) => Number(r.freq_max_hz) >= Number(frMin[1]));
      const frMax = s.match(/lower\(a\.freqrange\)\s*<=\s*([\d.]+)/i);
      if (frMax) out = out.filter((r) => Number(r.freq_min_hz) <= Number(frMax[1]));
    }

    // Effort filter
    const effM = s.match(/e\.name\s+ILIKE\s*'([^']+)'/i);
    if (effM && effM[1].toUpperCase() !== "DCLDE_2013") {
      out = [];
    }

    if (/ORDER\s+BY\s+RANDOM\(\)/i.test(s)) {
      const rand = mulberry32(1337);
      out = [...out].sort(() => rand() - 0.5);
    }

    const limMatches = Array.from(s.matchAll(/LIMIT\s+(\d+)/gi));
    const limM = limMatches.length ? limMatches[limMatches.length - 1] : null;
    const lim = Math.min(maxRows, limM ? Number(limM[1]) : maxRows);
    const sliced = out.slice(0, lim);

    // Project columns based on joined tables in SQL
    const activeCols = [...LAYER_COLUMNS.annotations];
    if (/core\.procedures/i.test(s)) activeCols.push(...LAYER_COLUMNS.provenance);
    if (/makara\.deployments/i.test(s)) activeCols.push(...LAYER_COLUMNS.makara);
    if (/core\.audio_segments/i.test(s)) activeCols.push(...LAYER_COLUMNS.audio);
    if (/reconcile\.recording_status/i.test(s)) activeCols.push(...LAYER_COLUMNS.reconcile);

    const projected = sliced.map((r) => {
      const p = {};
      activeCols.forEach((c) => {
        if (c === "reconciliation_state") p[c] = r[c] || "consistent";
        else if (c === "reconciliation_checked_at") p[c] = r[c] || "2026-11-20T00:00:00Z";
        else p[c] = r[c] !== undefined ? r[c] : null;
      });
      return p;
    });

    return { columns: activeCols, rows: projected, totalMatched: out.length };
  }

  /* ------------------------------------------------------------------------
     4. Client-Side Annotation Aligner (Module 04)
     ------------------------------------------------------------------------ */
  const PRESET_HINTS = {
    raven_pro: {
      begin_offset_sec: ["Begin Time (s)", "Begin Time"],
      end_offset_sec: ["End Time (s)", "End Time"],
      freq_min_hz: ["Low Freq (Hz)", "Low Freq"],
      freq_max_hz: ["High Freq (Hz)", "High Freq"],
      source_file: ["Begin File", "File Name"],
      channel: ["Channel"],
      call_type_code: ["Call Type", "Species"],
      label_code: ["Verified", "Label"],
      confidence: ["Confidence"],
      analyst: ["Analyst"],
    },
    triton_logger: {
      start_time_utc: ["Start time", "Start Time"],
      end_time_utc: ["End time", "End Time"],
      freq_min_hz: ["Parameter 1 (Hz)", "Low Freq (Hz)"],
      freq_max_hz: ["Parameter 2 (Hz)", "High Freq (Hz)"],
      source_file: ["Input file", "Audio File"],
      call_type_code: ["Call", "Species Code"],
      analyst: ["User ID", "Analyst"],
    },
    pamguard: {
      start_time_utc: ["UTC", "StartUTC"],
      duration_ms: ["Duration_ms", "Duration"],
      freq_min_hz: ["MinFreq_Hz", "LowFreq"],
      freq_max_hz: ["MaxFreq_Hz", "HighFreq"],
      channel: ["ChannelMap", "Channel"],
      call_type_code: ["SpeciesClass"],
      label_code: ["ValidationStatus"],
      probability: ["DetectorScore"],
      analyst: ["Operator"],
    },
    custom_csv: {
      start_time_utc: ["start_time_utc", "start_utc", "start_time"],
      end_time_utc: ["end_time_utc", "end_utc", "end_time"],
      freq_min_hz: ["freq_min_hz", "low_freq_hz"],
      freq_max_hz: ["freq_max_hz", "high_freq_hz"],
      source_file: ["audio_file_name", "source_file", "file_name"],
      channel: ["channel", "file_channel"],
      call_type_code: ["call_type_code", "call_type"],
      label_code: ["label_code", "label"],
      analyst: ["analyst"],
    },
  };

  function detectPresetAndSuggest(columns, overridePreset) {
    const colLower = new Map(columns.map((c) => [c.toLowerCase(), c]));
    let preset = overridePreset;
    if (!preset) {
      if (colLower.has("begin time (s)") || colLower.has("selection")) preset = "raven_pro";
      else if (colLower.has("parameter 1 (hz)") || colLower.has("input file")) preset = "triton_logger";
      else if (colLower.has("duration_ms") || colLower.has("channelmap")) preset = "pamguard";
      else preset = "custom_csv";
    }
    const hints = { ...PRESET_HINTS.custom_csv, ...(PRESET_HINTS[preset] || {}) };
    const suggested = {};
    Object.entries(hints).forEach(([target, candidates]) => {
      for (const cand of candidates) {
        if (colLower.has(cand.toLowerCase())) {
          suggested[target] = colLower.get(cand.toLowerCase());
          break;
        }
      }
    });
    return { preset, suggested };
  }

  function inferAnchorFromFilename(fname, fallbackIso) {
    const m = String(fname || "").match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
    if (m) {
      const isEst = /_EST_/i.test(fname);
      const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + (isEst ? 5 : 0), +m[5], +m[6]));
      return dt;
    }
    const ymd6 = String(fname || "").match(/_(\d{2})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
    if (ymd6) {
      return new Date(Date.UTC(2000 + +ymd6[1], +ymd6[2] - 1, +ymd6[3], +ymd6[4], +ymd6[5], +ymd6[6]));
    }
    if (fallbackIso) {
      const d = new Date(fallbackIso);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date("2009-03-28T05:00:00Z");
  }

  function validateAlignedSession(req) {
    const sess = demoStore.alignSessions[req.session_id];
    if (!sess) return { error: "Session not found" };

    const labelSyn = {
      yes: "YES", y: "YES", "1": "YES", pos: "YES", positive: "YES",
      no: "NO", n: "NO", "0": "NO", neg: "NO",
      maybe: "MAYBE", "2": "MAYBE", uncertain: "MAYBE",
      "99": "UNVERIFIED", unverified: "UNVERIFIED",
    };
    Object.entries((req.vocab_maps && req.vocab_maps.label_code) || {}).forEach(([k, v]) => {
      labelSyn[k.toLowerCase()] = v.toUpperCase();
    });

    const callSyn = {
      upcall: "RW_UPCALL", rw_upcall: "RW_UPCALL", narw_upcall: "RW_UPCALL",
      gunshot: "OD_CLICK_IMP", moan: "RW_MOAN",
    };
    Object.entries((req.vocab_maps && req.vocab_maps.call_type_code) || {}).forEach(([k, v]) => {
      callSyn[k.toLowerCase()] = v.toUpperCase();
    });

    const d = req.defaults || {};
    const m = req.mapping || {};
    const validCalls = new Set((demoStore.catalog.call_types || []).map((c) => c.code));
    const validLabels = new Set(["YES", "NO", "MAYBE", "PROTOCOL_YES", "PROTOCOL_NO", "PROTOCOL_MAYBE", "UNVERIFIED"]);

    const alignedRows = [];
    const issueSummary = {};
    let validCount = 0;

    sess.rows.forEach((raw, i) => {
      const issues = [];
      const addIssue = (msg) => {
        issues.push(msg);
        issueSummary[msg] = (issueSummary[msg] || 0) + 1;
      };
      const getVal = (field) => (m[field] && raw[m[field]] !== undefined && raw[m[field]] !== null && String(raw[m[field]]).trim() !== "" ? raw[m[field]] : null);

      const srcFile = getVal("source_file") || "";
      const rawStart = getVal("start_time_utc");
      const rawEnd = getVal("end_time_utc");
      const bOff = getVal("begin_offset_sec");
      const eOff = getVal("end_offset_sec");
      const durMs = getVal("duration_ms");

      let startDt = rawStart ? new Date(String(rawStart).includes("T") ? rawStart : String(rawStart).replace(" ", "T") + "Z") : null;
      let endDt = rawEnd ? new Date(String(rawEnd).includes("T") ? rawEnd : String(rawEnd).replace(" ", "T") + "Z") : null;

      if (!startDt && bOff !== null) {
        const anchor = inferAnchorFromFilename(srcFile, d.file_start_anchor_utc);
        startDt = new Date(anchor.getTime() + Number(bOff) * 1000);
        if (eOff !== null) endDt = new Date(anchor.getTime() + Number(eOff) * 1000);
      }
      if (startDt && !endDt && durMs !== null) {
        endDt = new Date(startDt.getTime() + Number(durMs));
      }
      if (!startDt || Number.isNaN(startDt.getTime()) || !endDt || Number.isNaN(endDt.getTime()) || endDt <= startDt) {
        addIssue("Invalid or missing UTC start/end timestamp");
      }

      const fScale = d.freq_in_khz ? 1000.0 : 1.0;
      const fmin = getVal("freq_min_hz") !== null ? Number(getVal("freq_min_hz")) * fScale : null;
      const fmax = getVal("freq_max_hz") !== null ? Number(getVal("freq_max_hz")) * fScale : null;
      if (fmin !== null && fmax !== null && fmax <= fmin) {
        addIssue("High frequency must exceed low frequency");
      }

      const rawCt = String(getVal("call_type_code") || d.call_type_code || "RW_UPCALL").trim();
      const ctCode = callSyn[rawCt.toLowerCase()] || rawCt.toUpperCase();
      if (!validCalls.has(ctCode)) addIssue(`Unknown call_type_code '${ctCode}'`);

      const rawLbl = String(getVal("label_code") || d.label_code || "YES").trim();
      const lblCode = labelSyn[rawLbl.toLowerCase()] || rawLbl.toUpperCase();
      if (!validLabels.has(lblCode)) addIssue(`Unknown label_code '${lblCode}'`);

      const startIso = startDt && !Number.isNaN(startDt.getTime()) ? startDt.toISOString() : null;
      const endIso = endDt && !Number.isNaN(endDt.getTime()) ? endDt.toISOString() : null;
      const isValid = issues.length === 0;
      if (isValid) validCount++;

      alignedRows.push({
        row_num: i + 1,
        valid: isValid,
        recording_channel_id: Number(d.recording_channel_id || 525768),
        procedure_id: Number(d.procedure_id || 1),
        organization_code: d.organization_code || "NEFSC",
        call_type_code: ctCode,
        label_code: lblCode,
        granularity_code: d.granularity_code || "EVENT_CALL",
        sharing_code: d.sharing_code || "PUBLIC",
        start_time_utc: startIso,
        end_time_utc: endIso,
        tstzrange: startIso && endIso ? `[${startIso}, ${endIso})` : null,
        freq_min_hz: fmin !== null ? Number(fmin.toFixed(1)) : null,
        freq_max_hz: fmax !== null ? Number(fmax.toFixed(1)) : null,
        freqrange: fmin !== null && fmax !== null ? `[${fmin.toFixed(1)}, ${fmax.toFixed(1)}]` : null,
        probability: getVal("probability") !== null ? Number(getVal("probability")) : null,
        confidence: getVal("confidence") !== null ? Number(getVal("confidence")) : null,
        analyst: String(getVal("analyst") || d.analyst || "SRANKIN").toUpperCase(),
        issues,
      });
    });

    return {
      total_rows: alignedRows.length,
      valid_rows: validCount,
      invalid_rows: alignedRows.length - validCount,
      issue_summary: issueSummary,
      rows: alignedRows,
    };
  }

  /* ------------------------------------------------------------------------
     5. Bootstrap Data Bundle Loader
     ------------------------------------------------------------------------ */
  async function ensureDemoLoaded() {
    if (demoStore.readyPromise) return demoStore.readyPromise;
    demoStore.readyPromise = (async () => {
      const [csvRes, bathyRes, ravenRes, tritonRes, pamRes] = await Promise.all([
        origFetch("./web_demo/data/dclde_2013_public_300.csv"),
        origFetch("./web_demo/data/etopo_sbnms.json"),
        origFetch("./web_demo/samples/raven_selection_table_sample.txt"),
        origFetch("./web_demo/samples/triton_logger_sample.csv"),
        origFetch("./web_demo/samples/pamguard_detections_sample.csv"),
      ]);

      const parsed = parseDelimitedText(await csvRes.text(), false);
      demoStore.rows = parsed.rows;
      demoStore.lastQueryRows = parsed.rows;
      demoStore.reviewedRows = parsed.rows.slice(0, 120);
      demoStore.bathy = await bathyRes.json();
      demoStore.samples = {
        raven_pro: { filename: "raven_selection_table_sample.txt", text: await ravenRes.text(), tab: true },
        triton_logger: { filename: "triton_logger_sample.csv", text: await tritonRes.text(), tab: false },
        pamguard: { filename: "pamguard_detections_sample.csv", text: await pamRes.text(), tab: false },
      };

      demoStore.catalog = {
        mode: "web_demo",
        error: null,
        organizations: [
          { code: "NEFSC", name: "NOAA Northeast Fisheries Science Center" },
          { code: "SWFSC", name: "NOAA Southwest Fisheries Science Center" },
          { code: "AFSC", name: "NOAA Alaska Fisheries Science Center" },
          { code: "PIFSC", name: "NOAA Pacific Islands Fisheries Science Center" },
          { code: "SEFSC", name: "NOAA Southeast Fisheries Science Center" },
        ],
        call_types: [
          { code: "RW_UPCALL", name: "Right whale upcall", description: "Contact FM upsweep", sound_source_codes: ["EUGL"] },
          { code: "RW_MOAN", name: "Right whale moan", description: "Low-frequency tonal moan", sound_source_codes: ["EUGL"] },
          { code: "OD_CLICK_IMP", name: "Impulsive click / gunshot", description: "Broadband transient", sound_source_codes: ["EUGL"] },
          { code: "SEWH_DS100HZ", name: "Sei whale 100-44 Hz downsweep", description: "Mysticete downsweep", sound_source_codes: ["BABO"] },
          { code: "BLWH_A", name: "Blue whale A calls", description: "North Atlantic/Pacific A call", sound_source_codes: ["BAMU"] },
        ],
        labels: [
          { code: "YES", legacy_id: 1, name: "Verified Positive", is_protocol_inferred: false },
          { code: "NO", legacy_id: 0, name: "Verified Negative", is_protocol_inferred: false },
          { code: "MAYBE", legacy_id: 2, name: "Verified Uncertain", is_protocol_inferred: false },
          { code: "PROTOCOL_YES", legacy_id: 21, name: "Protocol-Inferred Positive", is_protocol_inferred: true },
          { code: "UNVERIFIED", legacy_id: 99, name: "Unverified Candidate", is_protocol_inferred: false },
        ],
        granularities: [
          { code: "EVENT_CALL", name: "Single Call Detection", description: "Each row bounds one discrete individual vocalization in time (tstzrange) and frequency (freqrange)." },
          { code: "EVENT_ENCOUNTER", name: "Individual or Group Detection", description: "Each row spans an acoustic encounter or bout window containing multiple calls." },
          { code: "INTERVAL", name: "Binned Time Intervals", description: "Presence/absence evaluated across standardized fixed-duration time bins." },
        ],
        sharing_scopes: [
          { code: "PUBLIC", name: "Full Public Release" },
          { code: "PUBLIC_DATA_ONLY", name: "Public Data / ML Release" },
          { code: "PACM_SUMMARY_ONLY", name: "PACM Summary Release" },
          { code: "NOAA_INTERNAL", name: "NOAA Internal" },
          { code: "ORG_INTERNAL", name: "Organization Internal" },
        ],
        efforts: [
          { id: 1, organization_code: "NEFSC", name: "DCLDE_2013", description: "DCLDE 2013 Right Whale Upcall Ground Truth Dataset", bin_count: 1 },
        ],
        analyses: [
          { id: 1, organization_code: "NEFSC", code: "DCLDE_2013", name: "DCLDE 2013 Right Whale Upcall Ground Truth Dataset" },
          { id: 2, organization_code: "NEFSC", code: "UNCLASSIFIED", name: "NEFSC Unclassified Exploratory Procedures" },
        ],
        procedures: [
          { id: 1, analysis_id: 1, organization_code: "NEFSC", analysis_name: "DCLDE 2013 Right Whale Upcall Ground Truth Dataset", name: "dclde_2013_ground_truth_boxing" },
        ],
        recording_channels: [
          { recording_channel_id: 525768, recording_id: 1144, channel: 0, recording_code: "MARU_RECORDING", deployment_code: "NEFSC_SBNMS_200903_NOPP6_CH1", organization_code: "NEFSC" },
        ],
      };
    })();
    return demoStore.readyPromise;
  }

  function jsonResponse(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  /* ------------------------------------------------------------------------
     6. Intercept `/api/*` Calls Transparently
     ------------------------------------------------------------------------ */
  window.fetch = async function (input, init = {}) {
    const rawUrl = typeof input === "string" ? input : input.url;
    let pathname = rawUrl;
    try {
      const u = new URL(rawUrl, window.location.href);
      pathname = u.pathname;
    } catch (_) {}

    const apiIdx = pathname.indexOf("/api/");
    if (apiIdx === -1) {
      return origFetch(input, init);
    }
    const route = pathname.slice(apiIdx);
    await ensureDemoLoaded();

    if (route === "/api/status") {
      return jsonResponse({
        demo_mode: true,
        web_pages_demo: true,
        db: {
          connected: false,
          mode: "demo",
          counts: {
            annotations_count: demoStore.rows.length,
            effort_count: 1,
            acoustic_files_count: 19,
            audio_segments_count: 19,
            recordings_count: 1,
            deployments_count: 1,
          },
        },
        gcs_authenticated: true,
        gemini_configured: false,
        marimo: { running: true, url: "#review" },
        sessions: {
          last_query: demoStore.lastQueryMeta,
          marimo_reviewed: demoStore.reviewedMeta,
        },
      });
    }

    if (route === "/api/demo-mode") {
      return jsonResponse({ ok: true, demo_mode: true, note: "GitHub Pages runs in interactive Web Demo mode." });
    }

    if (route === "/api/settings") {
      return jsonResponse({ ok: true, gemini_configured: false, gcp_project: "" });
    }

    if (route === "/api/catalog") {
      const cat = {
        ...demoStore.catalog,
        procedures: [...demoStore.catalog.procedures, ...demoStore.customProcedures],
      };
      return jsonResponse(cat);
    }

    if (route === "/api/query/nl-to-sql") {
      const fd = init.body;
      const promptText = fd && typeof fd.get === "function" ? String(fd.get("prompt_text") || "") : "";
      let layers = ["annotations", "provenance", "makara", "audio"];
      let uiFilters = {};
      try {
        if (fd && typeof fd.get === "function") {
          layers = JSON.parse(fd.get("layers_json") || '["annotations"]');
          uiFilters = JSON.parse(fd.get("filters_json") || "{}");
        }
      } catch (_) {}
      return jsonResponse(nlToSqlJs(promptText, layers, uiFilters));
    }

    if (route === "/api/query/execute") {
      const body = JSON.parse(init.body || "{}");
      const res = evaluateSqlJs(body.sql || "", Number(body.max_rows || 500));
      demoStore.lastQueryRows = res.rows;
      const yesCnt = res.rows.filter((r) => r.label_code === "YES").length;
      const linkedCnt = res.rows.filter((r) => Boolean(r.obj_gsuri)).length;
      const summary = {
        row_count: res.rows.length,
        column_count: res.columns.length,
        truncated: res.totalMatched > res.rows.length,
        mode: "web_demo",
        positive_yes_count: yesCnt,
        deployments_count: res.rows.length ? 1 : 0,
        linked_audio_count: res.columns.includes("obj_gsuri") ? linkedCnt : null,
        min_start_utc: res.rows.length ? res.rows[0].start_time_utc : null,
        max_start_utc: res.rows.length ? res.rows[res.rows.length - 1].start_time_utc : null,
        prompt: body.prompt_summary || "DCLDE_2013 Web Demo Query",
      };
      demoStore.lastQueryMeta = summary;
      document.dispatchEvent(new CustomEvent("annomate:queryUpdated", { detail: { rows: res.rows } }));
      return jsonResponse({
        ok: true,
        mode: "web_demo",
        warning: null,
        sql: body.sql,
        columns: res.columns,
        preview_rows: res.rows.slice(0, 250),
        summary,
      });
    }

    if (route === "/api/review/stage") {
      const staged = demoStore.lastQueryRows.length ? demoStore.lastQueryRows : demoStore.rows;
      document.dispatchEvent(new CustomEvent("annomate:stageReview", { detail: { rows: staged } }));
      return jsonResponse({
        ok: true,
        staged_rows: staged.length,
        marimo: { running: true, url: "#review" },
      });
    }

    if (route === "/api/spectrogram") {
      // Strictly serve ONLY the single calibrated synthesized reference call in the public Web Demo
      const body = JSON.parse(init.body || "{}");
      return jsonResponse(computeSynthesizedSpectrogram(body));
    }

    if (route === "/api/export/preview" || route === "/api/export/download") {
      const req = JSON.parse(init.body || "{}");
      let baseRows = demoStore.rows;
      if (req.source === "last_query" && demoStore.lastQueryRows.length) baseRows = demoStore.lastQueryRows;
      else if (req.source === "marimo_reviewed" && demoStore.reviewedRows.length) baseRows = demoStore.reviewedRows;
      const lim = Math.min(baseRows.length, Number(req.limit || 5000));
      const fullLookup = new Map(demoStore.rows.map((r) => [r.annotation_id, r]));

      const enriched = baseRows.slice(0, lim).map((r) => {
        const full = fullLookup.get(r.annotation_id) || r;
        const out = {
          annotation_id: full.annotation_id,
          organization_code: full.organization_code,
          call_type_code: full.call_type_code,
          label_code: full.label_code,
          granularity_code: full.granularity_code,
          sharing_code: full.sharing_code,
          start_time_utc: full.start_time_utc,
          end_time_utc: full.end_time_utc,
          duration_secs: full.duration_secs,
          freq_min_hz: full.freq_min_hz,
          freq_max_hz: full.freq_max_hz,
          analyst: full.analyst,
          obj_gsuri: full.obj_gsuri,
          format: full.format,
          audio_file_name: full.audio_file_name,
          file_channel: full.file_channel,
          data_byte_offset: full.data_byte_offset,
          call_offset_in_seg_secs: full.call_offset_in_seg_secs,
        };
        if (req.enrich_makara_deployment) {
          out.deployment_code = full.deployment_code;
          out.latitude = full.latitude;
          out.longitude = full.longitude;
          out.water_depth_m = full.water_depth_m;
          out.platform_type_code = full.platform_type_code;
        }
        if (req.enrich_makara_recording) {
          out.recording_code = full.recording_code;
          out.sample_rate_khz = full.sample_rate_khz;
          out.recording_uri = full.recording_uri;
        }
        if (req.enrich_taxonomy) {
          out.call_type_name = full.call_type_name || "Right whale upcall";
          out.scientific_name = "Eubalaena glacialis";
          out.itis_tsn = 180537;
          out.aphia_id = 137086;
        }
        if (req.enrich_provenance) {
          out.analysis_code = full.analysis_code || "DCLDE_2013";
          out.procedure_name = full.procedure_name || "dclde_2013_ground_truth_boxing";
          out.effort_names = full.effort_names || "DCLDE_2013";
        }
        if (req.enrich_reconcile) {
          out.reconciliation_state = "consistent";
        }
        return out;
      });

      const cols = enriched.length ? Object.keys(enriched[0]) : [];
      const uris = Array.from(new Set(enriched.map((r) => r.obj_gsuri).filter(Boolean)));

      if (route === "/api/export/preview") {
        return jsonResponse({
          row_count: enriched.length,
          column_count: cols.length,
          distinct_audio_files: uris.length,
          sample_uris: uris.slice(0, 3),
          columns: cols,
          preview_rows: enriched.slice(0, 25),
        });
      }

      const fmt = req.export_format || "csv";
      let content = "";
      let mime = "text/plain";
      let filename = "annomate_dclde2013_export.csv";

      if (fmt === "raven_tsv") {
        const hdr = ["Selection", "View", "Channel", "Begin Time (s)", "End Time (s)", "Low Freq (Hz)", "High Freq (Hz)", "Begin File", "Call Type", "Verified", "Analyst", "GCS URI"];
        const lines = enriched.map((r, i) => [
          i + 1,
          "Spectrogram 1",
          (Number(r.file_channel) || 1),
          Number(r.call_offset_in_seg_secs || 0).toFixed(3),
          (Number(r.call_offset_in_seg_secs || 0) + Number(r.duration_secs || 1.2)).toFixed(3),
          Number(r.freq_min_hz || 0).toFixed(1),
          Number(r.freq_max_hz || 0).toFixed(1),
          r.audio_file_name || "",
          r.call_type_code || "",
          r.label_code || "",
          r.analyst || "",
          r.obj_gsuri || "",
        ].join("\t"));
        content = hdr.join("\t") + "\n" + lines.join("\n") + "\n";
        mime = "text/tab-separated-values";
        filename = "annomate_dclde2013.selection.txt";
      } else if (fmt === "jsonl") {
        content = enriched.map((r) => JSON.stringify(r)).join("\n") + "\n";
        mime = "application/x-ndjson";
        filename = "annomate_dclde2013_manifest.jsonl";
      } else if (fmt === "gcloud_script") {
        content = [
          "# Annomate Cloud Audio Batch Fetch Script (PowerShell)",
          "# Requires: gcloud auth login",
          '$DestDir = "./downloaded_pam_audio"',
          "New-Item -ItemType Directory -Force -Path $DestDir | Out-Null",
          ...uris.map((u) => `gcloud storage cp "${u}" $DestDir`),
          "",
        ].join("\n");
        mime = "text/plain";
        filename = "fetch_dclde2013_gcs_audio.ps1";
      } else {
        content = toCsvString(enriched, cols);
        mime = "text/csv";
        filename = "annomate_dclde2013_enriched.csv";
      }

      return new Response(content, {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }

    if (route.startsWith("/api/align/load-sample/")) {
      const preset = route.split("/").pop();
      const s = demoStore.samples[preset] || demoStore.samples.raven_pro;
      const parsed = parseDelimitedText(s.text, s.tab);
      const { preset: det, suggested } = detectPresetAndSuggest(parsed.columns, preset);
      const sessionId = `demo_${preset}_${Date.now()}`;
      demoStore.alignSessions[sessionId] = parsed;
      return jsonResponse({
        session_id: sessionId,
        filename: s.filename,
        detected_preset: det,
        row_count: parsed.rows.length,
        columns: parsed.columns,
        suggested_mapping: suggested,
        sample_rows: parsed.rows.slice(0, 10),
      });
    }

    if (route === "/api/align/upload") {
      const fd = init.body;
      const file = fd && typeof fd.get === "function" ? fd.get("file") : null;
      if (!file) return jsonResponse({ detail: "No file provided" }, 400);
      const fname = file.name || "uploaded.csv";
      if (/\.(xls|xlsx)$/i.test(fname)) {
        return jsonResponse({ detail: "In the static browser demo, please upload .csv, .tsv, or Raven .txt files (or click one of the sample buttons above)." }, 400);
      }
      const text = await file.text();
      const parsed = parseDelimitedText(text, /\.(txt|tsv)$/i.test(fname));
      const { preset: det, suggested } = detectPresetAndSuggest(parsed.columns, null);
      const sessionId = `upload_${Date.now()}`;
      demoStore.alignSessions[sessionId] = parsed;
      return jsonResponse({
        session_id: sessionId,
        filename: fname,
        detected_preset: det,
        row_count: parsed.rows.length,
        columns: parsed.columns,
        suggested_mapping: suggested,
        sample_rows: parsed.rows.slice(0, 12),
      });
    }

    if (route === "/api/align/validate") {
      const req = JSON.parse(init.body || "{}");
      const rep = validateAlignedSession(req);
      if (rep.error) return jsonResponse({ detail: rep.error }, 404);
      return jsonResponse(rep);
    }

    if (route === "/api/align/download-standardized") {
      const req = JSON.parse(init.body || "{}");
      const rep = validateAlignedSession(req);
      const stdCols = [
        "recording_channel_id",
        "procedure_id",
        "organization_code",
        "call_type_code",
        "label_code",
        "granularity_code",
        "sharing_code",
        "start_time_utc",
        "end_time_utc",
        "tstzrange",
        "freq_min_hz",
        "freq_max_hz",
        "freqrange",
        "probability",
        "confidence",
        "analyst",
        "valid",
      ];
      return new Response(toCsvString(rep.rows || [], stdCols), {
        status: 200,
        headers: { "Content-Type": "text/csv" },
      });
    }

    if (route === "/api/align/commit") {
      const req = JSON.parse(init.body || "{}");
      const rep = validateAlignedSession(req);
      let procId = Number((req.defaults && req.defaults.procedure_id) || 1);
      let createdNew = false;
      if (req.new_procedure && req.new_procedure.name) {
        procId = 100 + demoStore.customProcedures.length + 1;
        demoStore.customProcedures.push({
          id: procId,
          analysis_id: req.new_procedure.analysis_id || 1,
          organization_code: (req.defaults && req.defaults.organization_code) || "NEFSC",
          analysis_name: "Web Demo Session Study",
          name: req.new_procedure.name,
        });
        createdNew = true;
      }
      return jsonResponse({
        ok: true,
        simulated_demo: true,
        inserted_count: rep.valid_rows || 0,
        procedure_id: procId,
        created_new_procedure: createdNew,
      });
    }

    return jsonResponse({ ok: true });
  };

  // Expose runtime helpers for the built-in Tab 02 Review Studio & Guided Tour
  window.AnnomatePagesDemo = {
    ensureDemoLoaded,
    getStore: () => demoStore,
    toCsvString,
    parseDelimitedText,
    mulberry32,
    computeSynthesizedSpectrogram,
    saveReviewedSubset(rows) {
      demoStore.reviewedRows = rows;
      demoStore.reviewedMeta = {
        row_count: rows.length,
        saved_from: "interactive_review_studio",
      };
      const metaEl = document.getElementById("exportMarimoMeta");
      if (metaEl) {
        metaEl.textContent = `${rows.length.toLocaleString()} rows saved from Interactive Review Studio`;
      }
    },
  };

  // Intercept direct `<a href="/api/query/download-csv">` clicks in Tab 01 for pure client-side CSV download
  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("#downloadQueryCsvBtn");
    if (!link) return;
    ev.preventDefault();
    const rows = demoStore.lastQueryRows.length ? demoStore.lastQueryRows : demoStore.rows;
    const csv = toCsvString(rows);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "annomate_dclde2013_query.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
})();
