/* crs.js - the CRS seam.
 *
 * The app needs exactly three things from a coordinate reference system:
 *   forward(lon, lat) -> [x, y]     WGS84 degrees into the CRS
 *   inverse(x, y)     -> [lon, lat] and back
 *   srs                             a string GDAL will accept as -a_srs
 * plus a label and a units name for display.
 *
 * Everything here is backed by proj4js. To swap in another engine (PROJ built
 * to wasm, a Rust transformer, ...) return objects of the same shape from
 * these four constructors and nothing else in the app has to change.
 */
"use strict";
const Crs = (() => {
  function make(key, label, srs, units, proj) {
    return {
      key, label, srs, units,
      forward(lon, lat) { return proj4("EPSG:4326", proj, [lon, lat]); },
      inverse(x, y) { return proj4(proj, "EPSG:4326", [x, y]); }
    };
  }

  function utm(lon, lat) {
    const zone = Math.floor((((lon + 180) % 360) + 360) % 360 / 6) + 1;
    const south = lat < 0;
    return make("utm", "UTM zone " + zone + (south ? "S" : "N"),
      "EPSG:" + ((south ? 32700 : 32600) + zone), "m",
      "+proj=utm +zone=" + zone + (south ? " +south" : "") + " +datum=WGS84 +units=m +no_defs");
  }

  function webMercator() { return make("3857", "Web Mercator", "EPSG:3857", "m", "EPSG:3857"); }

  function lonlat() {
    return { key: "4326", label: "Lon/lat", srs: "EPSG:4326", units: "deg",
      forward(lon, lat) { return [lon, lat]; },
      inverse(x, y) { return [x, y]; } };
  }

  /* any PROJ string proj4js can parse; returns null if it cannot */
  function custom(text) {
    const t = (text || "").trim();
    if (!t) return null;
    try { proj4(t, [0, 0]); } catch (e) { return null; }
    return make("custom", "Custom", t, /longlat/.test(t) ? "deg" : "m", t);
  }

  return { utm, webMercator, lonlat, custom };
})();
