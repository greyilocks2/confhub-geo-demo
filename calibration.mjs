import { calibrate, distance, residual } from "./geometry.mjs";

export function calibrationState(sheet, points) {
  const [a, b, ...checks] = points;
  for (const point of points.filter(Boolean)) {
    if (!(point.x >= 0 && point.x <= sheet.width && point.y >= 0 && point.y <= sheet.height &&
          point.lat >= -85 && point.lat <= 85 && point.lon >= -180 && point.lon <= 180)) {
      throw new Error("Enter coordinates within the image and supported geographical range.");
    }
  }
  const transform = a && b ? calibrate(a, b, sheet.referenceLatitude) : null;
  const errors = [];
  const generatedChecks = [];
  const bundled = sheet.validation === "generated" ? (sheet.points ?? []).slice(2) : [];
  for (const point of checks.filter(Boolean)) {
    if (!transform) throw new Error("Complete both controls before adding a check.");
    if ([a, b].some(control =>
      Math.hypot(control.x - point.x, control.y - point.y) < 10 || distance(control, point) < 1
    )) throw new Error("Choose a separate landmark for the independent check.");
    errors.push(residual(transform, point));
    generatedChecks.push(bundled.some(original => original &&
      ["x", "y", "lat", "lon"].every(field => original[field] === point[field])));
  }
  const label = transform ? generatedChecks.includes(false) ? "Independently checked" : "Calibrated with two references"
    : a || b ? "Partially calibrated" : "Uncalibrated";
  return { points, generatedChecks, transform, errors, label };
}
