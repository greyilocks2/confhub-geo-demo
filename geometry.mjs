const radians = Math.PI / 180;
const earthRadius = 6378137;
const mercator = lat => Math.asinh(Math.tan(lat * radians));

export function distance(a, b) {
  const dLat = (b.lat - a.lat) * radians;
  const dLon = (b.lon - a.lon) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) *
    Math.cos(b.lat * radians) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function calibrate(first, second, referenceLatitude = first.lat) {
  const factor = earthRadius * Math.cos(referenceLatitude * radians);
  const northOrigin = mercator(first.lat);
  const project = (lat, lon) => [
    factor * (lon - first.lon) * radians,
    factor * (mercator(lat) - northOrigin),
  ];
  const [de, dn] = project(second.lat, second.lon);
  const dx = second.x - first.x;
  const dy = first.y - second.y;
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
      const east = a * offsetX - b * offsetY;
      const north = b * offsetX + a * offsetY;
      return [
        Math.atan(Math.sinh(north / factor + northOrigin)) / radians,
        first.lon + east / factor / radians,
      ];
    },
    toPixel(lat, lon) {
      const [east, north] = project(lat, lon);
      return [
        first.x + (a * east + b * north) / scale ** 2,
        first.y - (a * north - b * east) / scale ** 2,
      ];
    },
  };
}

export function residual(transform, point) {
  const [lat, lon] = transform.toGeo(point.x, point.y);
  return distance(point, { lat, lon });
}

export function coverage(map, transform, { lat, lon }) {
  if (map.kind === "image") {
    if (!transform) return null;
    const [x, y] = transform.toPixel(lat, lon);
    return x >= -1e-7 && x <= map.width + 1e-7 && y >= -1e-7 && y <= map.height + 1e-7;
  }
  const [south, west, north, east] = map.bounds;
  return lat >= south && lat <= north && lon >= west && lon <= east;
}
