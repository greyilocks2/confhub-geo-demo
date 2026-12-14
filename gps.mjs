export function fixAge(fix, now = Date.now()) {
  return Math.max(0, (now - fix.timestamp) / 1000);
}

export function gpsTracker(geolocation, changed, received) {
  let token;
  let problem = "";
  let latest = null;
  function stop(error = "") {
    const previous = token;
    token = null;
    problem = error;
    if (previous?.watch != null) geolocation.clearWatch(previous.watch);
    changed();
  }
  return {
    get latest() { return latest; },
    get active() { return Boolean(token); },
    status() {
      if (problem) return problem;
      if (!token) return "GPS stopped";
      if (!latest) return "Waiting for GPS fix";
      if (fixAge(latest) > 15) return "GPS active · last fix is stale";
      return "GPS active";
    },
    fresh() { return token && !problem && latest && fixAge(latest) <= 15 ? latest : null; },
    toggle() {
      if (token) return stop();
      if (!geolocation) return stop("GPS unavailable · use HTTPS or localhost");
      latest = null;
      problem = "";
      const current = token = {};
      try {
        current.watch = geolocation.watchPosition(position => {
          if (token !== current) return;
          const { latitude: lat, longitude: lon, accuracy } = position.coords;
          if (![lat, lon, position.timestamp].every(Number.isFinite)) return;
          latest = { lat, lon, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null, timestamp: position.timestamp };
          problem = "";
          received(latest);
          changed();
        }, error => {
          if (token !== current) return;
          if (error.code === 1) return stop("GPS permission denied");
          problem = error.code === 3 ? "GPS timed out · still waiting" : "GPS unavailable · still trying";
          changed();
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
        if (token !== current) geolocation.clearWatch(current.watch);
      } catch {
        stop("GPS unavailable · could not start acquisition");
      }
      changed();
    },
  };
}
