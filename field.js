import { centre, sheets } from "./maps/settings.js";
import { calibrate, residual } from "./geometry.mjs";

const $ = id => document.getElementById(id);
const map = L.map("map", { zoomAnimation: false, maxZoom: 20 }).setView(centre, 15);
map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
L.control.scale({ imperial: false }).addTo(map);
map.createPane("sheetPane").style.zIndex = 350;

const colours = { park: "#c7dbaa", wood: "#a6c28c", water: "#82b8c6", building: "#a58c77",
  road: "#8f7952", path: "#867047", stream: "#68a6b8" };
const geography = L.geoJSON(null, {
  style(feature) {
    const kind = feature.properties.kind;
    return { color: colours[kind], fillOpacity: .65, weight: kind === "road" ? 3 : 1.6,
      dashArray: kind === "path" ? "4 4" : undefined, interactive: false };
  },
});
const overviewBounds = L.latLngBounds([53.329, -2.072], [53.348, -2.037]);
let mapLayer;
let picking = null;
let fitted = false;

// Position the intrinsic pixel axes in Leaflet's projected layer space.
const CalibratedImage = L.Layer.extend({
  initialize(sheet, transform) {
    this.sheet = sheet;
    this.transform = transform;
  },
  onAdd() {
    this.image = L.DomUtil.create("img", "sheet-art", this.getPane("sheetPane"));
    this.image.src = `maps/${this.sheet.id}.webp`;
    this.image.alt = "";
    this.image.width = this.sheet.width;
    this.image.height = this.sheet.height;
    this.reset();
  },
  onRemove() { this.image.remove(); },
  getEvents() { return { zoom: this.reset, viewreset: this.reset, moveend: this.reset }; },
  reset() {
    const projected = (x, y) => this._map.latLngToLayerPoint(this.transform.toGeo(x, y));
    const origin = projected(0, 0);
    const right = projected(this.sheet.width, 0).subtract(origin).divideBy(this.sheet.width);
    const bottom = projected(0, this.sheet.height).subtract(origin).divideBy(this.sheet.height);
    this.image.style.transform = `matrix(${right.x},${right.y},${bottom.x},${bottom.y},${origin.x},${origin.y})`;
  },
});

const calibrations = new Map(sheets.map(sheet => [sheet.id, {
  points: sheet.points,
  transform: calibrate(...sheet.points),
  bundled: true,
}]));
const activeSheet = () => sheets.find(sheet => sheet.id === $("mode").value);
const activeCalibration = () => calibrations.get($("mode").value);

function fitMap() {
  const sheet = activeSheet();
  const t = activeCalibration()?.transform;
  const bounds = sheet ? L.latLngBounds([
    t.toGeo(0, 0), t.toGeo(sheet.width, 0), t.toGeo(0, sheet.height), t.toGeo(sheet.width, sheet.height),
  ]) : overviewBounds;
  map.fitBounds(bounds, { padding: [12, 12], maxZoom: 19 });
}

const position = L.circleMarker(centre, { pane: "markerPane", radius: 7, weight: 3, color: "white",
  fillColor: "#1461a0", fillOpacity: 1 }).bindTooltip("Latest GPS fix");
const accuracyCircle = L.circle(centre, { color: "#236aa4", weight: 1, fillOpacity: .13, interactive: false });
const landmarks = L.layerGroup().addTo(map);

function showMap() {
  picking = null;
  if (mapLayer) map.removeLayer(mapLayer);
  const sheet = activeSheet();
  mapLayer = sheet ? new CalibratedImage(sheet, activeCalibration().transform) : geography;
  mapLayer.addTo(map);
  if (map.hasLayer(accuracyCircle)) accuracyCircle.bringToFront();
  $("map-note").textContent = sheet ?
    `${sheet.width} × ${sheet.height} px · bundled scale ${sheet.scale} m/px · see calibration results below.` :
    "Selected OpenStreetMap features. Follow on-site signage.";
  $("calibration-form").hidden = !sheet;
  renderCalibration();
  if (fitted) fitMap();
}

const fields = ["x", "y", "lat", "lon"];
for (const [index, title] of ["Control A", "Control B", "Independent validation point"].entries()) {
  const fieldset = document.createElement("fieldset");
  fieldset.innerHTML = `<legend>${title}</legend>
    <div class="pixel-fields">
      <label>Image X (px)<input required min="0" step="any" type="number" inputmode="decimal" id="point-${index}-x"></label>
      <label>Image Y (px)<input required min="0" step="any" type="number" inputmode="decimal" id="point-${index}-y"></label>
      <label>Latitude<input required min="-85" max="85" step="any" type="number" inputmode="decimal" id="point-${index}-lat"></label>
      <label>Longitude<input required min="-180" max="180" step="any" type="number" inputmode="decimal" id="point-${index}-lon"></label>
    </div><div class="actions"><button type="button">Pick on map</button><button type="button">Use fresh fix</button></div>`;
  const [pick, useFix] = fieldset.querySelectorAll("button");
  pick.addEventListener("click", () => {
    picking = index;
    $("map-note").textContent = `Tap the image at ${title.toLowerCase()}.`;
    $("map").scrollIntoView({ block: "center" });
  });
  useFix.addEventListener("click", () => {
    if (!latest || readingAge() > 15 || latest.accuracy > 25 || problem) {
      $("calibration-result").textContent = "A fresh fix with reported accuracy of 25 m or better is required. You can also enter surveyed coordinates.";
      return;
    }
    $(`point-${index}-lat`).value = latest.lat.toFixed(7);
    $(`point-${index}-lon`).value = latest.lon.toFixed(7);
    $("calibration-result").textContent = `Copied the fix for ${title.toLowerCase()} (reported accuracy ${latest.accuracy.toFixed(0)} m).`;
  });
  $("control-fields").append(fieldset);
}

function renderCalibration() {
  const state = activeCalibration();
  if (!state) {
    $("calibration-result").textContent = "";
    return;
  }
  state.points.forEach((point, index) => {
    for (const field of fields) $(`point-${index}-${field}`).value = point[field];
    $(`point-${index}-x`).max = activeSheet().width;
    $(`point-${index}-y`).max = activeSheet().height;
  });
  const error = residual(state.transform, state.points[2]);
  const summary = state.bundled ? "Bundled check uses generated reference coordinates." :
    error > 15 ? "Residual exceeds the 15 m trial threshold." : "Residual is within the 15 m trial threshold.";
  $("calibration-result").textContent = `Scale ${state.transform.scale.toFixed(3)} m/px · orientation ${state.transform.angle.toFixed(1)}° · validation residual ${error.toFixed(1)} m. ${summary}`;
}

map.on("click", event => {
  if (picking === null) return;
  const [x, y] = activeCalibration().transform.toPixel(event.latlng.lat, event.latlng.lng);
  const {width, height} = activeSheet();
  if (x < 0 || y < 0 || x > width || y > height) {
    $("map-note").textContent = "That tap is outside the image. Choose a point on the sheet.";
    return;
  }
  $(`point-${picking}-x`).value = x.toFixed(2);
  $(`point-${picking}-y`).value = y.toFixed(2);
  const field = $(`point-${picking}-lat`);
  picking = null;
  $("map-note").textContent = "Image position captured. Enter coordinates in the calibration panel.";
  field.focus();
});

$("calibration-form").addEventListener("submit", event => {
  event.preventDefault();
  const points = [0, 1, 2].map(i => Object.fromEntries(fields.map(f => [f, $(`point-${i}-${f}`).valueAsNumber])));
  try {
    if (points.slice(0, 2).some(p => Math.hypot(p.x - points[2].x, p.y - points[2].y) < 10)) {
      throw new Error("Choose a validation point separate from both calibration controls.");
    }
    calibrations.set(activeSheet().id, { points, transform: calibrate(...points), bundled: false });
    showMap();
    displayFix();
  } catch (error) {
    $("calibration-result").textContent = error.message;
  }
});
$("reset-calibration").addEventListener("click", () => {
  const sheet = activeSheet();
  calibrations.set(sheet.id, { points: sheet.points, transform: calibrate(...sheet.points), bundled: true });
  showMap();
});

$("mode").addEventListener("change", () => { showMap(); displayFix(); });
$("fit").addEventListener("click", () => {
  $("follow").checked = false;
  fitMap();
});
map.on("dragstart", () => { $("follow").checked = false; });
showMap();
fitMap();
fitted = true;
fetch("./maps/lyme.geojson").then(response => {
  if (!response.ok) throw new Error("Map data unavailable");
  return response.json();
}).then(data => geography.addData(data)).catch(() => {
  if (!activeSheet()) $("map-note").textContent = "Geographical data unavailable. Reopen online and check offline readiness.";
});

let watch = null;
let latest = null;
let problem = "";
const readingAge = () => latest ? Math.max(0, (Date.now() - latest.timestamp) / 1000) : null;
const quality = () => {
  if (problem) return ["GPS unavailable", "bad"];
  if (watch === null) return ["GPS stopped", ""];
  if (!latest) return ["Waiting for GPS fix", "warn"];
  if (readingAge() > 15) return ["Stale fix", "warn"];
  if (latest.accuracy > 25) return ["Low accuracy", "warn"];
  return ["Fresh fix", ""];
};

function displayFix() {
  const [status, tone] = quality();
  if ($("gps-status").textContent !== status) $("gps-status").textContent = status;
  $("gps-status").dataset.tone = tone;
  const sheet = activeSheet();
  const [x, y] = latest && sheet ? activeCalibration().transform.toPixel(latest.lat, latest.lon) : [0, 0];
  const outside = sheet && (x < 0 || y < 0 || x > sheet.width || y > sheet.height);
  const notes = problem || (latest && watch === null ? "Showing the last fix. Tracking is stopped." :
    "Trial thresholds are 15 s for age and 25 m for reported accuracy.");
  $("gps-note").textContent = notes + (outside ? " Position is outside this image sheet." : "");
  $("lat").textContent = latest ? latest.lat.toFixed(6) : "—";
  $("lon").textContent = latest ? latest.lon.toFixed(6) : "—";
  $("accuracy").textContent = latest ? `${latest.accuracy.toFixed(0)} m` : "—";
  $("age").textContent = latest ? `${readingAge().toFixed(0)} s` : "—";
  position.setStyle({ fillColor: tone ? "#b46313" : watch === null ? "#525955" : "#1461a0" });
}

const limit = 5000;
const recordsKey = "lyme-geo-field-records-v1";
let records = [];
let storageAvailable = true;
let lastSample = 0;
try {
  const saved = JSON.parse(localStorage.getItem(recordsKey) || "[]");
  if (Array.isArray(saved)) records = saved;
} catch {
  storageAvailable = false;
}

function showRecords() {
  $("record-info").textContent = `${records.length} of ${limit} records · ${storageAvailable ? "stored in this browser" : "in memory only, export before closing"}`;
  $("export").disabled = $("clear-records").disabled = !records.length;
}
function saveRecords() {
  try { localStorage.setItem(recordsKey, JSON.stringify(records)); }
  catch { storageAvailable = false; }
  showRecords();
}
function saveRecord(record) {
  if (records.length >= limit) {
    $("record").checked = false;
    $("record-status").textContent = "Record limit reached. Export and clear before recording more.";
    return;
  }
  records.push(record);
  saveRecords();
}

function onFix(fix) {
  if (watch === null) return;
  problem = "";
  const { latitude: lat, longitude: lon, accuracy } = fix.coords;
  latest = { lat, lon, accuracy, timestamp: fix.timestamp };
  position.setLatLng([lat, lon]).addTo(map);
  accuracyCircle.setLatLng([lat, lon]).setRadius(accuracy).addTo(map);
  if ($("follow").checked && readingAge() <= 15) map.panTo([lat, lon], { animate: false });
  if ($("record").checked && readingAge() <= 15 && fix.timestamp - lastSample >= 3000) {
    saveRecord({ kind: "sample", ...latest });
    lastSample = fix.timestamp;
  }
  displayFix();
}

$("start").addEventListener("click", () => {
  if (!isSecureContext || !navigator.geolocation) {
    problem = "GPS requires HTTPS on a phone or localhost on the development computer.";
    displayFix();
    return;
  }
  latest = null;
  problem = "";
  position.remove();
  accuracyCircle.remove();
  watch = navigator.geolocation.watchPosition(onFix, error => {
    if (watch === null) return;
    problem = [null, "Permission denied. Allow location in this browser's settings and try again.",
      "Location unavailable. Try outside with a clear view of the sky.", "Location timed out. The browser is still waiting for a fix."][error.code] || "Location unavailable.";
    if (error.code === 1) stopTracking();
    displayFix();
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  $("start").disabled = true;
  $("stop").disabled = false;
  displayFix();
});

function stopTracking() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = null;
  $("start").disabled = false;
  $("stop").disabled = true;
  displayFix();
}
$("stop").addEventListener("click", () => { problem = ""; stopTracking(); });
$("follow").addEventListener("change", () => {
  if ($("follow").checked && latest && readingAge() <= 15 && watch !== null && !problem) map.panTo([latest.lat, latest.lon]);
});
setInterval(displayFix, 1000);

function addLandmark(record) {
  const pin = L.circleMarker([record.lat, record.lon], { radius: 5, color: "#643db1", fillOpacity: .7 });
  const label = document.createElement("span");
  label.textContent = record.name;
  pin.bindTooltip(label);
  landmarks.addLayer(pin);
}
$("landmark-fix").addEventListener("click", () => {
  if (!latest) {
    $("record-status").textContent = "Start GPS or enter landmark coordinates manually.";
    return;
  }
  $("landmark-lat").value = latest.lat.toFixed(7);
  $("landmark-lon").value = latest.lon.toFixed(7);
  $("record-status").textContent = `Copied the latest fix (${readingAge().toFixed(0)} s old, ${latest.accuracy.toFixed(0)} m accuracy). Check before saving.`;
});
$("landmark").addEventListener("submit", event => {
  event.preventDefault();
  if (records.length >= limit) {
    $("record-status").textContent = "Record limit reached. Export and clear first.";
    return;
  }
  const name = $("landmark-name").value.trim();
  if (!name) {
    $("record-status").textContent = "Enter a landmark name.";
    $("landmark-name").focus();
    return;
  }
  const record = { kind: "landmark", name, lat: $("landmark-lat").valueAsNumber,
    lon: $("landmark-lon").valueAsNumber, timestamp: Date.now() };
  saveRecord(record);
  addLandmark(record);
  event.target.reset();
  $("record-status").textContent = "Landmark saved locally.";
});

$("export").addEventListener("click", () => {
  const escapeName = name => '"' + (/^[=+@\-\s]/.test(name) ? "'" : "") + name.replaceAll('"', '""') + '"';
  const rows = records.map(r => [r.kind, new Date(r.timestamp).toISOString(), r.lat, r.lon,
    r.accuracy ?? "", escapeName(r.name ?? "")].join(","));
  const url = URL.createObjectURL(new Blob(["type,time_utc,latitude,longitude,accuracy_m,name\r\n",
    rows.join("\r\n"), "\r\n"], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "lyme-field-records.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});
$("clear-records").addEventListener("click", () => {
  if (!confirm("Clear all local GPS samples and landmarks? Export first to keep a copy.")) return;
  records = [];
  lastSample = 0;
  landmarks.clearLayers();
  saveRecords();
  $("record-status").textContent = storageAvailable ? "Local records cleared." : "In-memory records cleared. Browser storage could not be updated.";
});
for (const record of records) if (record.kind === "landmark") addLandmark(record);
showRecords();

let installing;
if ("serviceWorker" in navigator && isSecureContext) {
  installing = navigator.serviceWorker.register("./sw.js").catch(() => null);
}
$("offline").addEventListener("click", async () => {
  const status = $("offline-status");
  status.textContent = "Checking all required files…";
  const registration = await installing;
  if (!registration) {
    status.textContent = "Offline preparation unavailable. Open this experiment over HTTPS or localhost.";
    return;
  }
  if (!navigator.serviceWorker.controller) {
    status.textContent = "Offline preparation is installing. Wait a few seconds, reload online and check again.";
    return;
  }
  const channel = new MessageChannel();
  const timeout = setTimeout(() => {
    status.textContent = "The offline check did not respond. Reload online and retry.";
  }, 4000);
  channel.port1.onmessage = event => {
    clearTimeout(timeout);
    channel.port1.close();
    status.textContent = event.data.missing.length ?
      `Offline files missing: ${event.data.missing.join(", ")}. Reopen online before travelling.` :
      `Ready offline · ${event.data.count} required files verified. Now repeat the test in Airplane Mode.`;
  };
  navigator.serviceWorker.controller.postMessage("check-offline", [channel.port2]);
});
