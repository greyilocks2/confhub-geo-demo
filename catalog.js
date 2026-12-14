globalThis.readFieldCatalog = function readCatalog(data) {
  if (!Array.isArray(data?.maps) || !data.maps.length) throw new Error("Configure at least one map.");
  const ids = new Set();
  for (const map of data.maps) {
    if (!map || !/^[a-z0-9-]+$/.test(map.id ?? "") || ids.has(map.id) || typeof map.name !== "string" || !map.name.trim() ||
        !/^maps\/[a-zA-Z0-9_.\/-]+$/.test(map.file ?? "") || map.file.includes("..") ||
        typeof map.source?.attribution !== "string" || !map.source.attribution.trim() || !["vector", "image"].includes(map.kind)) {
      throw new Error("Each map needs a unique ID, name, local asset and attribution.");
    }
    ids.add(map.id);
    if (map.kind === "vector") {
      const [south, west, north, east] = map.bounds ?? [];
      if (!(south >= -85 && south < north && north <= 85 && west >= -180 && west < east && east <= 180)) {
        throw new Error(`Invalid coverage for ${map.name}.`);
      }
    } else if (![map.width, map.height].every(n => Number.isInteger(n) && n > 0) ||
        !map.revision || (map.points !== undefined && !Array.isArray(map.points)) ||
        (map.referenceLatitude !== undefined && !(Number.isFinite(map.referenceLatitude) && Math.abs(map.referenceLatitude) <= 85))) {
      throw new Error(`Configure intrinsic dimensions and an artwork revision for ${map.name}.`);
    }
  }
  return data.maps;
};
