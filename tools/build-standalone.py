#!/usr/bin/env python3
"""Pack the page into one self-contained HTML file.

    python3 tools/build-standalone.py _site/two-point-georef.html

Scripts, styles and example images are inlined, so the result works when saved
anywhere and opened from disk. Map tiles and place search still need a network.
Standard library only. index.html stays the source; nothing here is needed to
run or edit the page itself.
"""
import base64, hashlib, json, mimetypes, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CDN = "https://cdnjs.cloudflare.com/ajax/libs/"
# the exact library files expected; update a hash when index.html changes version
SHA256 = {
    "leaflet/1.9.4/leaflet.min.css": "b570abbda963c60b4de4b4ff4b26f9326f53fb2ccf1461fdf0955ca094fb2539",
    "leaflet/1.9.4/leaflet.min.js": "5c9aecfc30e4564519dbdcddcc53a418227dcc7568e619e9762ddcec7609ed47",
    "proj4js/2.9.2/proj4.js": "a7aab96abfe35c3b1606fcc913f4fdd93647dd0ea3bfd9eaccd397670e533433",
}
NOTICE = """<!--
  Two-point georeference, single-file copy.
  Source and latest version: https://github.com/mdsumner/two-point-georef
@@LICENSE@@
  Includes the libraries below, under their own licences.

@@LICENSES@@-->
"""


def fetch(url):
    if not url.startswith("https://"):
        return (ROOT / url).read_text(encoding="utf-8")
    data = urllib.request.urlopen(url, timeout=60).read()
    got = hashlib.sha256(data).hexdigest()
    if SHA256.get(url.removeprefix(CDN)) != got:
        sys.exit(f"unexpected content for {url}: sha256 {got}")
    return data.decode("utf-8")


def script(m):
    # a literal </script inside a string would end the element early
    return "<script>\n" + re.sub(r"</(script)", r"<\\/\1", fetch(m[1]), flags=re.I) + "\n</script>"


def embedded():
    out = {}
    for p in sorted((ROOT / "examples").iterdir()):
        mime = mimetypes.guess_type(p.name)[0] or ""
        if mime.startswith("image/"):
            out["examples/" + p.name] = f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode()
    return "<script>window.EMBEDDED = " + json.dumps(out) + ";</script>\n"


html = (ROOT / "index.html").read_text(encoding="utf-8")
html = re.sub(r'<link [^>]*href="https://fonts\.[^>]*>\n', "", html)          # system fonts instead
html = re.sub(r'<a id="download".*?</a>\n', "", html, flags=re.S)             # already downloaded
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: "<style>\n" + fetch(m[1]) + "\n</style>", html)
html = re.sub(r'<script src="([^"]+)"></script>', script, html)
html = html.replace("<script>", embedded() + "<script>", 1)
html = html.replace("<head>\n", "<head>\n" + NOTICE.replace("@@LICENSE@@", (ROOT / "LICENSE").read_text(encoding="utf-8")).replace("@@LICENSES@@", (ROOT / "tools/licenses.txt").read_text(encoding="utf-8")), 1)

out = Path(sys.argv[1])
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(f"{out}: {out.stat().st_size / 1024:.0f} KB")
