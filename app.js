/* app.js - two-point georeference.
 *
 * Left pane: an image in pixel index space, x = col, y = row, origin at the
 * outer corner of the top-left pixel. Right pane: a georeferenced map.
 * Two matched clicks (A, B) give an extent; a third (C) checks it.
 * All CRS work goes through crs.js; this file never calls proj4 directly.
 */
"use strict";
const $ = id => document.getElementById(id);
const COL = { A: "var(--a)", B: "var(--b)", C: "var(--c)" };
const S = { W: 0, H: 0, name: "image.png", path: "image.png", url: null, example: null, active: "A", sol: null,
  pts: { A: { img: null, map: null }, B: { img: null, map: null }, C: { img: null, map: null } } };

/* ---------- the two panes ---------- */
const imgMap = L.map("img", { crs: L.CRS.Simple, minZoom: -8, maxZoom: 7, zoomSnap: 0.25, attributionControl: false });
imgMap.setView([0, 0], 0);
const refMap = L.map("ref", { worldCopyJump: true, zoomSnap: 0.25, zoomDelta: 1 }).setView([20, 10], 2);
const imagery = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  { maxZoom: 19, attribution: "Imagery: Esri, Maxar, Earthstar Geographics" }).addTo(refMap);
const streets = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  { maxZoom: 19, attribution: "Map data: OpenStreetMap contributors" });
L.control.layers({ "Imagery": imagery, "Streets": streets }, null, { collapsed: false }).addTo(refMap);
L.control.scale({ imperial: false }).addTo(refMap);

let imgLayer = null;
const marks = { img: {}, map: {} };
const ghostImg = L.circleMarker([0, 0], { radius: 8, weight: 2, dashArray: "3 3", fill: false, interactive: false, color: "#888" });
const ghostRef = L.circleMarker([0, 0], { radius: 8, weight: 2, dashArray: "3 3", fill: false, interactive: false, color: "#fff" });
const predC = L.circleMarker([0, 0], { radius: 9, weight: 2, fill: false, interactive: false, color: "#f0a93b" });
const missLine = L.polyline([], { weight: 2, dashArray: "4 4", color: "#f0a93b", interactive: false });
/* the same check seen from the image side: where the fit puts C's map position, inside the image or not */
const predCImg = L.circleMarker([0, 0], { radius: 9, weight: 2, fill: false, interactive: false, color: "#f0a93b" });
const missLineImg = L.polyline([], { weight: 2, dashArray: "4 4", color: "#f0a93b", interactive: false });

/* ---------- overlay: the image drawn on the reference map through a triangle mesh ----------
 * Each mesh vertex is taken image -> CRS -> lon/lat -> screen, so the picture bends the way the
 * CRS says it should (a lon/lat world image stretches correctly onto Web Mercator). */
const MeshOverlay = L.Layer.extend({
  initialize() { this._op = 0; this._n = 24; this._img = null; this._fn = null; },
  onAdd(map) {
    this._cv = L.DomUtil.create("canvas", "mesh leaflet-zoom-hide");
    map.getPanes().overlayPane.appendChild(this._cv);
    map.on("moveend zoomend viewreset resize", this._draw, this); this._draw();
  },
  onRemove(map) { map.off("moveend zoomend viewreset resize", this._draw, this); this._cv.remove(); this._cv = null; },
  setImage(img, w, h) { this._img = img; this._w = w; this._h = h; this._draw(); },
  setMapping(fn) { this._fn = fn; this._draw(); },
  setOpacity(o) { this._op = o; this._draw(); },
  _draw() {
    if (!this._map || !this._cv) return;
    const map = this._map, size = map.getSize(), dpr = window.devicePixelRatio || 1, cv = this._cv;
    L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
    cv.width = Math.round(size.x * dpr); cv.height = Math.round(size.y * dpr);
    cv.style.width = size.x + "px"; cv.style.height = size.y + "px"; cv.style.opacity = this._op;
    if (!this._img || !this._fn || this._op <= 0) return;
    const ctx = cv.getContext("2d"), n = this._n, W = this._w, H = this._h, P = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = i / n * W, v = j / n * H; let ll = null;
      try { ll = this._fn(u, v); } catch (e) { ll = null; }
      if (!ll || !isFinite(ll[0]) || !isFinite(ll[1])) { P.push(null); continue; }
      const p = map.latLngToContainerPoint([Math.max(-85.05, Math.min(85.05, ll[1])), ll[0]]);
      P.push([u, v, p.x, p.y]);
    }
    const k = (i, j) => P[j * (n + 1) + i];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = k(i, j), b = k(i + 1, j), c = k(i, j + 1), d = k(i + 1, j + 1);
      if (!a || !b || !c || !d) continue;
      const xs = [a[2], b[2], c[2], d[2]], ys = [a[3], b[3], c[3], d[3]];
      if (Math.max(...xs) < 0 || Math.min(...xs) > size.x || Math.max(...ys) < 0 || Math.min(...ys) > size.y) continue;
      this._tri(ctx, dpr, a, b, c); this._tri(ctx, dpr, b, d, c);
    }
  },
  _tri(ctx, dpr, s0, s1, s2) {
    const [u0, v0, x0, y0] = s0, [u1, v1, x1, y1] = s1, [u2, v2, x2, y2] = s2;
    const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (!det) return;
    const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det, c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
    const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det, d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
    const e = x0 - a * u0 - c * v0, f = y0 - b * u0 - d * v0;
    const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3;
    const grow = (x, y) => { const dx = x - cx, dy = y - cy, m = Math.hypot(dx, dy) || 1; return [x + dx / m * 0.7, y + dy / m * 0.7]; };
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath(); ctx.moveTo(...grow(x0, y0)); ctx.lineTo(...grow(x1, y1)); ctx.lineTo(...grow(x2, y2)); ctx.closePath(); ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    const um = Math.min(u0, u1, u2), vm = Math.min(v0, v1, v2), uw = Math.max(u0, u1, u2) - um, vh = Math.max(v0, v1, v2) - vm;
    try { ctx.drawImage(this._img, um, vm, uw, vh, um, vm, uw, vh); } catch (err) {}
    ctx.restore();
  }
});
const mesh = new MeshOverlay();

/* ---------- CRS candidates ---------- */
function anchor() { return S.pts.A.map || S.pts.B.map || refMap.getCenter(); }
function candidates() {
  const a = anchor(), list = [Crs.utm(a.lng, a.lat), Crs.webMercator(), Crs.lonlat()];
  const c = Crs.custom($("custom").value); if (c) list.push(c);
  return list;
}
function currentCrs() { const c = candidates(); return c.find(x => x.key === $("crs").value) || c[0]; }
const fwd = (def, ll) => def.forward(ll.lng, ll.lat);
const inv = (def, xy) => { const p = def.inverse(xy[0], xy[1]); return L.latLng(p[1], p[0]); };

/* ---------- the derivation: two points, rows and columns along the CRS axes, independent x and y resolution ---------- */
function solve(def) {
  const a = S.pts.A, b = S.pts.B;
  if (!(S.W && a.img && a.map && b.img && b.map)) return null;
  let A, B; try { A = fwd(def, a.map); B = fwd(def, b.map); } catch (e) { return null; }
  if (![A[0], A[1], B[0], B[1]].every(isFinite)) return null;
  const dc = b.img.col - a.img.col, dr = b.img.row - a.img.row;
  if (Math.abs(dc) < 1 || Math.abs(dr) < 1) return { error: "A and B share a column or a row. Move one so they sit on a diagonal." };
  const xres = (B[0] - A[0]) / dc, yres = (A[1] - B[1]) / dr;
  if (!xres || !yres) return { error: "A and B are at the same place on the map." };
  const xmin = A[0] - a.img.col * xres, ymax = A[1] + a.img.row * yres;
  return { def, A, B, dc, dr, xres, yres, xmin, ymax, xmax: xmin + S.W * xres, ymin: ymax - S.H * yres };
}
const toWorld = (s, col, row) => [s.xmin + col * s.xres, s.ymax - row * s.yres];
const toPixel = (s, xy) => ({ col: (xy[0] - s.xmin) / s.xres, row: (s.ymax - xy[1]) / s.yres });
function misfit(s) {
  const c = S.pts.C; if (!(s && !s.error && c.img && c.map)) return null;
  try { const d = refMap.distance(inv(s.def, toWorld(s, c.img.col, c.img.row)), c.map); return isFinite(d) ? d : null; } catch (e) { return null; }
}

/* ---------- formatting ---------- */
const fx = (def, v) => def.units === "deg" ? Number(v.toFixed(7)).toString() : v.toFixed(2);
const fr = v => Number(v.toPrecision(8)).toString();
const fs = v => Number(v.toPrecision(6)).toString();
const fp = v => v.toFixed(1);
const esc = t => String(t).replace(/[&<>]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[m]));
const fmtDist = m => m >= 10000 ? (m / 1000).toFixed(1) + " km" : m.toFixed(1) + " m";

/* ---------- points ---------- */
function icon(p) { return L.divIcon({ className: "cp cp-" + p, html: "<b><span>" + p + "</span></b>", iconSize: [30, 30], iconAnchor: [15, 15] }); }
function setImg(p, v, quiet) {
  S.pts[p].img = v;
  if (marks.img[p]) marks.img[p].setLatLng([-v.row, v.col]);
  else marks.img[p] = L.marker([-v.row, v.col], { icon: icon(p), draggable: true }).addTo(imgMap)
    .on("drag", e => { const ll = e.target.getLatLng(); S.pts[p].img = { col: ll.lng, row: -ll.lat }; render(); });
  if (!quiet) { advance(p); render(); }
}
function setMap(p, ll, quiet) {
  S.pts[p].map = ll;
  if (marks.map[p]) marks.map[p].setLatLng(ll);
  else marks.map[p] = L.marker(ll, { icon: icon(p), draggable: true }).addTo(refMap)
    .on("drag", e => { S.pts[p].map = e.target.getLatLng(); render(); });
  if (!quiet) { advance(p); render(); }
}
function advance(p) {
  const q = S.pts[p];
  if (q.img && q.map) { const next = ["A", "B", "C"].find(k => !(S.pts[k].img && S.pts[k].map)); if (next) setActive(next); }
}
function setActive(p) { S.active = p; document.querySelectorAll(".seg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.p === p)); hint(); }
function clearPts() {
  for (const p of "ABC") {
    S.pts[p] = { img: null, map: null };
    if (marks.img[p]) { marks.img[p].remove(); delete marks.img[p]; }
    if (marks.map[p]) { marks.map[p].remove(); delete marks.map[p]; }
  }
  setActive("A"); render();
}

function hint() {
  const p = S.active, q = S.pts[p]; let t;
  if (!S.W) t = "Choose an image to start. PNG or JPEG; render a PDF page to PNG first.";
  else if (!q.img && !q.map) t = "Point " + p + ": click a feature in the image, then the same feature on the map." + (p === "A" ? " Zoom the map to your area first." : "");
  else if (!q.img) t = p === "C" ? "Point C: the ring in the image is where the fit puts it, even if that is off the sheet. Click the feature in the image if it is there." : "Point " + p + ": now click the same feature in the image.";
  else if (!q.map) t = p === "C" ? "Point C: the ring on the map is where the fit puts it. Click where it really is." : "Point " + p + ": now click the same feature on the map.";
  else t = "All placed. Drag any marker to refine; the numbers update as you go.";
  $("hint").textContent = t;
}

/* ---------- render everything that depends on the points or the CRS ---------- */
const EMPTY_DERIVE = "Place A and B in both panes. Pick them on a diagonal, as far apart as you can.";
function render() {
  hint();
  const def = currentCrs(), s = solve(def), cands = candidates();
  S.sol = s && !s.error ? s : null;
  $("link").disabled = !S.sol;
  $("crs").options[0].textContent = cands[0].label + " (" + cands[0].srs + ")";

  let h = "<tr><th>Point</th><th>col</th><th>row</th><th>lon</th><th>lat</th><th>x (" + def.units + ")</th><th>y (" + def.units + ")</th></tr>";
  for (const p of "ABC") {
    const q = S.pts[p]; let xy = null;
    if (q.map) { try { xy = fwd(def, q.map); if (!isFinite(xy[0]) || !isFinite(xy[1])) xy = null; } catch (e) {} }
    h += "<tr><td><span class='dot' style='background:" + COL[p] + "'></span>" + p + "</td>"
      + "<td class='num'>" + (q.img ? fp(q.img.col) : "") + "</td><td class='num'>" + (q.img ? fp(q.img.row) : "") + "</td>"
      + "<td class='num'>" + (q.map ? q.map.lng.toFixed(6) : "") + "</td><td class='num'>" + (q.map ? q.map.lat.toFixed(6) : "") + "</td>"
      + "<td class='num'>" + (xy ? fx(def, xy[0]) : "") + "</td><td class='num'>" + (xy ? fx(def, xy[1]) : "") + "</td></tr>";
  }
  $("pts").innerHTML = h;

  h = "<tr><th>CRS</th><th>x res</th><th>y res</th><th>pixel shape</th><th>C misfit</th></tr>";
  for (const c of cands) {
    const r = solve(c), m = misfit(r);
    h += "<tr class='" + (c.key === def.key ? "cur" : "") + "'><td>" + esc(c.label) + "</td>";
    if (r && !r.error) h += "<td class='num'>" + fs(r.xres) + "</td><td class='num'>" + fs(r.yres) + "</td><td class='num'>" + (r.yres / r.xres).toFixed(4) + "</td><td class='num'>" + (m == null ? "" : fmtDist(m)) + "</td></tr>";
    else h += "<td></td><td></td><td></td><td></td></tr>";
  }
  $("cmp").innerHTML = h;

  const V = $("verdict"), W = $("warn"); V.innerHTML = ""; W.textContent = "";
  predC.remove(); missLine.remove(); predCImg.remove(); missLineImg.remove();
  if (!s || s.error) {
    $("derive").textContent = s ? s.error : EMPTY_DERIVE; outputs(null); mesh.setMapping(null); return;
  }
  const a = S.pts.A.img, b = S.pts.B.img, u = def.units;
  let text =
    "x res = (xB - xA) / (colB - colA)\n      = (" + fx(def, s.B[0]) + " - " + fx(def, s.A[0]) + ") / (" + fp(b.col) + " - " + fp(a.col) + ")\n      = " + fr(s.xres) + " " + u + " per pixel\n"
  + "y res = (yA - yB) / (rowB - rowA)\n      = (" + fx(def, s.A[1]) + " - " + fx(def, s.B[1]) + ") / (" + fp(b.row) + " - " + fp(a.row) + ")\n      = " + fr(s.yres) + " " + u + " per pixel\n\n"
  + "xmin  = xA - colA * x res        = " + fx(def, s.xmin) + "\n"
  + "ymax  = yA + rowA * y res        = " + fx(def, s.ymax) + "\n"
  + "xmax  = xmin + ncol * x res      = " + fx(def, s.xmax) + "   (ncol " + S.W + ")\n"
  + "ymin  = ymax - nrow * y res      = " + fx(def, s.ymin) + "   (nrow " + S.H + ")";
  const ex = S.example;
  if (ex && ex.expect && exampleCrsKey(ex) === def.key)
    text += "\n\nknown answer for this example\nxmin ymax xmax ymin = " + ex.expect.join(" ");
  $("derive").textContent = text;

  const ratio = s.yres / s.xres, off = Math.abs(ratio - 1);
  if (s.xres <= 0 || s.yres <= 0) V.innerHTML = "<span class='pill bad'>flipped: check which point is which</span>";
  else if (off < 0.005) V.innerHTML = "<span class='pill ok'>square pixels, " + ratio.toFixed(4) + "</span>";
  else if (off < 0.03) V.innerHTML = "<span class='pill warn'>nearly square, " + ratio.toFixed(4) + "</span>";
  else V.innerHTML = "<span class='pill bad'>not square, " + ratio.toFixed(4) + "</span>";
  const w = [];
  if (Math.abs(s.dc) < 0.15 * S.W) w.push("A and B are close in column, so x res is weakly constrained.");
  if (Math.abs(s.dr) < 0.15 * S.H) w.push("A and B are close in row, so y res is weakly constrained.");
  if (off >= 0.03 && s.xres > 0 && s.yres > 0) w.push("Pixels that are not square mean the wrong CRS, a sheet turned relative to that CRS's axes, or a misplaced point. Compare the CRS table.");
  W.textContent = w.join(" ");
  outputs(s);

  mesh.setMapping((col, row) => { const xy = toWorld(s, col, row); return def.inverse(xy[0], xy[1]); });
  try {
    const c = S.pts.C;
    if (c.img) {
      const pr = inv(def, toWorld(s, c.img.col, c.img.row));
      if (isFinite(pr.lat) && isFinite(pr.lng)) { predC.setLatLng(pr).addTo(refMap); if (c.map) missLine.setLatLngs([pr, c.map]).addTo(refMap); }
    }
    if (c.map) {
      const px = toPixel(s, fwd(def, c.map));
      if (isFinite(px.col) && isFinite(px.row)) {
        predCImg.setLatLng([-px.row, px.col]).addTo(imgMap);
        if (c.img) missLineImg.setLatLngs([[-px.row, px.col], [-c.img.row, c.img.col]]).addTo(imgMap);
      }
    }
  } catch (e) {}
}

function exampleCrsKey(ex) { return ["utm", "3857", "4326"].includes(ex.crs) ? ex.crs : "custom"; }

function outputs(s) {
  const box = $("out");
  if (!s) { box.innerHTML = "<p class='note' style='margin:0'>Commands appear here once A and B are placed. The extent describes the whole image, so it holds for any resolution of the same picture.</p>"; return; }
  const d = s.def, f = v => fx(d, v), base = S.name.replace(/\.[^.]+$/, "");
  const srsArg = /^EPSG:/.test(d.srs) ? d.srs : "'" + d.srs + "'";
  const pt = p => { const q = S.pts[p], o = {}; if (q.img) o.img = [+fp(q.img.col), +fp(q.img.row)]; if (q.map) o.map = [+q.map.lng.toFixed(6), +q.map.lat.toFixed(6)]; return o; };
  const c = refMap.getCenter();
  const entry = { id: base.toLowerCase().replace(/[^a-z0-9]+/g, "-"), title: "", image: "examples/" + S.name, credit: "", story: "",
    crs: d.key === "custom" ? d.srs : d.key, view: { center: [+c.lat.toFixed(4), +c.lng.toFixed(4)], zoom: refMap.getZoom() },
    points: { A: pt("A"), B: pt("B"), C: pt("C") } };
  const ullr = [f(s.xmin), f(s.ymax), f(s.xmax), f(s.ymin)], bbox = [f(s.xmin), f(s.ymin), f(s.xmax), f(s.ymax)];
  const vrt = "vrt://" + S.name + "?a_srs=" + encodeURIComponent(d.srs).replace(/%3A/g, ":") + "&a_ullr=" + ullr.join(",");
  const items = [
    ["gdal raster pipeline, edit step: --bbox is xmin,ymin,xmax,ymax", "gdal raster pipeline read " + S.name + " \\\n  ! edit --crs=" + srsArg + " --bbox=" + bbox.join(",") + " \\\n  ! write " + base + ".tif"],
    ["gdal_translate, the older tool: -a_ullr is ulx uly lrx lry", "gdal_translate -of VRT -a_srs " + srsArg + " \\\n  -a_ullr " + ullr.join(" ") + " \\\n  " + S.name + " " + base + ".vrt"],
    ["gdal raster edit --auxiliary: image untouched, georeference in a .aux.xml beside it", "gdal raster edit --auxiliary \\\n  --crs=" + srsArg + " --bbox=" + bbox.join(",") + " \\\n  " + S.name],
    ["vrt:// connection: use it wherever a dataset name goes", vrt],
    ["bbox: xmin ymin xmax ymax", [f(s.xmin), f(s.ymin), f(s.xmax), f(s.ymax)].join(" ")],
    ["world file (centre of top-left pixel)", [fr(s.xres), "0", "0", fr(-s.yres), f(s.xmin + s.xres / 2), f(s.ymax - s.yres / 2)].join("\n")],
    ["example entry, for examples/examples.js", JSON.stringify(entry, null, 2)]
  ];
  box.innerHTML = "";
  if (s.xres < 0 || s.yres < 0) {
    const n = document.createElement("p"); n.className = "note"; n.style.margin = "0";
    n.textContent = "This fit is flipped. --bbox always writes y decreasing down the rows, so only the -a_ullr forms can express it.";
    box.append(n);
  }
  for (const [label, text] of items) {
    const row = document.createElement("div"), sm = document.createElement("small"), pre = document.createElement("pre"), btn = document.createElement("button");
    sm.textContent = label; pre.textContent = text; btn.type = "button"; btn.textContent = "Copy";
    btn.addEventListener("click", () => {
      const done = () => { btn.textContent = "Copied"; setTimeout(() => btn.textContent = "Copy", 1200); };
      const fallback = () => { const r = document.createRange(); r.selectNodeContents(pre); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); btn.textContent = "Selected"; };
      try { navigator.clipboard.writeText(text).then(done, fallback); } catch (e) { fallback(); }
    });
    row.append(sm, pre, btn); box.append(row);
  }
}

/* ---------- linked views: one pane's centre and scale drive the other's ---------- */
let busy = false;
function unitsPerScreenPx(def) {
  const c = refMap.getCenter(), cp = refMap.latLngToContainerPoint(c), e = refMap.containerPointToLatLng(cp.add([1, 0]));
  const p = fwd(def, c), q = fwd(def, e); return Math.hypot(q[0] - p[0], q[1] - p[1]);
}
const linked = () => $("link").checked && S.sol;
function syncFromRef() {
  if (busy || !linked()) return; const s = S.sol;
  try {
    const px = toPixel(s, fwd(s.def, refMap.getCenter())), U = unitsPerScreenPx(s.def);
    const z = Math.log2(Math.abs(s.xres) / U); if (![px.col, px.row, z].every(isFinite)) return;
    busy = true; imgMap.setView([-px.row, px.col], Math.max(-8, Math.min(7, z)), { animate: false });
  } catch (e) {} finally { busy = false; }
}
function syncFromImg() {
  if (busy || !linked()) return; const s = S.sol;
  try {
    const c = imgMap.getCenter(), ll = inv(s.def, toWorld(s, c.lng, -c.lat)), U = unitsPerScreenPx(s.def);
    const target = Math.abs(s.xres) / Math.pow(2, imgMap.getZoom()), z = refMap.getZoom() + Math.log2(U / target);
    if (![ll.lat, ll.lng, z].every(isFinite) || Math.abs(ll.lat) > 85) return;
    busy = true; refMap.setView(ll, Math.max(1, Math.min(19, z)), { animate: false });
  } catch (e) {} finally { busy = false; }
}
refMap.on("move zoomend", syncFromRef);
imgMap.on("move zoomend", syncFromImg);
$("link").addEventListener("change", syncFromImg);

/* ---------- loading an image or an example ---------- */
function showImage(src, name, example) {
  const probe = new Image();
  probe.onload = () => {
    if (S.url && S.url !== src) URL.revokeObjectURL(S.url);
    S.url = /^blob:/.test(src) ? src : null; S.W = probe.naturalWidth; S.H = probe.naturalHeight; S.name = name; S.example = example || null;
    const bounds = [[-S.H, 0], [0, S.W]];
    if (imgLayer) imgLayer.remove();
    imgLayer = L.imageOverlay(src, bounds).addTo(imgMap);
    $("dims").textContent = S.W + " x " + S.H; $("drop").classList.remove("empty");
    clearPts();
    busy = true; imgMap.fitBounds(bounds); busy = false;
    mesh.setImage(probe, S.W, S.H);
    const st = $("story");
    if (example) {
      const key = exampleCrsKey(example);
      $("crs").value = key; if (key === "custom") $("custom").value = example.crs;
      $("custom").style.display = key === "custom" ? "inline-block" : "none";
      if (example.view) { busy = true; refMap.setView(example.view.center, example.view.zoom, { animate: false }); busy = false; }
      const p = st.querySelector("p"); p.textContent = "";
      const b = document.createElement("b"); b.textContent = example.title + ". "; p.append(b, example.story + " ");
      if (example.credit) { const sm = document.createElement("small"); sm.textContent = example.credit + "."; p.append(sm); }
      st.hidden = false;
      for (const k of "ABC") {
        const q = example.points && example.points[k]; if (!q) continue;
        if (q.img) setImg(k, { col: q.img[0], row: q.img[1] }, true);
        if (q.map) setMap(k, L.latLng(q.map[1], q.map[0]), true);
      }
      const next = ["A", "B", "C"].find(k => !(S.pts[k].img && S.pts[k].map)); setActive(next || "C");
    } else { st.hidden = true; $("example").value = ""; }
    imgMap.invalidateSize(); refMap.invalidateSize();
    render();
  };
  probe.onerror = () => { if (/^blob:/.test(src)) URL.revokeObjectURL(src); $("hint").textContent = "The browser could not load that image. Try PNG or JPEG."; };
  probe.src = src;
}
function loadFile(file) {
  if (!file || !/^image\//.test(file.type)) { $("hint").textContent = "That file is not an image the browser can show. Convert it to PNG first."; return; }
  showImage(URL.createObjectURL(file), file.name, null);
}
function loadExample(id) {
  const ex = (window.EXAMPLES || []).find(e => e.id === id); if (!ex) return;
  /* the single-file download carries its images inline, keyed by path */
  showImage((window.EMBEDDED || {})[ex.image] || ex.image, ex.image.split("/").pop(), ex);
  try { history.replaceState(null, "", "#" + ex.id); } catch (e) {}
}

const sel = $("example");
sel.innerHTML = "<option value=''>your own image</option>";
for (const ex of (window.EXAMPLES || [])) { const o = document.createElement("option"); o.value = ex.id; o.textContent = ex.title; sel.append(o); }
sel.addEventListener("change", () => { if (sel.value) loadExample(sel.value); });
$("choose").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", e => loadFile(e.target.files[0]));
const paneImg = $("img").parentElement;
["dragenter", "dragover"].forEach(t => paneImg.addEventListener(t, e => { e.preventDefault(); $("drop").classList.add("over"); }));
["dragleave", "drop"].forEach(t => paneImg.addEventListener(t, e => { e.preventDefault(); $("drop").classList.remove("over"); }));
paneImg.addEventListener("drop", e => loadFile(e.dataTransfer.files[0]));

/* ---------- interaction ---------- */
const inside = (col, row) => col >= 0 && row >= 0 && col <= S.W && row <= S.H;
imgMap.on("click", e => { const col = e.latlng.lng, row = -e.latlng.lat; if (S.W && inside(col, row)) setImg(S.active, { col, row }); });
refMap.on("click", e => setMap(S.active, e.latlng));
imgMap.on("mousemove", e => {
  const col = e.latlng.lng, row = -e.latlng.lat;
  if (!S.W || !inside(col, row)) { $("readImg").innerHTML = "&nbsp;"; ghostRef.remove(); return; }
  $("readImg").textContent = "col " + fp(col) + "   row " + fp(row);
  const s = S.sol;
  if (s) { try { const ll = inv(s.def, toWorld(s, col, row)); if (isFinite(ll.lat) && isFinite(ll.lng)) ghostRef.setLatLng(ll).addTo(refMap); } catch (err) {} }
});
imgMap.on("mouseout", () => ghostRef.remove());
refMap.on("mousemove", e => {
  const def = currentCrs(); let t = "lon " + e.latlng.lng.toFixed(6) + "   lat " + e.latlng.lat.toFixed(6);
  try {
    const xy = fwd(def, e.latlng);
    if (def.key !== "4326" && isFinite(xy[0]) && isFinite(xy[1])) t += "   x " + fx(def, xy[0]) + "   y " + fx(def, xy[1]);
    const s = S.sol;
    if (s) { const p = toPixel(s, xy); if (isFinite(p.col) && isFinite(p.row)) ghostImg.setLatLng([-p.row, p.col]).addTo(imgMap); else ghostImg.remove(); }
  } catch (err) {}
  $("readRef").textContent = t;
});
refMap.on("mouseout", () => ghostImg.remove());
refMap.on("moveend", () => { if (!S.pts.A.map && !S.pts.B.map) render(); });

document.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => setActive(b.dataset.p)));
$("clear").addEventListener("click", clearPts);
$("crs").addEventListener("change", () => { $("custom").style.display = $("crs").value === "custom" ? "inline-block" : "none"; render(); });
$("custom").addEventListener("input", render);
$("opacity").addEventListener("input", e => {
  const o = e.target.value / 100;
  if (o > 0 && !refMap.hasLayer(mesh)) mesh.addTo(refMap);
  mesh.setOpacity(o);
});

async function goTo() {
  const q = $("place").value.trim(); if (!q) return;
  const m = q.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) || q.match(/^\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/);
  if (m) { refMap.setView([+m[1], +m[2]], Math.max(refMap.getZoom(), 13)); return; }
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=" + encodeURIComponent(q));
    const j = await r.json(); if (!j.length) throw new Error("none");
    const bb = j[0].boundingbox.map(Number); refMap.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]]);
  } catch (e) { $("hint").textContent = "Could not find that place. Try 'lat lon', or paste a maps link that contains @lat,lon."; }
}
$("go").addEventListener("click", goTo);
$("place").addEventListener("keydown", e => { if (e.key === "Enter") goTo(); });
addEventListener("resize", () => { imgMap.invalidateSize(); refMap.invalidateSize(); });

/* ---------- start: the example named in the URL hash, else the first one ---------- */
render();
const first = (window.EXAMPLES || []).find(e => "#" + e.id === location.hash) || (window.EXAMPLES || [])[0];
if (first) { sel.value = first.id; loadExample(first.id); }
