/* examples.js - the stories.
 *
 * Each entry is one image and what it teaches. The first entry is the front page.
 * A plain script (not JSON) so the page also works when opened from disk.
 *
 * Fields
 *   id      short unique name, letters digits and hyphens
 *   title   what a reader sees in the picker
 *   image   path to the image, relative to index.html
 *   credit  where the image came from
 *   story   two or three sentences: what the image is, what to click, what to notice
 *   crs     "utm", "3857", "4326", or a PROJ string - the CRS the picker starts on
 *   view    where the reference map opens: center [lat, lon] and zoom
 *   expect  optional known answer as [xmin, ymax, xmax, ymin] in that CRS
 *   points  optional solved state, to open the example already worked:
 *           { A: { img: [col, row], map: [lon, lat] }, B: {...}, C: {...} }
 *
 * The "example entry" box in the app writes one of these from whatever is on screen.
 */
window.EXAMPLES = [
  {
    id: "world-lonlat",
    title: "World map in longitude and latitude",
    image: "examples/world.png",
    credit: "World texture from the rgl package (inst/textures/world.png)",
    story: "A world map drawn so that columns are longitude and rows are latitude. The right answer is known before you start: the image spans -180 to 180 and 90 to -90. Click two corners of land you can find in both panes, on a diagonal, and see how close two clicks get you. Then switch the CRS and watch the pixel shape leave 1.000.",
    crs: "4326",
    view: { center: [15, 10], zoom: 1 },
    expect: [-180, 90, 180, -90]
  }
];
