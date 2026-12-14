import { calibrationState } from "./calibration.mjs";

const $ = id => document.getElementById(id);
const keys = ["x", "y", "lat", "lon"];
const definitions = [
  ["x", "Image X (px)", 0, "width"], ["y", "Image Y (px)", 0, "height"],
  ["lat", "Latitude", -85, 85], ["lon", "Longitude", -180, 180],
];

export function calibrationPanel(view, freshFix, updated, notice) {
  const inputs = $("control-fields");
  const status = $("calibration-result");
  const values = new Map();
  let sheet;
  const key = map => `confhub-field-calibration:${map.id}:${map.revision}`;
  function bundled() {
    try { return calibrationState(sheet, sheet.points ?? []); }
    catch (error) {
      return { ...calibrationState(sheet, []), warning: "Bundled controls could not be used. " + error.message };
    }
  }

  function setSheet(map) {
    sheet = map.kind === "image" ? map : null;
    $("calibration-form").hidden = !sheet;
    if (!sheet) {
      status.textContent = "The geographical vector view already uses geographical coordinates.";
      return null;
    }
    const id = key(sheet);
    if (!values.has(id)) {
      let state = bundled();
      try {
        const saved = JSON.parse(localStorage.getItem(id));
        if (Array.isArray(saved?.points)) state = calibrationState(sheet, saved.points);
      } catch { /* Use the bundled controls if local storage is unavailable or invalid. */ }
      values.set(id, state);
    }
    render(values.get(id));
    return values.get(id);
  }

  function addPoint(point) {
    const index = inputs.children.length;
    const label = index < 2 ? `Control ${index === 0 ? "A" : "B"}` : `Validation point ${index - 1}`;
    const fieldset = document.createElement("fieldset");
    fieldset.innerHTML = `<legend>${label}</legend><div class="pixel-fields"></div>
      <div class="actions"><button type="button">Pick on map</button><button type="button">Use fresh GPS fix</button></div>`;
    const grid = fieldset.querySelector(".pixel-fields");
    for (const [name, title, min, max] of definitions) {
      const field = document.createElement("label");
      field.textContent = title;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", name, step: "any", inputMode: "decimal",
        min, max: typeof max === "string" ? sheet[max] : max, value: point?.[name] ?? "" });
      field.append(input);
      grid.append(field);
    }
    const [x, y, lat, lon] = grid.querySelectorAll("input");
    const [pick, fix] = fieldset.querySelectorAll("button");
    pick.addEventListener("click", () => {
      notice(`Select the image position for ${label.toLowerCase()}.`);
      view.pick((pixelX, pixelY) => {
        x.value = pixelX.toFixed(2);
        y.value = pixelY.toFixed(2);
        notice("Image position captured. Enter its geographical coordinates.");
        lat.focus();
      });
    });
    fix.addEventListener("click", () => {
      const position = freshFix();
      if (!position) {
        status.textContent = "A fresh live GPS fix is required. You can also enter known coordinates.";
        return;
      }
      lat.value = position.lat.toFixed(7);
      lon.value = position.lon.toFixed(7);
      status.textContent = `Copied ${label.toLowerCase()} · reported accuracy ${position.accuracy == null ? "unknown" : position.accuracy.toFixed(1) + " m"}. Save to apply.`;
    });
    inputs.append(fieldset);
  }

  function render(state) {
    inputs.replaceChildren();
    for (let index = 0; index < Math.max(3, state.points.length); index++) addPoint(state.points[index]);
    const fit = state.transform;
    const fitText = fit ? ` · ${fit.scale.toFixed(3)} m/px · orientation ${fit.angle.toFixed(1)}°` : "";
    const validation = state.errors.map((error, i) => `Check ${i + 1}: ${error.toFixed(2)} m${state.generatedChecks[i] ? " (generated reference)" : ""}`).join(" · ");
    status.textContent = state.label + fitText + (validation ? `. ${validation}.` : ".");
    if (state.warning) status.textContent += " " + state.warning;
  }

  function save(state) {
    const id = key(sheet);
    values.set(id, state);
    let persisted = true;
    try {
      localStorage.setItem(id, JSON.stringify({ points: state.points }));
    } catch { persisted = false; }
    render(state);
    if (!persisted) status.textContent += " Saved for this page only. Browser storage is unavailable.";
    updated(state);
  }
  $("add-check").addEventListener("click", () => {
    addPoint();
    inputs.lastElementChild.querySelector("input").focus();
  });
  $("reset-calibration").addEventListener("click", () => save(bundled()));
  $("calibration-form").addEventListener("submit", event => {
    event.preventDefault();
    try {
      const points = [...inputs.children].map(fieldset => {
        const fields = [...fieldset.querySelectorAll("input")];
        if (fields.every(field => !field.value && field.validity.valid)) return null;
        const invalid = fields.find(field => !field.value || !field.validity.valid);
        if (invalid) {
          invalid.focus();
          throw new Error("Complete all four values for each point you enter, or leave the whole point blank.");
        }
        return Object.fromEntries(fields.map((field, i) => [keys[i], field.valueAsNumber]));
      });
      while (points.length && !points.at(-1)) points.pop();
      save(calibrationState(sheet, points));
    } catch (error) {
      status.textContent = error.message;
    }
  });

  return { setSheet };
}
