export const maxGPXBytes = 8 * 1024 * 1024;

export function parseGPX(xml, Parser = DOMParser) {
  if (/<!DOCTYPE/i.test(xml)) throw new Error("GPX files with a document type are unsupported.");
  const root = new Parser().parseFromString(xml, "application/xml").documentElement;
  if (root.localName !== "gpx") throw new Error("Choose a valid GPX document.");
  const children = (node, name) => [...node.children].filter(child => child.localName === name);
  const content = (node, name) => children(node, name)[0]?.textContent.trim();
  const points = [];
  for (const track of children(root, "trk")) {
    for (const segment of children(track, "trkseg")) {
      for (const node of children(segment, "trkpt")) {
        const lat = Number(node.getAttribute("lat")?.trim() || NaN);
        const lon = Number(node.getAttribute("lon")?.trim() || NaN);
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) {
          throw new Error("A track point has invalid coordinates.");
        }
        const time = content(node, "time");
        const timestamp = time && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(time) ? Date.parse(time) : NaN;
        const extensions = children(node, "extensions")[0];
        const accuracyValue = extensions && content(extensions, "accuracy");
        const accuracy = Number(accuracyValue || NaN);
        points.push({
          lat, lon, timestamp: Number.isFinite(timestamp) ? timestamp : null,
          accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
        });
        if (points.length > 100000) throw new Error("Choose a GPX with at most 100,000 track points.");
      }
    }
  }
  if (!points.length) throw new Error("The GPX contains no track points.");
  return points;
}

export function replayTimeline(points) {
  let elapsed = 0;
  return points.map((point, index) => {
    const previous = points[index - 1]?.timestamp;
    const delta = Number.isFinite(previous) && Number.isFinite(point.timestamp) ? point.timestamp - previous : NaN;
    if (index) elapsed += delta > 0 ? delta : 1000;
    return elapsed;
  });
}

export function replayPlayer(changed, clock = () => performance.now()) {
  let points = [];
  let timeline = [];
  let index = 0;
  let elapsed = 0;
  let speed = 1;
  let started = null;
  let timer;
  function stop() {
    clearInterval(timer);
    started = null;
  }
  const total = () => timeline.at(-1) ?? 0;
  const elapsedAt = now => started === null ? elapsed : elapsed + (now - started) * speed;
  function setElapsed(value) {
    elapsed = Math.max(0, Math.min(total(), value));
    let first = 0;
    let end = timeline.length;
    while (first < end) {
      const middle = Math.floor((first + end) / 2);
      if (timeline[middle] <= elapsed) first = middle + 1;
      else end = middle;
    }
    index = Math.max(0, first - 1);
  }
  function seek(value, now) {
    if (!points.length || !Number.isFinite(value)) return;
    setElapsed(value);
    if (started !== null) started = now;
    changed();
  }
  function tick() {
    if (started === null) return;
    const now = clock();
    setElapsed(elapsedAt(now));
    started = now;
    if (elapsed >= total()) stop();
    changed();
  }
  return {
    get point() { return points[index]; },
    get index() { return index; },
    get count() { return points.length; },
    get elapsed() { return elapsed; },
    get total() { return total(); },
    get running() { return started !== null; },
    load(data) {
      stop();
      points = data;
      timeline = replayTimeline(data);
      index = elapsed = 0;
      changed();
    },
    playPause() {
      if (started !== null) {
        tick();
        stop();
      } else if (index < points.length - 1) {
        started = clock();
        timer = setInterval(tick, 100);
      }
      changed();
    },
    step() {
      stop();
      if (index < points.length - 1) elapsed = timeline[++index];
      changed();
    },
    seek(value) {
      seek(value, clock());
    },
    jump(delta) {
      const now = clock();
      seek(Math.min(total(), elapsedAt(now)) + delta, now);
    },
    set speed(value) {
      if (!(Number.isFinite(value) && value > 0)) return;
      tick();
      speed = value;
    },
  };
}
