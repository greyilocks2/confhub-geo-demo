import { coverage } from "./geometry.mjs";

const colours = { park: "#c7dbaa", wood: "#a6c28c", water: "#82b8c6", building: "#a58c77",
  road: "#8f7952", path: "#867047", stream: "#68a6b8" };

export function mapView(L, element, preview, status, dragged, viewportChanged) {
  const map = L.map(element, { zoomAnimation: false, maxZoom: 20 }).setView([0, 0], 2);
  L.control.scale({ imperial: false }).addTo(map);
  map.createPane("sheetPane").style.zIndex = 350;
  map.on("dragstart", dragged);
  map.on("moveend zoomend resize", viewportChanged);
  const pin = L.circleMarker([0, 0], { pane: "markerPane", radius: 7, weight: 3, color: "white",
    fillColor: "#1461a0", fillOpacity: 1 });
  pin.bindTooltip("Position");
  const accuracy = L.circle([0, 0], { color: "#236aa4", weight: 1, fillOpacity: .13, interactive: false });
  const landmarks = L.layerGroup().addTo(map);
  const vectors = new Map();
  let layer;
  let sheet;
  let transform;
  let picking;
  let bounds;
  let suppression = "No geographical position";
  let records = [];

  const getVector = file => {
    if (!vectors.has(file)) vectors.set(file, fetch(file).then(response => {
      if (!response.ok) throw new Error("Map data unavailable.");
      return response.json();
    }).catch(error => {
      vectors.delete(file);
      throw error;
    }));
    return vectors.get(file);
  };
  const ImageLayer = L.Layer.extend({
    onAdd() {
      this.image = L.DomUtil.create("img", "sheet-art", this.getPane("sheetPane"));
      this.image.alt = "";
      this.image.src = this.sheet.file;
      this.image.width = this.sheet.width;
      this.image.height = this.sheet.height;
      this.image.onerror = () => status("Image unavailable. Reopen online and check offline readiness.");
      this.reset();
    },
    onRemove() { this.image.onerror = null; this.image.remove(); },
    getEvents() { return { zoom: this.reset, viewreset: this.reset, moveend: this.reset }; },
    reset() {
      const project = (x, y) => {
        const point = map.project(this.transform.toGeo(x, y));
        return point.subtract(map.getPixelOrigin());
      };
      const origin = project(0, 0);
      const right = project(this.sheet.width, 0).subtract(origin).divideBy(this.sheet.width);
      const bottom = project(0, this.sheet.height).subtract(origin).divideBy(this.sheet.height);
      this.image.style.transform = `matrix(${right.x},${right.y},${bottom.x},${bottom.y},${origin.x},${origin.y})`;
    },
  });

  function finishPick(x, y) {
    if (!(x >= 0 && y >= 0 && x <= sheet.width && y <= sheet.height)) {
      status("That point is outside the image. Choose a point on the sheet.");
      return;
    }
    const callback = picking;
    picking = null;
    callback(x, y);
  }
  map.on("click", event => {
    if (picking && transform) finishPick(...transform.toPixel(event.latlng.lat, event.latlng.lng));
  });
  preview.addEventListener("click", event => {
    if (!picking || !preview.naturalWidth) return;
    const rect = preview.getBoundingClientRect();
    finishPick((event.clientX - rect.left) * sheet.width / rect.width,
      (event.clientY - rect.top) * sheet.height / rect.height);
  });

  function fit() {
    if (bounds) map.fitBounds(bounds, { padding: [12, 12], maxZoom: 19 });
  }
  function drawLandmarks() {
    landmarks.clearLayers();
    for (const record of records) {
      if (record.kind !== "landmark" || !sheet || !coverage(sheet, transform, record)) continue;
      const label = document.createElement("span");
      label.textContent = record.name;
      landmarks.addLayer(L.circleMarker([record.lat, record.lon], { radius: 5, color: "#643db1" }).bindTooltip(label));
    }
  }

  return {
    show(next, calibration) {
      picking = null;
      layer?.remove();
      sheet = next;
      transform = calibration?.transform;
      const unplaced = sheet.kind === "image" && !transform;
      preview.hidden = !unplaced;
      element.hidden = unplaced;
      bounds = null;
      if (unplaced) {
        preview.src = sheet.file;
        preview.alt = sheet.name;
        preview.onerror = () => status("Image unavailable. Reopen online and check offline readiness.");
      } else {
        map.invalidateSize();
        if (sheet.kind === "vector") {
          const [south, west, north, east] = sheet.bounds;
          bounds = L.latLngBounds([south, west], [north, east]);
          const selectedLayer = L.geoJSON(null, {
            style(feature) {
              const kind = feature.properties?.kind;
              return { color: colours[kind] ?? "#637561", fillOpacity: .65, weight: kind === "road" ? 3 : 1.6,
                dashArray: kind === "path" ? "4 4" : undefined, interactive: false };
            },
            pointToLayer: (_, latlng) => L.circleMarker(latlng, { radius: 3, interactive: false }),
          });
          layer = selectedLayer.addTo(map);
          getVector(sheet.file).then(data => selectedLayer.addData(data)).catch(() => {
            if (layer === selectedLayer) status("Map data unavailable. Reopen online and check offline readiness.");
          });
        } else {
          bounds = L.latLngBounds([[0, 0], [sheet.width, 0], [0, sheet.height], [sheet.width, sheet.height]]
            .map(([x, y]) => transform.toGeo(x, y)));
          layer = new ImageLayer();
          layer.sheet = sheet;
          layer.transform = transform;
          layer.addTo(map);
        }
        fit();
      }
      drawLandmarks();
    },
    fit,
    pick(callback) {
      picking = callback;
      (element.hidden ? preview : element).scrollIntoView({ block: "center" });
    },
    setLandmarks(items) {
      records = items;
      drawLandmarks();
    },
    get coverageBounds() {
      return bounds && [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];
    },
    markerStatus() {
      if (suppression) return suppression;
      if (!map.hasLayer(pin) || !pin.getElement()?.isConnected) return "Marker layer did not render";
      const { x, y } = map.latLngToContainerPoint(pin.getLatLng());
      const size = map.getSize();
      const radius = pin.getRadius() + pin.options.weight / 2;
      if (x + radius <= 0 || y + radius <= 0 || x - radius >= size.x || y - radius >= size.y) {
        return "Within coverage, outside the current viewport";
      }
      if (x - radius < 0 || y - radius < 0 || x + radius > size.x || y + radius > size.y) {
        return "Visible, partly clipped by the viewport";
      }
      return "Visible within coverage and viewport";
    },
    position(point, follow, source) {
      const inside = point && sheet ? coverage(sheet, transform, point) : null;
      suppression = !point ? "No geographical position" : inside === null ? "Image map has no calibration" :
        !inside ? `Outside ${sheet.kind} map coverage` : "";
      if (!inside) {
        pin.remove();
        accuracy.remove();
        return inside;
      }
      const coordinates = [point.lat, point.lon];
      pin.setLatLng(coordinates).setTooltipContent(source).addTo(map);
      if (point.accuracy == null) accuracy.remove();
      else accuracy.setLatLng(coordinates).setRadius(point.accuracy).addTo(map).bringToFront();
      if (follow) map.panTo(coordinates, { animate: false });
      return inside;
    },
  };
}
