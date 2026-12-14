import "./catalog.js";
import { calibrationPanel } from "./calibration-panel.mjs";
import { fixAge, gpsTracker } from "./gps.mjs";
import { mapView } from "./map-view.mjs";
import { limit, openRecords, recordsCSV, recordsKey, tracker } from "./records.mjs";
import { maxGPXBytes, parseGPX, replayPlayer } from "./replay.mjs";

const $ = id => document.getElementById(id);
function show(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}
const metres = accuracy => accuracy == null ? "Unknown" : `${accuracy.toFixed(1)} m`;
function duration(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
const mapNotice = text => show("map-note", text);
const view = mapView(L, $("map"), $("unplaced-map"), mapNotice,
  () => { $("follow").checked = false; }, renderMarkerStatus);
let activeMap;
let calibration;
let shownPoint;
let landmarkFix = null;
const store = openRecords({
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
});
const recording = tracker(record => store.append(record));
const gps = gpsTracker(isSecureContext ? navigator.geolocation : null, renderGPS, onFix);
const replay = replayPlayer(renderReplay);
const panel = calibrationPanel(view, () => gps.fresh(), state => {
  calibration = state;
  showMap();
}, mapNotice);

function renderGPS() {
  const fix = gps.latest;
  show("gps-status", gps.status());
  $("gps-toggle").setAttribute("aria-pressed", String(gps.active));
  show("lat", fix ? fix.lat.toFixed(6) : "—");
  show("lon", fix ? fix.lon.toFixed(6) : "—");
  show("accuracy", fix ? metres(fix.accuracy) : "—");
  show("age", fix ? `${fixAge(fix).toFixed(0)} s` : "—");
  renderRecording();
  renderPosition();
}
function onFix(fix) {
  if (!gps.fresh()) return;
  const stored = recording.sample(fix);
  if (stored === false) {
    $("record").checked = false;
    show("record-status", "Record limit reached. Export your records before clearing space.");
  }
  if (stored !== null) renderRecords(false);
}
function renderPosition(forceFollow = false) {
  if (!activeMap) return;
  const fix = replay.point ?? gps.latest;
  const live = !replay.point;
  const label = live ? "Live GPS" : "GPX replay";
  const follow = $("follow").checked && (!live || Boolean(gps.fresh())) && (forceFollow || shownPoint !== fix);
  const inside = view.position(fix, follow, label);
  shownPoint = fix;
  show("position-source", label);
  show("coverage", !fix ? "No position" : inside === null ? "Coverage unknown until calibrated" :
    inside ? "Inside current map" : "Outside current map");
  show("diagnostic-position", fix ? `${fix.lat.toFixed(7)}, ${fix.lon.toFixed(7)}` : "—");
  renderMarkerStatus();
}
function renderMarkerStatus() {
  show("diagnostic-marker", view.markerStatus());
}
function showMap(forceFollow = false) {
  const { source } = activeMap;
  $("map").setAttribute("aria-label", activeMap.name);
  const credit = $("map-source");
  credit.textContent = source.attribution;
  const links = [[source.url, "Licence and source"], [source.details, "Map credits"]];
  for (const [url, label] of links) {
    if (!url) continue;
    let resolved;
    try { resolved = new URL(url, location.href); } catch { continue; }
    if (!["http:", "https:"].includes(resolved.protocol) ||
        (resolved.origin !== location.origin && resolved.protocol !== "https:")) continue;
    const link = document.createElement("a");
    link.href = resolved.href;
    link.textContent = label;
    credit.append(" · ", link);
  }
  if (activeMap.kind === "image") {
    mapNotice(`${activeMap.width} × ${activeMap.height} px · ${calibration.label}.`);
  } else {
    mapNotice("Local geographical data. Follow on-site signage.");
  }
  view.show(activeMap, calibration);
  $("fit").disabled = activeMap.kind === "image" && !calibration.transform;
  show("diagnostic-map", activeMap.id);
  const bounds = view.coverageBounds?.map(value => value.toFixed(7)).join(", ");
  show("diagnostic-bounds", bounds ? bounds + (activeMap.kind === "image" ? " (image envelope)" : "") :
    "Unavailable until the image is calibrated");
  renderPosition(forceFollow);
}

$("mode").addEventListener("change", () => {
  activeMap = maps.find(map => map.id === $("mode").value);
  calibration = panel.setSheet(activeMap);
  showMap(true);
});
$("fit").addEventListener("click", () => { $("follow").checked = false; view.fit(); });
$("follow").addEventListener("change", () => renderPosition(true));
$("gps-toggle").addEventListener("click", () => gps.toggle());
$("record").addEventListener("change", () => {
  if ($("record").checked && store.items.length >= limit) {
    $("record").checked = false;
    show("record-status", "Record limit reached. Export your records before clearing space.");
  }
  recording.enabled = $("record").checked;
  renderRecording();
});

function renderReplay() {
  const point = replay.point;
  $("replay-controls").hidden = !point;
  $("replay-readings").hidden = !point;
  if (point) {
    show("play", replay.running ? "Pause" : "Play");
    $("step").disabled = replay.index === replay.count - 1;
    $("play").disabled = $("step").disabled && !replay.running;
    const timestamp = point.timestamp == null ? "Unknown" : new Date(point.timestamp).toISOString();
    show("track-time", timestamp);
    show("track-accuracy", metres(point.accuracy));
    const time = `${duration(replay.elapsed)} / ${duration(replay.total)}`;
    show("track-progress", time);
    show("track-sample", `${replay.index + 1} / ${replay.count}`);
    const timeline = $("track-bar");
    timeline.max = replay.total;
    timeline.value = Math.round(replay.elapsed);
    timeline.disabled = replay.total === 0;
    timeline.setAttribute("aria-valuetext", `${time} elapsed; recorded sample time ${timestamp}`);
    for (const id of ["track-start", "track-back", "track-forward", "track-end"]) {
      $(id).disabled = timeline.disabled;
    }
  }
  renderPosition();
}
let importAttempt = 0;
$("gpx-file").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  const attempt = ++importAttempt;
  event.target.value = "";
  try {
    if (file.size > maxGPXBytes) throw new Error("Choose a GPX file no larger than 8 MiB.");
    const tracks = parseGPX(await file.text());
    if (attempt !== importAttempt) return;
    replay.load(tracks);
    show("replay-status", `Loaded ${tracks.length} track points. Timing gaps with missing or out-of-order times use one-second steps.`);
    const importPanel = $("replay-file");
    const moveFocus = importPanel.contains(document.activeElement);
    importPanel.open = false;
    if (moveFocus) ($("play").disabled ? $("close-track") : $("play")).focus({ preventScroll: true });
  } catch (error) {
    if (attempt === importAttempt) show("replay-status", error.message);
  }
});
$("play").addEventListener("click", () => replay.playPause());
$("step").addEventListener("click", () => replay.step());
$("track-bar").addEventListener("input", event => replay.seek(event.target.valueAsNumber));
$("track-bar").addEventListener("keydown", event => {
  const seconds = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
  if (!seconds) return;
  event.preventDefault();
  replay.jump(seconds * 1000);
});
$("track-start").addEventListener("click", () => replay.seek(0));
$("track-back").addEventListener("click", () => replay.jump(-60000));
$("track-forward").addEventListener("click", () => replay.jump(60000));
$("track-end").addEventListener("click", () => replay.seek(replay.total));
$("speed").addEventListener("change", () => { replay.speed = Number($("speed").value); });
$("close-track").addEventListener("click", () => {
  importAttempt++;
  replay.load([]);
  show("replay-status", "Track closed.");
  $("replay-file").open = true;
  $("gpx-file").focus();
});

function renderRecording() {
  const state = !recording.active ? "Off" : gps.fresh() ? "Recording live fixes" : "Armed · waiting for fresh GPS";
  show("recording", state);
  show("recording-indicator", state);
  $("recording-indicator").hidden = !recording.active;
  show("duration", duration(recording.duration()));
}
function renderRecords(refreshLandmarks = true) {
  const items = store.items;
  const samples = items.filter(record => record.kind === "sample").length;
  show("samples", String(samples));
  show("record-info", `${items.length} of ${limit} records · ${store.available ?
    "stored in this browser" : "storage unavailable or unsaved changes · export before closing"}`);
  for (const id of ["export", "export-legacy", "clear-records"]) $(id).disabled = !items.length;
  if (refreshLandmarks) view.setLandmarks(items);
}
$("landmark-fix").addEventListener("click", () => {
  const fix = gps.fresh();
  if (!fix) {
    show("record-status", "Wait for a fresh live GPS fix or enter the coordinates manually.");
    return;
  }
  $("landmark-lat").value = fix.lat.toFixed(7);
  $("landmark-lon").value = fix.lon.toFixed(7);
  landmarkFix = { ...fix, capturedAt: Date.now() };
  show("record-status", `Copied live fix · accuracy ${metres(fix.accuracy)} · ${new Date(fix.timestamp).toISOString()}.`);
});
for (const id of ["landmark-lat", "landmark-lon"]) $(id).addEventListener("input", () => {
  if (landmarkFix) show("record-status", "Coordinates edited. This landmark will be saved as a manual entry.");
  landmarkFix = null;
});
$("landmark").addEventListener("submit", event => {
  event.preventDefault();
  const name = $("landmark-name").value.trim();
  if (!name) {
    show("record-status", "Enter a landmark name.");
    $("landmark-name").focus();
    return;
  }
  const timestamp = Date.now();
  const record = { kind: "landmark", name, lat: $("landmark-lat").valueAsNumber,
    lon: $("landmark-lon").valueAsNumber, timestamp, captureTimestamp: landmarkFix?.capturedAt ?? timestamp,
    fixTimestamp: landmarkFix?.timestamp, accuracy: landmarkFix?.accuracy };
  if (!store.append(record)) {
    show("record-status", "Record limit reached. Export and clear before adding a landmark.");
    return;
  }
  renderRecords();
  event.target.reset();
  landmarkFix = null;
  show("record-status", store.available ? "Landmark saved locally." : "Landmark held in memory. Export before closing.");
});

function download(items, extended) {
  const blob = new Blob([recordsCSV(items, extended)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = extended ? "confhub-field-records.csv" : "lyme-field-records.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
$("export").addEventListener("click", () => download(store.items, true));
$("export-legacy").addEventListener("click", () => download(store.items, false));
const dialogue = $("delete-dialog");
let deletion;
$("clear-records").addEventListener("click", () => {
  store.refresh();
  deletion = store.items;
  if (!deletion.length) return renderRecords();
  const samples = deletion.filter(record => record.kind === "sample").length;
  show("delete-summary", `Delete ${samples} GPS samples and ${deletion.length - samples} landmarks from this browser? Export a copy first if you need these records.`);
  dialogue.showModal();
});
$("cancel-delete").addEventListener("click", () => dialogue.close());
$("export-before-delete").addEventListener("click", () => download(deletion, true));
$("confirm-delete").addEventListener("click", () => {
  if (store.clear(deletion)) {
    if (recording.active) recording.enabled = false;
    $("record").checked = false;
    show("delete-status", "Local field records deleted.");
  } else {
    show("delete-status", "Records could not be deleted. They may have changed while you reviewed them. Review again before retrying.");
  }
  dialogue.close();
  renderRecords();
  renderRecording();
});
window.addEventListener("storage", event => {
  if (event.key === recordsKey || event.key === null) {
    store.refresh();
    renderRecords();
  }
});

let maps = [];
try {
  const response = await fetch("./maps/catalog.json");
  if (!response.ok) throw new Error("The map catalogue could not be loaded.");
  maps = globalThis.readFieldCatalog(await response.json());
  for (const item of maps) $("mode").add(new Option(item.name, item.id));
  $("mode").dispatchEvent(new Event("change"));
} catch (error) {
  mapNotice(error.message);
}
renderRecords();
renderGPS();
setInterval(renderGPS, 1000);

const installing = "serviceWorker" in navigator && isSecureContext ?
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => null) : null;
function renderCacheVersion() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return show("diagnostic-cache", "No controlling service worker");
  show("diagnostic-cache", "Checking…");
  const channel = new MessageChannel();
  const timeout = setTimeout(() => {
    channel.port1.close();
    if (navigator.serviceWorker.controller === controller) {
      show("diagnostic-cache", "Controlling worker did not report a version");
    }
  }, 2000);
  channel.port1.onmessage = ({data}) => {
    clearTimeout(timeout);
    channel.port1.close();
    if (navigator.serviceWorker.controller === controller) show("diagnostic-cache", data.version);
  };
  controller.postMessage("release-info", [channel.port2]);
}
navigator.serviceWorker?.addEventListener("controllerchange", renderCacheVersion);
renderCacheVersion();
$("offline").addEventListener("click", async () => {
  show("offline-status", "Checking all required files…");
  const registration = await installing;
  if (!registration) return show("offline-status", "Offline preparation unavailable. Use HTTPS or localhost.");
  const controller = navigator.serviceWorker.controller;
  if (!controller) return show("offline-status", "Preparing offline files. Wait, reload online and retry.");
  const channel = new MessageChannel();
  const close = () => channel.port1.close();
  const timer = setTimeout(() => {
    close();
    show("offline-status", "The offline check did not respond. Reload online and retry.");
  }, 5000);
  channel.port1.onmessage = ({data}) => {
    clearTimeout(timer);
    close();
    const update = registration.waiting ? " An update is ready. Close all trial tabs and reopen to use it." : "";
    show("offline-status", data.missing.length ? `Offline files missing: ${data.missing.join(", ")}.` :
      `Ready offline · ${data.count} required files present. Reopen in Airplane Mode to confirm.${update}`);
  };
  controller.postMessage("check-offline", [channel.port2]);
});
