// Nawaz Board — caption editor

const $ = (sel, root = document) => root.querySelector(sel);

const el = {
  player: $("#player"),
  video: $("#video"),
  overlay: $("#overlay"),
  time: $("#time"),
  play: $("#btn-play"),
  playLabel: $("#btn-play span"),
  capSize: $("#cap-size"),
  cueList: $("#cue-list"),
  cueCount: $("#cue-count"),
  notes: $("#notes"),
  notesState: $("#notes-state"),
  combine: $("#btn-combine"),
  copy: $("#btn-copy"),
  timeline: $("#timeline"),
  inner: $("#timeline-inner"),
  ruler: $("#ruler"),
  track: $("#caption-track"),
  videoClip: $("#video-clip"),
  playhead: $("#playhead"),
  grip: $("#playhead-grip"),
  tip: $("#scrub-tip"),
  zoomBar: $("#zoom-bar"),
  zoomTrack: $("#zoom-track"),
  zoomThumb: $("#zoom-thumb"),
  selMeta: $("#sel-meta"),
  veil: $("#drop-veil"),
  fileImport: $("#file-import"),
};

const state = {
  cues: [],
  selected: new Set(),
  framed: new Set(), // white permanently until Frame is pressed again
  primary: null,
  videoDuration: 0,
  hasVideo: false,
  time: 0, // position when there is no video yet
  pps: 120,
  videoName: "",
  raf: 0,
  frame: 1 / 30, // one frame step for arrow keys
};

let uid = 0;

/* ---------------- saved data (file store in the desktop app, localStorage in a browser) ---------------- */

function storeGet(key) {
  try {
    if (window.nawazStore) return window.nawazStore.get(key) ?? null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storeSet(key, value) {
  try {
    if (window.nawazStore) window.nawazStore.set(key, value);
    else localStorage.setItem(key, value);
  } catch {}
}

/* ---------------- notes store (kept on disk, matched by cue time + text) ---------------- */

const NOTES_KEY = "nawaz-board.notes";
let noteStore = {};
try {
  noteStore = JSON.parse(storeGet(NOTES_KEY) || "{}") || {};
} catch {
  noteStore = {};
}

function frameKey(start, end, text) {
  return `${start.toFixed(3)}|${end.toFixed(3)}|${text}`;
}

function cueKey(cue) {
  return frameKey(cue.start, cue.end, cue.text);
}

/* ---------------- framed captions store (merged or single, kept on disk) ---------------- */

const FRAMES_KEY = "nawaz-board.frames";
let frameStore = [];
try {
  const parsed = JSON.parse(storeGet(FRAMES_KEY) || "[]");
  if (Array.isArray(parsed)) frameStore = parsed;
} catch {
  frameStore = [];
}

function saveFrameStore() {
  storeSet(FRAMES_KEY, JSON.stringify(frameStore));
}

// Rebuild framed captions after an SRT import: one framed caption replaces its source captions.
function applyFrames(cues) {
  const byKey = new Map(cues.map((c) => [cueKey(c), c]));
  const removed = new Set();
  const framed = [];

  for (const fr of frameStore) {
    const parts = Array.isArray(fr.parts) ? fr.parts : [];
    if (!parts.length) continue;
    if (!parts.every((k) => byKey.has(k) && !removed.has(k))) continue;

    const sources = parts.map((k) => byKey.get(k));
    for (const s of sources) removed.add(s.id);

    const cue = {
      id: ++uid,
      start: fr.start,
      end: fr.end,
      text: fr.text,
      note: fr.note || "",
    };
    if (sources.length > 1) {
      cue.merged = true;
      cue.parts = parts.slice();
      cue.sources = sources;
    }
    framed.push(cue);
  }

  return { cues: [...cues.filter((c) => !removed.has(c.id)), ...framed], framed };
}

function loadNote(cue) {
  return noteStore[cueKey(cue)] || "";
}

function saveNote(cue, text) {
  const key = cueKey(cue);
  if (text.trim()) noteStore[key] = text;
  else delete noteStore[key];
  storeSet(NOTES_KEY, JSON.stringify(noteStore));

  // A framed caption keeps its note inside its saved frame entry too.
  let changed = false;
  for (const fr of frameStore) {
    if (frameKey(fr.start, fr.end, fr.text) === key) {
      fr.note = text.trim() ? text : "";
      changed = true;
    }
  }
  if (changed) saveFrameStore();
}

/* ---------------- helpers ---------------- */

const pad = (n, w = 2) => String(Math.floor(n)).padStart(w, "0");
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fmt(t, ms = true) {
  t = Math.max(0, t || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const milli = Math.floor((t - Math.floor(t)) * 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${ms ? "." + pad(milli, 3) : ""}`;
}

function fmtShort(t) {
  return `${pad(t / 60)}:${pad(t % 60)}`;
}

function parseTime(value) {
  if (!value) return null;
  const m = value.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const mi = Number(m[2]);
  const s = Number(m[3]);
  const ms = Number((m[4] || "0").padEnd(3, "0"));
  return h * 3600 + mi * 60 + s + ms / 1000;
}

function words(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function wpm(cue) {
  const d = cue.end - cue.start;
  if (d <= 0) return 0;
  return Math.round(words(cue.text) / (d / 60));
}

function sortedCues() {
  return [...state.cues].sort((a, b) => a.start - b.start);
}

function currentTime() {
  return state.hasVideo ? el.video.currentTime || 0 : state.time;
}

function duration() {
  const last = sortedCues().at(-1);
  return Math.max(state.videoDuration || 0, last ? last.end : 0);
}

/* ---------------- SRT / VTT parse ---------------- */

function parseSubtitles(raw) {
  const src = raw.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  const blocks = src.split(/\n{2,}/);
  const cues = [];

  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    const arrow = lines.findIndex((l) => l.includes("-->"));
    if (arrow === -1) continue;

    const [left, right] = lines[arrow].split("-->");
    const start = parseTime(left);
    const end = parseTime((right || "").trim().split(/\s+/)[0]);
    if (start === null || end === null) continue;

    const text = lines
      .slice(arrow + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\{[^}]*\}/g, "")
      .trim();
    if (!text) continue;

    const cue = {
      id: ++uid,
      start,
      end: Math.max(end, start + 0.06),
      text,
    };
    cue.note = loadNote(cue);
    cues.push(cue);
  }

  return cues.sort((a, b) => a.start - b.start);
}

/* ---------------- render ---------------- */

function renderAll() {
  renderCues();
  renderTimeline();
  renderSelectionUI();
  renderOverlay(currentTime());
}

function renderCues() {
  el.cueList.textContent = "";
  el.cueCount.textContent = String(state.cues.length);

  const active = activeCueIds(currentTime());

  for (const cue of sortedCues()) {
    const node = document.createElement("div");
    node.className = "cue";
    node.dataset.id = String(cue.id);
    node.dataset.sel = String(state.selected.has(cue.id));
    node.dataset.frame = String(state.framed.has(cue.id));
    if (active.has(cue.id)) node.classList.add("active");

    const text = document.createElement("div");
    text.className = "cue-text";
    text.textContent = cue.text;

    const meta = document.createElement("div");
    meta.className = "cue-meta";

    const t = document.createElement("span");
    t.className = "cue-time";
    t.textContent = `${fmtShort(cue.start)} → ${fmtShort(cue.end)}`;

    const w = document.createElement("span");
    w.className = "cue-wpm";
    w.textContent = `${wpm(cue)} wpm`;

    const mark = document.createElement("span");
    mark.className = "cue-note";
    mark.textContent = cue.note ? "Note" : "";

    meta.append(t, mark, w);
    node.append(text, meta);

    node.addEventListener("click", (e) => onCueClick(cue, e));
    el.cueList.append(node);
  }
}

function renderTimeline() {
  const pps = state.pps;
  const total = Math.max(duration(), 10);
  const width = Math.max(total * pps + 80, el.timeline.clientWidth);

  el.inner.innerHTML = "";
  el.inner.append(el.ruler, el.track, el.playhead);
  el.inner.style.width = `${width}px`;

  // ruler
  el.ruler.textContent = "";
  let step = 1;
  if (pps < 60) step = 5;
  else if (pps < 110) step = 2;
  else if (pps > 260) step = 0.5;

  for (let t = 0; t <= total + step; t += step) {
    const tick = document.createElement("div");
    const major = Math.abs(t % (step * 5)) < 1e-6;
    tick.className = major ? "tick major" : "tick";
    tick.style.left = `${t * pps}px`;
    if (major) {
      const label = document.createElement("span");
      label.textContent = fmtShort(t);
      tick.append(label);
    }
    el.ruler.append(tick);
  }

  // video clip
  el.videoClip.style.width = `${Math.max(state.videoDuration * pps, 0)}px`;
  el.videoClip.style.display = state.videoDuration > 0 ? "flex" : "none";
  el.videoClip.firstElementChild.textContent = state.videoName || "Video";

  // caption blocks
  el.track.textContent = "";
  const active = activeCueIds(currentTime());
  for (const cue of sortedCues()) {
    const block = document.createElement("div");
    block.className = "cue-block";
    block.dataset.id = String(cue.id);
    block.dataset.sel = String(state.selected.has(cue.id));
    block.dataset.frame = String(state.framed.has(cue.id));
    if (active.has(cue.id)) block.classList.add("active");
    block.style.left = `${cue.start * pps}px`;
    block.style.width = `${Math.max((cue.end - cue.start) * pps, 5)}px`;
    block.title = `${fmt(cue.start)} → ${fmt(cue.end)}\n${cue.text}`;

    const label = document.createElement("span");
    label.textContent = cue.text;
    block.append(label);

    block.addEventListener("click", (e) => {
      e.stopPropagation();
      onCueClick(cue, e);
    });

    el.track.append(block);
  }

  updatePlayhead();
  updateZoomBar();
}

function renderSelectionUI() {
  const n = state.selected.size;
  el.combine.disabled = n < 1;
  el.copy.disabled = n < 1;

  el.selMeta.textContent = n === 0 ? "" : `${n} selected`;

  // The Frame button shows "Framed" when every selected caption is already framed.
  const chosen = state.cues.filter((c) => state.selected.has(c.id));
  const allFramed = chosen.length > 0 && chosen.every((c) => state.framed.has(c.id));
  el.combine.textContent = allFramed ? "Framed" : "Frame";
  el.combine.title = allFramed ? "Click to unframe" : "Frame the selected captions";

  renderNotes();
}

// Selection changes only flip data-sel on existing nodes. No rebuild, so it stays fast with many captions.
function syncSelection() {
  for (const node of el.cueList.children) {
    const id = Number(node.dataset.id);
    node.dataset.sel = String(state.selected.has(id));
    node.dataset.frame = String(state.framed.has(id));
  }
  for (const node of el.track.children) {
    const id = Number(node.dataset.id);
    node.dataset.sel = String(state.selected.has(id));
    node.dataset.frame = String(state.framed.has(id));
  }
  renderSelectionUI();
}

// Notes belong to the caption that is selected alone (the single white one).
function singleSelectedCue() {
  if (state.selected.size !== 1) return null;
  const id = [...state.selected][0];
  return state.cues.find((c) => c.id === id) || null;
}

function renderNotes() {
  const cue = singleSelectedCue();
  el.notes.disabled = !cue;
  el.notes.value = cue ? cue.note || "" : "";
  el.notes.placeholder = cue
    ? "Write your ideas for this caption…"
    : "Select one caption to write a note.";
  el.notesState.classList.remove("on");
}

function renderOverlay(t) {
  const active = sortedCues().filter((c) => t >= c.start && t < c.end);
  el.overlay.textContent = active.map((c) => c.text).join("\n");
  el.overlay.style.opacity = active.length ? "1" : "0";
  el.overlay.style.fontSize = `${Number(el.capSize.value)}px`;
}

function activeCueIds(t) {
  const set = new Set();
  for (const c of state.cues) if (t >= c.start && t < c.end) set.add(c.id);
  return set;
}

function updatePlayhead() {
  el.playhead.style.left = `${currentTime() * state.pps}px`;
}

function updateTimeLabel() {
  el.time.innerHTML = `${fmt(currentTime())} <span class="dim">/</span> ${fmt(duration())}`;
}

/* ---------------- seeking ---------------- */

function seek(t) {
  const total = duration();
  if (!total) return;
  t = clamp(t, 0, total);
  state.time = t;
  if (state.hasVideo) el.video.currentTime = t;
  updatePlayhead();
  updateTimeLabel();
  renderOverlay(t);
}

function pauseVideo() {
  if (state.hasVideo && !el.video.paused) el.video.pause();
}

/* ---------------- edge auto-scroll (playhead drag and selection drag) ---------------- */

const edgeLoopState = { raf: 0 };

// Pixels to scroll per frame. Slow at the inner edge of the zone, very fast at the corner.
function edgeDelta(clientX) {
  const rect = el.timeline.getBoundingClientRect();
  const zone = 72;
  const leftGap = clientX - rect.left;
  const rightGap = rect.right - clientX;
  let dir = 0;
  let depth = 0;
  if (leftGap < zone) {
    dir = -1;
    depth = clamp((zone - leftGap) / zone, 0, 1);
  } else if (rightGap < zone) {
    dir = 1;
    depth = clamp((zone - rightGap) / zone, 0, 1);
  }
  if (!dir) return 0;
  return dir * (2 + 44 * depth * depth);
}

function edgeLoop() {
  edgeLoopState.raf = 0;
  const scrubbing = scrub.active;
  const marqueeing = marquee.active && marquee.moved;
  if (!scrubbing && !marqueeing) return;

  const d = edgeDelta(scrubbing ? scrub.clientX : marquee.clientX);
  if (d) {
    const max = el.timeline.scrollWidth - el.timeline.clientWidth;
    el.timeline.scrollLeft = clamp(el.timeline.scrollLeft + d, 0, max);
    if (scrubbing) {
      scrub.nextT = clamp(timeFromClientX(scrub.clientX), 0, duration());
      if (!scrub.raf) scrub.raf = requestAnimationFrame(flushScrub);
    } else if (!marquee.raf) {
      marquee.raf = requestAnimationFrame(previewMarquee);
    }
  }
  edgeLoopState.raf = requestAnimationFrame(edgeLoop);
}

function startEdgeLoop() {
  if (!edgeLoopState.raf) edgeLoopState.raf = requestAnimationFrame(edgeLoop);
}

/* ---------------- scrub (drag the playhead grip only) ---------------- */

const scrub = { active: false, pointerId: null, startX: 0, clientX: 0, moved: false, raf: 0, nextT: 0, fromTimeline: false };

function timeFromClientX(clientX) {
  const rect = el.timeline.getBoundingClientRect();
  const x = clientX - rect.left + el.timeline.scrollLeft;
  return x / state.pps;
}

function showTip(t) {
  el.tip.textContent = fmt(t);
  el.tip.style.left = `${t * state.pps}px`;
  el.tip.classList.add("on");
}

function hideTip() {
  el.tip.classList.remove("on");
}

function flushScrub() {
  scrub.raf = 0;
  if (!scrub.active) return;
  seek(scrub.nextT);
  showTip(scrub.nextT);
}

// Start scrubbing from the playhead grip or from a press on the ruler.
function beginScrub(e, onTimeline) {
  scrub.active = true;
  scrub.fromTimeline = onTimeline;
  scrub.pointerId = e.pointerId;
  scrub.startX = e.clientX;
  scrub.clientX = e.clientX;
  scrub.moved = false;

  pauseVideo();
  try {
    (onTimeline ? el.timeline : el.grip).setPointerCapture(e.pointerId);
  } catch {}
  el.timeline.classList.add("scrubbing");

  const t = clamp(timeFromClientX(e.clientX), 0, duration());
  seek(t);
  showTip(t);
  startEdgeLoop();
}

function onScrubMove(e) {
  if (!scrub.active || e.pointerId !== scrub.pointerId) return;
  if (Math.abs(e.clientX - scrub.startX) > 2) scrub.moved = true;

  scrub.clientX = e.clientX;
  scrub.nextT = clamp(timeFromClientX(e.clientX), 0, duration());
  if (scrub.raf) cancelAnimationFrame(scrub.raf);
  scrub.raf = requestAnimationFrame(flushScrub);
}

el.grip.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !duration()) return;
  e.preventDefault();
  e.stopPropagation();
  beginScrub(e, false);
});

el.grip.addEventListener("pointermove", onScrubMove);

function endScrub(e) {
  if (!scrub.active || e.pointerId !== scrub.pointerId) return;
  if (scrub.raf) {
    cancelAnimationFrame(scrub.raf);
    scrub.raf = 0;
    seek(scrub.nextT);
  }
  const wasTimeline = scrub.fromTimeline;
  scrub.active = false;
  scrub.fromTimeline = false;
  el.timeline.classList.remove("scrubbing");
  hideTip();
  try {
    (wasTimeline ? el.timeline : el.grip).releasePointerCapture(e.pointerId);
  } catch {}
}

el.grip.addEventListener("pointerup", endScrub);
el.grip.addEventListener("pointercancel", endScrub);

/* ---------------- zoom bar (Premiere-style viewport slider) ---------------- */

const MIN_PPS = 40;
const MAX_PPS = 420;
const zoomDrag = { mode: null, pointerId: null, startX: 0, startScroll: 0, f0: 0, f1: 0 };

function zoomMetrics() {
  const view = el.timeline.clientWidth;
  const total = Math.max(duration(), 10);
  const pps = state.pps;
  const content = Math.max(total * pps + 80, view);
  return { view, total, pps, content };
}

function updateZoomBar() {
  const trackW = el.zoomTrack.clientWidth;
  if (!trackW) return;
  const { view, content } = zoomMetrics();
  const thumbW = Math.max((view / content) * trackW, 18);
  const left = clamp((el.timeline.scrollLeft / content) * trackW, 0, trackW - thumbW);
  el.zoomThumb.style.width = `${thumbW}px`;
  el.zoomThumb.style.left = `${left}px`;
}

function applyZoomDrag(clientX) {
  const m = zoomMetrics();
  const rect = el.zoomTrack.getBoundingClientRect();
  if (!rect.width) return;
  const frac = clamp((clientX - rect.left) / rect.width, 0, 1);

  if (zoomDrag.mode === "pan") {
    const next = zoomDrag.startScroll + ((clientX - zoomDrag.startX) / rect.width) * m.content;
    el.timeline.scrollLeft = clamp(next, 0, Math.max(m.content - m.view, 0));
    updateZoomBar();
    return;
  }

  // Left/right handle: the opposite edge stays fixed, the visible span gets bigger or smaller.
  const minSpan = m.view / Math.max(m.total * MAX_PPS + 80, m.view);
  let f0 = zoomDrag.f0;
  let f1 = zoomDrag.f1;
  if (zoomDrag.mode === "left") f0 = Math.min(frac, f1 - minSpan);
  else f1 = Math.max(frac, f0 + minSpan);
  const span = Math.max(f1 - f0, minSpan);

  const pps = clamp((m.view / span - 80) / m.total, MIN_PPS, MAX_PPS);
  state.pps = pps;
  renderTimeline();

  const real = Math.max(m.total * pps + 80, m.view);
  el.timeline.scrollLeft = clamp(f0 * real, 0, real - m.view);
  updateZoomBar();
}

el.zoomTrack.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !duration()) return;
  e.preventDefault();
  const m = zoomMetrics();
  const rect = el.zoomTrack.getBoundingClientRect();
  if (!rect.width) return;

  const handle = e.target.closest(".zoom-handle");
  const onThumb = e.target.closest(".zoom-thumb");

  zoomDrag.pointerId = e.pointerId;
  zoomDrag.startX = e.clientX;
  if (handle) {
    zoomDrag.mode = handle.dataset.side;
    zoomDrag.f0 = clamp(el.timeline.scrollLeft / m.content, 0, 1);
    zoomDrag.f1 = clamp((el.timeline.scrollLeft + m.view) / m.content, 0, 1);
  } else {
    zoomDrag.mode = "pan";
    if (onThumb) {
      zoomDrag.startScroll = el.timeline.scrollLeft;
    } else {
      // Click on the track: move the view so that point is centered, and seek the video there.
      const frac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      zoomDrag.startScroll = clamp(frac * m.content - m.view / 2, 0, m.content - m.view);
      el.timeline.scrollLeft = zoomDrag.startScroll;
      updateZoomBar();
      pauseVideo();
      seek((zoomDrag.startScroll + m.view / 2) / m.pps);
    }
  }

  el.zoomThumb.classList.add("dragging");
  try {
    el.zoomTrack.setPointerCapture(e.pointerId);
  } catch {}
});

el.zoomTrack.addEventListener("pointermove", (e) => {
  if (!zoomDrag.mode || e.pointerId !== zoomDrag.pointerId) return;
  applyZoomDrag(e.clientX);
});

function endZoomDrag(e) {
  if (!zoomDrag.mode) return;
  zoomDrag.mode = null;
  el.zoomThumb.classList.remove("dragging");
  try {
    el.zoomTrack.releasePointerCapture(e.pointerId);
  } catch {}
}

el.zoomTrack.addEventListener("pointerup", endZoomDrag);
el.zoomTrack.addEventListener("pointercancel", endZoomDrag);

el.timeline.addEventListener("scroll", updateZoomBar);
window.addEventListener("resize", updateZoomBar);

/* ---------------- marquee selection (drag on the timeline) ---------------- */

const marquee = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  moved: false,
  shift: false,
  base: new Set(),
  result: new Set(),
  box: null,
  raf: 0,
  clientX: 0,
  clientY: 0,
};

function marqueeRect(x0, y0, x1, y1) {
  return { left: Math.min(x0, x1), top: Math.min(y0, y1), right: Math.max(x0, x1), bottom: Math.max(y0, y1) };
}

function previewMarquee() {
  marquee.raf = 0;
  if (!marquee.active || !marquee.moved) return;
  const r = marqueeRect(marquee.startX, marquee.startY, marquee.clientX, marquee.clientY);

  // Box position is relative to the scrollable timeline content.
  const inner = el.inner.getBoundingClientRect();
  const box = marquee.box;
  box.style.left = `${r.left - inner.left}px`;
  box.style.top = `${r.top - inner.top}px`;
  box.style.width = `${r.right - r.left}px`;
  box.style.height = `${r.bottom - r.top}px`;
  box.classList.add("on");

  // Live highlight: captions touched by the box turn white.
  marquee.result = new Set(marquee.base);
  for (const node of el.track.children) {
    const id = Number(node.dataset.id);
    const b = node.getBoundingClientRect();
    if (b.right >= r.left && b.left <= r.right && b.bottom >= r.top && b.top <= r.bottom) {
      marquee.result.add(id);
      node.dataset.sel = "true";
    } else {
      node.dataset.sel = String(marquee.base.has(id));
    }
  }
}

el.timeline.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const rect = el.timeline.getBoundingClientRect();
  // Ignore the horizontal scrollbar.
  if (e.clientY - rect.top > el.timeline.clientHeight) return;
  // Captions handle their own click, and the playhead grip handles scrubbing.
  if (e.target.closest(".cue-block") || e.target.closest(".playhead")) return;

  // The ruler is the playhead lane: press and drag there to scrub.
  if (e.target.closest(".ruler")) {
    if (duration()) beginScrub(e, true);
    return;
  }

  marquee.active = true;
  marquee.pointerId = e.pointerId;
  marquee.startX = e.clientX;
  marquee.startY = e.clientY;
  marquee.moved = false;
  marquee.shift = e.shiftKey;
  // Remember where the press started: pointer capture makes the release target the timeline.
  marquee.onRuler = !!(e.target instanceof Element && e.target.closest(".ruler"));
  marquee.base = new Set(e.shiftKey ? state.selected : []);
  marquee.result = new Set(marquee.base);

  try {
    el.timeline.setPointerCapture(e.pointerId);
  } catch {}
});

el.timeline.addEventListener("pointermove", (e) => {
  if (scrub.active && scrub.fromTimeline) {
    onScrubMove(e);
    return;
  }
  if (!marquee.active || e.pointerId !== marquee.pointerId) return;
  if (!marquee.moved) {
    if (Math.max(Math.abs(e.clientX - marquee.startX), Math.abs(e.clientY - marquee.startY)) < 4) return;
    marquee.moved = true;
    marquee.box = document.createElement("div");
    marquee.box.className = "marquee";
    el.inner.append(marquee.box);
    startEdgeLoop();
  }
  marquee.clientX = e.clientX;
  marquee.clientY = e.clientY;
  if (marquee.raf) cancelAnimationFrame(marquee.raf);
  marquee.raf = requestAnimationFrame(previewMarquee);
});

function endMarquee(e) {
  if (!marquee.active) return;
  // Run the last preview at the current pointer and scroll position, so the corner auto-scroll is included.
  if (marquee.moved && marquee.box) {
    if (marquee.raf) {
      cancelAnimationFrame(marquee.raf);
      marquee.raf = 0;
    }
    previewMarquee();
  }
  marquee.active = false;
  if (marquee.raf) {
    cancelAnimationFrame(marquee.raf);
    marquee.raf = 0;
  }
  try {
    el.timeline.releasePointerCapture(e.pointerId);
  } catch {}

  const box = marquee.box;
  marquee.box = null;
  if (box) {
    box.classList.remove("on");
    setTimeout(() => box.remove(), 140);
  }

  if (marquee.moved) {
    state.selected = new Set(marquee.result);
    state.primary = [...state.selected].at(-1) ?? null;
    syncSelection();
    return;
  }

  const onRuler = marquee.onRuler;

  // A plain click on the ruler moves the playhead to that time.
  if (onRuler && !marquee.shift && duration()) {
    pauseVideo();
    seek(clamp(timeFromClientX(e.clientX), 0, duration()));
    return;
  }

  // A plain click on empty timeline space clears the selection.
  if (!marquee.shift && !onRuler && state.selected.size) {
    state.selected.clear();
    state.primary = null;
    syncSelection();
  }
}

el.timeline.addEventListener("pointerup", (e) => {
  if (scrub.active && scrub.fromTimeline) {
    endScrub(e);
    return;
  }
  endMarquee(e);
});
el.timeline.addEventListener("pointercancel", (e) => {
  if (scrub.active && scrub.fromTimeline) {
    endScrub(e);
    return;
  }
  endMarquee(e);
});

/* ---------------- selection ---------------- */

function onCueClick(cue, event) {
  if (event.shiftKey && state.primary !== null) {
    const order = sortedCues().map((c) => c.id);
    const a = order.indexOf(state.primary);
    const b = order.indexOf(cue.id);
    if (a !== -1 && b !== -1) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      for (let i = lo; i <= hi; i++) state.selected.add(order[i]);
      state.primary = cue.id;
    }
  } else if (state.selected.has(cue.id)) {
    // Plain click on a selected caption removes it from the selection.
    state.selected.delete(cue.id);
    if (state.primary === cue.id) state.primary = [...state.selected].at(-1) ?? null;
  } else {
    // Plain click adds to the selection, so several clicks can be combined.
    state.selected.add(cue.id);
    state.primary = cue.id;
  }

  syncSelection();
}

/* ---------------- actions ---------------- */

// Frame turns the selected captions into one white caption (one caption stays as it is).
// Framed captions stay white, and stay saved on disk, until Frame is pressed on them again.
function frameSelected() {
  const chosen = sortedCues().filter((c) => state.selected.has(c.id));
  if (!chosen.length) return;

  const allFramed = chosen.every((c) => state.framed.has(c.id));
  if (allFramed) {
    unframeCues(chosen);
    return;
  }

  // One caption: just make it white and save the frame.
  if (chosen.length === 1) {
    const cue = chosen[0];
    state.framed.add(cue.id);
    const key = cueKey(cue);
    const dropKeys = new Set([key]);
    frameStore = frameStore.filter((fr) => !dropKeys.has(frameKey(fr.start, fr.end, fr.text)));
    frameStore.push({
      start: cue.start,
      end: cue.end,
      text: cue.text,
      note: cue.note || "",
      parts: cue.parts || [key],
    });
    saveFrameStore();
    syncSelection();
    return;
  }

  // Several captions: join them into one single framed caption.
  const parts = chosen.flatMap((c) => c.parts || [cueKey(c)]);
  const merged = {
    id: ++uid,
    start: chosen[0].start,
    end: Math.max(...chosen.map((c) => c.end)),
    text: chosen.map((c) => c.text.replace(/\s*\n\s*/g, " ").trim()).join(" "),
    note: chosen.map((c) => (c.note || "").trim()).filter(Boolean).join("\n"),
    merged: true,
    parts,
    sources: chosen,
  };

  const ids = new Set(chosen.map((c) => c.id));
  for (const id of ids) state.framed.delete(id);
  state.cues = [...state.cues.filter((c) => !ids.has(c.id)), merged];
  state.selected = new Set([merged.id]);
  state.primary = merged.id;
  state.framed.add(merged.id);

  // Replace saved frames of every caption that went into the new merged caption.
  const dropKeys = new Set(chosen.map((c) => cueKey(c)));
  dropKeys.add(cueKey(merged));
  frameStore = frameStore.filter((fr) => !dropKeys.has(frameKey(fr.start, fr.end, fr.text)));
  frameStore.push({
    start: merged.start,
    end: merged.end,
    text: merged.text,
    note: merged.note,
    parts,
  });
  saveFrameStore();

  renderAll();
}

// Undo framing. A merged caption splits back into its source captions.
function unframeCues(chosen) {
  const dropKeys = new Set(chosen.map((c) => cueKey(c)));
  frameStore = frameStore.filter((fr) => !dropKeys.has(frameKey(fr.start, fr.end, fr.text)));
  saveFrameStore();

  const mergedChosen = chosen.filter((c) => c.merged);
  const mergedIds = new Set(mergedChosen.map((c) => c.id));
  const restored = mergedChosen.flatMap((c) => c.sources || []);

  state.cues = [...state.cues.filter((c) => !mergedIds.has(c.id)), ...restored];
  for (const c of chosen) state.framed.delete(c.id);
  state.selected = new Set([...state.selected].filter((id) => !mergedIds.has(id)));
  if (!state.selected.size) state.primary = null;

  if (mergedIds.size) renderAll();
  else syncSelection();
}

async function copySelected() {
  const chosen = sortedCues().filter((c) => state.selected.has(c.id));
  if (!chosen.length) return;
  const text = chosen.map((c) => c.text.trim()).join(" ");

  try {
    await navigator.clipboard.writeText(text);
    flash(el.copy, "Copied");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    flash(el.copy, "Copied");
  }
}

function flash(button, label) {
  const old = button.textContent;
  button.textContent = label;
  setTimeout(() => (button.textContent = old), 900);
}

/* ---------------- media ---------------- */

const VIDEO_RE = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
const SUB_RE = /\.(srt|vtt|txt)$/i;

function importFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;

  const video = files.find((f) => f.type.startsWith("video/") || VIDEO_RE.test(f.name));
  const sub = files.find((f) => SUB_RE.test(f.name));

  if (sub) loadSrtFile(sub);
  if (video) loadVideoFile(video);

  if (!video && !sub) alert("Pick a video file and an SRT file.");
}

function loadVideoFile(file) {
  if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
  const url = URL.createObjectURL(file);
  state.videoUrl = url;
  state.videoName = file.name;
  state.hasVideo = true;
  state.videoDuration = 0;
  state.time = 0;

  el.video.src = url;
  el.player.classList.add("has-video");
  el.play.disabled = false;

  el.video.addEventListener(
    "loadedmetadata",
    () => {
      state.videoDuration = el.video.duration || 0;
      state.time = el.video.currentTime || 0;
      renderTimeline();
      updateTimeLabel();
    },
    { once: true }
  );

  renderTimeline();
  updateTimeLabel();
}

async function loadSrtFile(file) {
  const text = await file.text();
  const cues = parseSubtitles(text);
  if (!cues.length) {
    alert("No captions found in this file.");
    return;
  }
  state.selected.clear();
  state.framed.clear();
  state.primary = null;

  const applied = applyFrames(cues);
  state.cues = applied.cues;
  for (const c of applied.framed) state.framed.add(c.id);

  renderAll();
  updateTimeLabel();
}

/* ---------------- clock ---------------- */

let lastActiveKey = "";

function tick() {
  updatePlayhead();
  updateTimeLabel();
  renderOverlayLite();
  followPlayhead();
  state.raf = requestAnimationFrame(tick);
}

function renderOverlayLite() {
  const t = currentTime();
  const active = sortedCues().filter((c) => t >= c.start && t < c.end);
  el.overlay.textContent = active.map((c) => c.text).join("\n");
  el.overlay.style.opacity = active.length ? "1" : "0";

  const key = active.map((c) => c.id).join(",");
  if (key !== lastActiveKey) {
    lastActiveKey = key;
    for (const node of el.cueList.children) {
      node.classList.toggle("active", active.some((c) => String(c.id) === node.dataset.id));
    }
    for (const node of el.track.children) {
      node.classList.toggle("active", active.some((c) => String(c.id) === node.dataset.id));
    }
    const first = el.cueList.querySelector('.cue.active[data-sel="false"]');
    if (first) first.scrollIntoView({ block: "nearest" });
  }
}

// Scroll (mouse wheel or trackpad) anywhere over the timeline section pans the timeline sideways,
// like normal scrolling. The playhead keeps its time and moves with the timeline.
// Hold Option while scrolling up to zoom in, and while scrolling down to zoom out.
// The playhead keeps the same place on screen while zooming, so the view zooms toward the playhead.
$(".timeline-wrap").addEventListener(
  "wheel",
  (e) => {
    if (e.altKey) {
      const d = e.deltaY || e.deltaX;
      if (!d || !duration()) return;
      e.preventDefault();
      const oldPps = state.pps;
      const nextPps = clamp(oldPps * Math.exp(-d * 0.002), MIN_PPS, MAX_PPS);
      if (nextPps === oldPps) return;
      const view = el.timeline.clientWidth;
      const t = currentTime();
      const screenX = clamp(t * oldPps - el.timeline.scrollLeft, 0, view);
      state.pps = nextPps;
      renderTimeline();
      const content = Math.max(Math.max(duration(), 10) * nextPps + 80, view);
      el.timeline.scrollLeft = clamp(t * nextPps - screenX, 0, Math.max(content - view, 0));
      updateZoomBar();
      return;
    }
    let d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (e.deltaMode === 1) d *= 16;
    if (!d) return;
    e.preventDefault();
    el.timeline.scrollLeft += d;
    updateZoomBar();
  },
  { passive: false }
);

// Keep the playhead in view while the video plays.
function followPlayhead() {
  if (scrub.active || !state.hasVideo || el.video.paused) return;
  const x = currentTime() * state.pps;
  const view = el.timeline.clientWidth;
  const left = el.timeline.scrollLeft;
  if (x > left + view - 24 || x < left) {
    el.timeline.scrollLeft = Math.max(0, x - view * 0.12);
  }
}

/* ---------------- wiring ---------------- */

$("#btn-import").addEventListener("click", () => el.fileImport.click());

el.fileImport.addEventListener("change", () => {
  importFiles(el.fileImport.files);
  el.fileImport.value = "";
});

el.play.addEventListener("click", async () => {
  if (!state.hasVideo) return;
  if (el.video.paused) {
    if (el.video.ended || currentTime() >= duration() - 0.02) seek(0);
    await el.video.play().catch(() => {});
  } else {
    el.video.pause();
  }
});

el.video.addEventListener("play", () => {
  el.play.dataset.playing = "true";
  el.playLabel.textContent = "Pause";
});

el.video.addEventListener("pause", () => {
  el.play.dataset.playing = "false";
  el.playLabel.textContent = "Play";
});

el.video.addEventListener("seeked", () => {
  renderOverlay(currentTime());
  updatePlayhead();
  updateTimeLabel();
});

el.combine.addEventListener("click", frameSelected);
el.copy.addEventListener("click", copySelected);

el.capSize.addEventListener("input", () => {
  el.overlay.style.fontSize = `${Number(el.capSize.value)}px`;
});

function updateNoteMark(id, text) {
  const node = el.cueList.querySelector(`.cue[data-id="${id}"] .cue-note`);
  if (node) node.textContent = text.trim() ? "Note" : "";
}

// notes: one note per caption, only while that single caption is selected
let notesTimer = 0;
el.notes.addEventListener("input", () => {
  const cue = singleSelectedCue();
  if (!cue) return;
  cue.note = el.notes.value;
  saveNote(cue, cue.note);
  updateNoteMark(cue.id, cue.note);
  el.notesState.classList.add("on");
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => el.notesState.classList.remove("on"), 1200);
});

function nudge(delta) {
  pauseVideo();
  seek(currentTime() + delta);
}

window.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.code === "Space") {
    e.preventDefault();
    el.play.click();
    return;
  }
  if (!duration()) return;

  const step = e.shiftKey ? 1 : state.frame;
  if (e.code === "ArrowLeft") {
    e.preventDefault();
    nudge(-step);
  } else if (e.code === "ArrowRight") {
    e.preventDefault();
    nudge(step);
  } else if (e.code === "Home") {
    e.preventDefault();
    pauseVideo();
    seek(0);
  } else if (e.code === "End") {
    e.preventDefault();
    pauseVideo();
    seek(duration());
  }
});

// theme
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  storeSet("nawaz-board.theme", theme);
}

$("#btn-theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(next);
});

setTheme(storeGet("nawaz-board.theme") || "dark");

// drag & drop
let dragDepth = 0;

window.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragDepth++;
  el.veil.classList.add("on");
});

window.addEventListener("dragover", (e) => e.preventDefault());

window.addEventListener("dragleave", (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) el.veil.classList.remove("on");
});

window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  el.veil.classList.remove("on");
  importFiles(e.dataTransfer?.files);
});

// start clock
tick();
renderAll();
