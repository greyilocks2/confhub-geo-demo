export const recordsKey = "lyme-geo-field-records-v1";
export const limit = 5000;

export function openRecords(storage) {
  function read() {
    const data = JSON.parse(storage.getItem(recordsKey) ?? "[]");
    if (!Array.isArray(data)) throw new Error("Invalid saved records.");
    return data;
  }
  let saved = [];
  let pending = [];
  let available = true;
  try { saved = read(); } catch { available = false; }
  return {
    get items() { return saved.concat(pending); },
    get available() { return available; },
    append(record) {
      try {
        saved = read();
        if (saved.length + pending.length >= limit) return false;
        const updated = [...saved, ...pending, record];
        storage.setItem(recordsKey, JSON.stringify(updated));
        saved = updated;
        pending = [];
        available = true;
      } catch {
        available = false;
        if (saved.length + pending.length >= limit) return false;
        pending.push(record);
      }
      return true;
    },
    refresh() {
      try { saved = read(); } catch { available = false; }
    },
    clear(expected) {
      try {
        const stored = read();
        if (JSON.stringify(stored.concat(pending)) !== JSON.stringify(expected)) {
          saved = stored;
          return false;
        }
        storage.removeItem(recordsKey);
        saved = pending = [];
        available = true;
        return true;
      } catch {
        available = false;
        return false;
      }
    },
  };
}

export function tracker(append) {
  let started = null;
  let lastSample = -Infinity;
  let elapsed = 0;
  function stop() {
    if (started !== null) elapsed = Date.now() - started;
    started = null;
  }
  return {
    get active() { return started !== null; },
    duration(now = Date.now()) { return started === null ? elapsed : Math.max(0, now - started); },
    set enabled(value) {
      if (!value) return stop();
      started = Date.now();
      elapsed = 0;
      lastSample = -Infinity;
    },
    sample(fix) {
      if (started === null || fix.timestamp - lastSample < 3000) return null;
      if (!append({ kind: "sample", ...fix })) {
        stop();
        return false;
      }
      lastSample = fix.timestamp;
      return true;
    },
  };
}

export function recordsCSV(records, extended = true) {
  const name = value => '"' + (/^[=+@\-\s]/.test(value) ? "'" : "") + value.replaceAll('"', '""') + '"';
  const date = timestamp => Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
  const header = "type,time_utc,latitude,longitude,accuracy_m,name" +
    (extended ? ",fix_time_utc,capture_time_utc" : "");
  const rows = records.map(r => {
    const cells = [r.kind, date(r.timestamp), r.lat, r.lon, r.accuracy ?? "", name(r.name ?? "")];
    if (extended) cells.push(date(r.kind === "sample" ? r.timestamp : r.fixTimestamp),
      date(r.captureTimestamp ?? (r.kind === "landmark" ? r.timestamp : null)));
    return cells.join(",");
  });
  return [header, ...rows, ""].join("\r\n");
}
