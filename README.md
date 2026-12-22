# Two-point georeference

A static page for giving a plain raster image a georeference with two clicks.

The image is treated as nothing more than a grid from `0,0` to `ncol,nrow`: no
transform, no CRS, no file probing. You find the same two features in the image
and on a reference map, and the page shows, with your numbers substituted, how
the extent falls out of them. A third point checks the result.

## Run it

- **Online**: <https://mdsumner.github.io/two-point-georef/>
- **Download**: save
  [two-point-georef.html](https://mdsumner.github.io/two-point-georef/two-point-georef.html)
  (or use "Download this page" on the site) and open it from disk. It is one
  file with the scripts and example images inside.
- **From a clone**: open `index.html`, or serve the folder with any static
  server. There is no build step.

The reference map needs network access for its tiles. Everything else, the
image included, stays in the browser.

## What is on the page

- **Image pane**: the picture in pixel index space, x = col, y = row, origin at
  the outer corner of the top-left pixel.
- **Reference pane**: a slippy map. "Go to" takes a place name, `lat lon`, or a
  maps link containing `@lat,lon`.
- **Points**: A and B define the fit. C is a check: place it in either pane and
  a ring shows where the fit puts it in the other, on or off the sheet.
- **Link views**: once A and B are placed, panning or zooming one pane drives
  the other.
- **Which CRS fits?**: pixel shape (y res over x res) and the C misfit for each
  candidate CRS. An image whose rows and columns run along the axes of the
  right CRS has square pixels.
- **Overlay**: the image drawn on the reference map through a triangle mesh,
  so it bends the way the chosen CRS says it should.
- **Apply it**: a `gdal raster pipeline` with an `edit` step, the older
  `gdal_translate -a_ullr`, `gdal raster edit --auxiliary` (a sidecar that
  leaves the image untouched), a `vrt://` connection string, a bbox and a
  world file. The two generations order the corners differently: `-a_ullr`
  takes ulx uly lrx lry, `--bbox` takes xmin,ymin,xmax,ymax.

## The arithmetic

With A and B as (col, row) in the image and (x, y) in the chosen CRS:

```
x res = (xB - xA) / (colB - colA)
y res = (yA - yB) / (rowB - rowA)
xmin  = xA - colA * x res
ymax  = yA + rowA * y res
xmax  = xmin + ncol * x res
ymin  = ymax - nrow * y res
```

x and y resolution are solved separately, which is what `-a_ullr` expresses.
The extent describes the whole image, so it holds for any resolution of the
same picture.

## Files

```
index.html            markup and styles
app.js                panes, points, derivation, overlay, linked views
crs.js                the CRS seam (see below)
examples/examples.js  the example list
examples/world.png    the front-page example image
tools/                packs the page into the single-file download
```

## The CRS seam

`crs.js` is the only file that talks to a projection engine. The app needs
three things from a CRS: `forward(lon, lat)`, `inverse(x, y)`, and an `srs`
string GDAL accepts. Today these are backed by proj4js. Return objects of the
same shape from another engine and nothing else changes.

Limits that come from proj4js: no EPSG database (UTM, Web Mercator and lon/lat
are built in; anything else is a PROJ string you paste), no datum grids, and a
subset of PROJ's projections. The page computes with proj4js but prints a
string for GDAL, so an unusual CRS can mean slightly different things on each
side.

## Add an example

Examples are where the stories are told. Each one is an image plus a few lines
in `examples/examples.js`; the field list is at the top of that file.

1. Load your image, place A, B and optionally C.
2. Copy the "example entry" box from the Apply panel.
3. Put the image in `examples/`, paste the entry into `examples/examples.js`,
   and fill in `title`, `story` and `credit`.

An entry with `points` opens already solved. An entry with `expect` shows the
known answer beside the derived one. `index.html#your-id` links straight to it.

## Known limits

- Only formats the browser can decode (PNG, JPEG, WebP, GIF). Render PDFs and
  TIFFs to PNG first.
- Browsers apply EXIF orientation and GDAL does not, so a rotated photo can
  have ncol and nrow swapped relative to GDAL.
- Two points assume the image's rows and columns run along the x and y axes
  of the chosen CRS. That is not the same as north being up: in a polar
  stereographic CRS such an image has north pointing at the pole, a different
  direction in every corner. Rotation relative to the CRS axes shows up as
  pixels that are not square, or as a C misfit; it is not solved for.
- The overlay is a mesh approximation and is clamped to +/-85 degrees latitude.
- Place search uses the public Nominatim service and the default imagery is a
  public tile service; both are for light use.

## Publishing

Each push to `main` runs `.github/workflows/pages.yml`, which builds the
single-file download and deploys it with the site. To build it locally:

```
python3 tools/build-standalone.py _site/two-point-georef.html
```

The script pins the library files by hash, so changing a version in
`index.html` means updating the hash there and `tools/licenses.txt`.

## Licence

MIT, see `LICENSE`. That covers the code here; the example image and the
libraries keep their own terms (see Credits and `tools/licenses.txt`).

## Credits

- Front-page image: the world texture from the rgl package,
  `inst/textures/world.png` in <https://github.com/dmurdoch/rgl>.
- Leaflet and proj4js, loaded from cdnjs.
