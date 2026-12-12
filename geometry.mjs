const radians = Math.PI / 180;
const origin = [53.3381, -2.0547];
const metresPerRadian = 6378137 * Math.cos(origin[0] * radians);
const mercator = lat => Math.asinh(Math.tan(lat * radians));

export function project(lat, lon) {
  return [
    metresPerRadian * (lon - origin[1]) * radians,
    metresPerRadian * (mercator(lat) - mercator(origin[0])),
  ];
}

export function unproject(east, north) {
  return [
    Math.atan(Math.sinh(north / metresPerRadian + mercator(origin[0]))) / radians,
    origin[1] + east / metresPerRadian / radians,
  ];
}

export function calibrate(first, second) {
  const [east, north] = project(first.lat, first.lon);
  const [nextEast, nextNorth] = project(second.lat, second.lon);
  const dx = second.x - first.x;
  const dy = first.y - second.y;
  const de = nextEast - east;
  const dn = nextNorth - north;
  const baseline = Math.hypot(dx, dy);
  if (!(baseline >= 10 && Math.hypot(de, dn) >= 15)) {
    throw new Error("Choose controls at least 10 pixels and 15 metres apart.");
  }
  const squared = baseline ** 2;
  const a = (dx * de + dy * dn) / squared;
  const b = (dx * dn - dy * de) / squared;
  const scale = Math.hypot(a, b);
  return {
    scale,
    angle: Math.atan2(b, a) / radians,
    toGeo(x, y) {
      const offsetX = x - first.x;
      const offsetY = first.y - y;
      return unproject(east + a * offsetX - b * offsetY, north + b * offsetX + a * offsetY);
    },
    toPixel(lat, lon) {
      const [e, n] = project(lat, lon);
      const scaleSquared = scale ** 2;
      return [
        first.x + (a * (e - east) + b * (n - north)) / scaleSquared,
        first.y - (a * (n - north) - b * (e - east)) / scaleSquared,
      ];
    },
  };
}

export function residual(calibration, point) {
  const [expectedEast, expectedNorth] = project(point.lat, point.lon);
  const [actualEast, actualNorth] = project(...calibration.toGeo(point.x, point.y));
  return Math.hypot(actualEast - expectedEast, actualNorth - expectedNorth);
}
