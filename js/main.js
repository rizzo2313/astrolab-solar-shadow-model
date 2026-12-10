// Data flow
// 1. The schedule is 39 clock times on each of two dates.
// 2. The page reads altitude and azimuth from stellarium-data.csv.
// 3. Missing Stellarium cells stay blank. Calculated positions are not filled in.
// 4. shadow.js turns those angles into a length and a ground point.
// 5. analysis.js uses only the scheduled samples.
// 6. Between samples, the animation interpolates altitude and azimuth, then
//    calculates the shadow again so the drawing matches the formula on screen.

import { DATES } from "./config.js";
import { WINDOW_END, WINDOW_START, compassPoint, formatClock, formatDegrees, formatMeters } from "./time.js";
import {
  createStellariumDataset,
  frameAt,
  parseStellariumCsv,
  stellariumTemplateCsv,
  trajectorySegments
} from "./dataset.js";
import { analyzeDate, compactFindings, compareAnalyses, conclusionText, exportCsv } from "./analysis.js";
import { runChecks } from "./checks.js";
import { createViewport } from "./scene.js";
import { createGraphs } from "./graphs.js";

const state = {
  source: "stellarium",
  view: "nov8",
  range: "day",
  minutes: 12 * 60,
  playing: false,
  speed: 12
};

const els = {
  readout: document.querySelector("#readout"),
  viewportNote: document.querySelector("#viewport-note"),
  play: document.querySelector("#play-toggle"),
  scrub: document.querySelector("#scrub"),
  jumpSlots: document.querySelector("#jump-slots"),
  resultsTable: document.querySelector("#results-table"),
  conclusion: document.querySelector("#conclusion"),
  chartEmpty: document.querySelector("#chart-empty")
};

let stellarium;
let scene;
let graphs;
let analyses = null;
let readoutMode = "";

function activeDataset() {
  return stellarium;
}

function selectedDates() {
  if (state.view === "compare") return DATES;
  return DATES.filter((date) => date.id === state.view);
}

function framesNow() {
  const current = activeDataset();
  return selectedDates().map((date) => ({
    date,
    frame: frameAt(current.series[date.id], state.minutes)
  }));
}

function measurement(frame, which) {
  if (!frame?.available) return "—";
  if (which === "altitude") return formatDegrees(frame.altitude);
  if (which === "azimuth") return formatDegrees(frame.azimuth);
  if (!frame.shadow.defined) return "—";
  if (which === "length") return formatMeters(frame.shadow.length);
  return `${formatDegrees(frame.shadow.azimuth)} ${compassPoint(frame.shadow.azimuth)}`;
}

function ensureReadout(mode) {
  if (readoutMode === mode) return;
  readoutMode = mode;
  if (mode === "compare") {
    els.readout.replaceChildren();
    els.readout.insertAdjacentHTML("beforeend", `
      <p class="clock" id="r-time"></p>
      <div class="lengths pair">
        <div>
          <p class="length-value swatch-gold" id="r-length-nov8"></p>
          <p class="length-label">Nov 8 shadow</p>
        </div>
        <div>
          <p class="length-value swatch-blue" id="r-length-nov22"></p>
          <p class="length-label">Nov 22 shadow</p>
        </div>
      </div>
      ${["altitude", "azimuth", "direction"].map((key) => `
        <div class="compare-block">
          <p class="compare-label">${key === "altitude" ? "Solar altitude" : key === "azimuth" ? "Solar azimuth" : "Shadow direction"}</p>
          <div class="compare-row"><span id="r-${key}-nov8"></span><span id="r-${key}-nov22"></span></div>
        </div>`).join("")}
    `);
    return;
  }
  els.readout.replaceChildren();
  els.readout.insertAdjacentHTML("beforeend", `
    <p class="clock" id="r-time"></p>
    <p class="length-value" id="r-length"></p>
    <p class="length-label">Shadow length</p>
    <dl class="metrics">
      <div><dt>Solar altitude</dt><dd id="r-altitude"></dd></div>
      <div><dt>Solar azimuth</dt><dd id="r-azimuth"></dd></div>
      <div><dt>Shadow direction</dt><dd id="r-direction"></dd></div>
    </dl>
  `);
}

function renderReadout(items) {
  ensureReadout(state.view === "compare" ? "compare" : "single");
  document.querySelector("#r-time").textContent = formatClock(state.minutes);
  if (state.view !== "compare") {
    ["altitude", "azimuth", "length", "direction"].forEach((key) => {
      document.querySelector(`#r-${key}`).textContent = measurement(items[0].frame, key);
    });
    return;
  }
  items.forEach((item) => {
    ["altitude", "azimuth", "length", "direction"].forEach((key) => {
      document.querySelector(`#r-${key}-${item.date.id}`).textContent = measurement(item.frame, key);
    });
  });
}

function sceneBodies(items) {
  const byId = new Map(items.map((item) => [item.date.id, item]));
  return DATES.map((date) => {
    const item = byId.get(date.id);
    const frame = item?.frame;
    const defined = Boolean(frame?.available && frame.shadow.defined);
    return {
      id: date.id,
      visible: Boolean(item) && defined,
      showPath: Boolean(item),
      defined,
      altitude: frame?.altitude ?? 0,
      azimuth: frame?.azimuth ?? 0,
      east: defined ? frame.shadow.east : 0,
      north: defined ? frame.shadow.north : 0,
      length: defined ? frame.shadow.length : 0,
      label: defined ? formatMeters(frame.shadow.length) : ""
    };
  });
}

function cell(text, className) {
  const node = document.createElement("td");
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

function renderResults(current) {
  analyses = {
    nov8: analyzeDate(current.series.nov8),
    nov22: analyzeDate(current.series.nov22)
  };
  const comparison = compareAnalyses(analyses.nov8, analyses.nov22);
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["", "Nov 8", "Nov 22"].forEach((label, index) => {
    const th = document.createElement("th");
    th.textContent = label;
    if (index > 0) th.className = "num";
    headRow.append(th);
  });
  head.append(headRow);
  const body = document.createElement("tbody");
  compactFindings(analyses.nov8, analyses.nov22).forEach((row) => {
    const tr = document.createElement("tr");
    tr.append(cell(row.label), cell(row.nov8, "num nov8"), cell(row.nov22, "num nov22"));
    body.append(tr);
  });
  table.append(head, body);
  els.resultsTable.replaceChildren(table);
  els.conclusion.textContent = conclusionText(analyses.nov8, analyses.nov22, comparison, current.series);
}

function renderStatus() {
  document.querySelectorAll("#view-toggle button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  });
  document.querySelectorAll("#range-toggle button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.range === state.range));
  });
}

function jumpLabel(analysis, name) {
  if (!analysis?.minShadow.defined) return name;
  const clocks = analysis.minShadow.times.map((minutes) => formatClock(minutes)).join(", ");
  return `${name} · ${clocks}`;
}

function renderJumps() {
  els.jumpSlots.replaceChildren();
  const specs = state.view === "compare"
    ? [["nov8", "Nov 8 shortest"], ["nov22", "Nov 22 shortest"]]
    : [[state.view, "Shortest shadow"]];
  specs.forEach(([id, name]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "jump";
    button.textContent = jumpLabel(analyses[id], name);
    button.disabled = !analyses[id]?.minShadow.defined;
    button.addEventListener("click", () => {
      state.playing = false;
      state.minutes = analyses[id].minShadow.times[0];
    });
    els.jumpSlots.append(button);
  });
}

function renderStructure() {
  const current = activeDataset();
  readoutMode = "";
  renderStatus();
  renderResults(current);
  renderJumps();
  scene.setTrajectories({
    nov8: trajectorySegments(current.series.nov8),
    nov22: trajectorySegments(current.series.nov22)
  });
  graphs.update(current, state.range);
  els.chartEmpty.hidden = current.validCount !== 0;
  els.viewportNote.hidden = !(state.source === "stellarium" && current.validCount === 0);
  els.viewportNote.textContent = "No Stellarium readings yet, so the Sun and shadow are not drawn.";
}

function renderDynamic() {
  const items = framesNow();
  renderReadout(items);
  scene.renderFrame(sceneBodies(items));
  if (document.activeElement !== els.scrub) els.scrub.value = String(state.minutes);
  els.scrub.setAttribute("aria-valuetext", formatClock(state.minutes));
  graphs.syncCursor(state.minutes);
  const playing = state.playing;
  els.play.setAttribute("aria-label", playing ? "Pause" : "Play");
  els.play.setAttribute("aria-pressed", String(playing));
  document.querySelector("#play-icon").setAttribute("d", playing
    ? "M4.5 3.2h2.2v9.6H4.5zm4.8 0h2.2v9.6H9.3z"
    : "M5.2 3.4v9.2L13 8 5.2 3.4z");
}

function snapToSample(minutes) {
  let nearest = WINDOW_START;
  let best = Infinity;
  activeDataset().series.nov8.forEach((sample) => {
    const distance = Math.abs(sample.minutes - minutes);
    if (distance < best) {
      best = distance;
      nearest = sample.minutes;
    }
  });
  return best <= 0.2 ? nearest : minutes;
}

function step(delta) {
  state.playing = false;
  state.minutes = Math.min(WINDOW_END, Math.max(WINDOW_START, Math.round(state.minutes) + delta));
}

function downloadCsv() {
  const blob = new Blob([exportCsv(stellarium)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "stellarium-shadow-calculations.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function bind() {
  document.querySelector("#download-csv").addEventListener("click", downloadCsv);
  document.querySelectorAll("#view-toggle button").forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      renderStructure();
    });
  });
  document.querySelectorAll("#range-toggle button").forEach((button) => {
    button.addEventListener("click", () => {
      state.range = button.dataset.range;
      renderStatus();
      graphs.update(activeDataset(), state.range);
      graphs.syncCursor(state.minutes);
    });
  });
  els.play.addEventListener("click", () => {
    state.playing = !state.playing;
  });
  els.scrub.addEventListener("input", () => {
    state.playing = false;
    state.minutes = Number(els.scrub.value);
  });
  els.scrub.addEventListener("change", () => {
    state.playing = false;
    state.minutes = snapToSample(Number(els.scrub.value));
  });
  document.querySelector("#cam-perspective").addEventListener("click", () => setCamera("perspective"));
  document.querySelector("#cam-overhead").addEventListener("click", () => setCamera("overhead"));
  document.querySelector("#cam-reset").addEventListener("click", () => {
    scene.resetCamera();
    setCamera("perspective");
  });
  window.addEventListener("keydown", (event) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (event.code === "Space") {
      if (tag === "BUTTON") return;
      event.preventDefault();
      state.playing = !state.playing;
    } else if (event.code === "ArrowRight") {
      event.preventDefault();
      step(1);
    } else if (event.code === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    }
  });
}

function setCamera(mode) {
  scene.setMode(mode);
  document.querySelector("#cam-perspective").setAttribute("aria-pressed", String(mode === "perspective"));
  document.querySelector("#cam-overhead").setAttribute("aria-pressed", String(mode === "overhead"));
}

async function loadStellariumText() {
  try {
    const response = await fetch("./stellarium-data.csv", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } catch (error) {
    console.warn("Could not read stellarium-data.csv. The blank template is used instead.", error);
    return stellariumTemplateCsv();
  }
}

function startClock() {
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.playing) {
      state.minutes += state.speed * dt;
      if (state.minutes > WINDOW_END) state.minutes = WINDOW_START;
    }
    renderDynamic();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function start() {
  const checks = runChecks();
  if (checks.failures.length) {
    console.error(checks.failures);
    const banner = document.createElement("p");
    banner.className = "check-failure";
    banner.textContent = "A scientific self-check failed. The details are in the browser console.";
    document.body.prepend(banner);
  } else {
    console.info(`Scientific self-checks passed (${checks.count}).`);
  }

  stellarium = createStellariumDataset(parseStellariumCsv(await loadStellariumText()));
  state.source = "stellarium";
  if (stellarium.validCount !== stellarium.expectedCount || stellarium.errors.length) {
    console.warn("Stellarium CSV is incomplete.", stellarium.errors);
  }

  scene = createViewport(document.querySelector("#viewport"));
  graphs = createGraphs(
    document.querySelector("#chart-main"),
    document.querySelector("#cursor-main"),
    (minutes) => {
      state.playing = false;
      state.minutes = snapToSample(Math.min(WINDOW_END, Math.max(WINDOW_START, Math.round(minutes))));
    }
  );
  bind();
  renderStructure();
  startClock();
}

start();
