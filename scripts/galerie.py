"""Build demo/<projekt>/render/Galerie.html: the 4D videos and the storey section views.

Plain Python, no dependencies:  python scripts/galerie.py buerohaus
"""

import html
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _titel(dateiname: str) -> str:
    fokus = re.search(r"_(BA\d+)_", dateiname)
    geschoss = re.search(r"_Geschoss_([^_.]+)\.mp4$", dateiname)
    art = ("Collage aller Ansichten" if "Collage" in dateiname
           else f"Grundriss-Schnitt {geschoss.group(1)}" if geschoss
           else "Schnitt: Fassade Süd/Ost offen" if "Schnitt" in dateiname else "Gesamtansicht")
    return f"{art} · {fokus.group(1)}" if fokus else art


def main(name: str) -> None:
    render = ROOT / "demo" / name / "render"
    videos = sorted(render.glob("*.mp4"), key=lambda v: (0 if "Collage" in v.name else 1, v.name))
    geschosse: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for png in sorted(render.glob("*_Geschoss_*.png")):
        m = re.search(r"_Geschoss_(.+)_(\d{4}-\d{2}-\d{2})\.png$", png.name)
        if m:
            geschosse[m.group(1)].append((m.group(2), png.name))

    def datum(iso: str) -> str:
        y, mo, d = iso.split("-")
        return f"{d}.{mo}.{y}"

    video_html = "".join(
        f'<figure><video src="{html.escape(v.name)}" controls muted loop playsinline preload="metadata"></video>'
        f'<figcaption>{_titel(v.name)}</figcaption></figure>'
        for v in videos
    )
    reihen = "".join(
        f'<section><h2>{html.escape(g)}</h2><div class="grid">'
        + "".join(f'<figure><a href="{html.escape(f)}"><img src="{html.escape(f)}" alt="{html.escape(g)} am {datum(d)}" loading="lazy"></a>'
                  f'<figcaption>{datum(d)}</figcaption></figure>' for d, f in bilder)
        + "</div></section>"
        for g, bilder in sorted(geschosse.items(), key=lambda kv: (kv[0] != "EG", kv[0]))
    )
    page = f"""<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>4D Galerie</title>
<style>
:root{{--bg:#f4f4f1;--surface:#fcfcfb;--text:#0b0b0b;--text2:#52514e;--border:#e2e1dc}}
@media (prefers-color-scheme: dark){{:root:not([data-theme="light"]){{--bg:#121211;--surface:#1a1a19;--text:#fff;--text2:#c3c2b7;--border:#33332f}}}}
:root[data-theme="dark"]{{--bg:#121211;--surface:#1a1a19;--text:#fff;--text2:#c3c2b7;--border:#33332f}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,"Segoe UI",sans-serif}}
.wrap{{max-width:1280px;margin:0 auto;padding:28px 16px 56px}}h1{{margin:0 0 4px;font-size:1.5rem}}p{{color:var(--text2);margin:0 0 18px}}
section{{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:16px 18px;margin:14px 0}}
h2{{margin:0 0 10px;font-size:1.05rem}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}}
figure{{margin:0}}img,video{{width:100%;height:auto;border-radius:8px;border:1px solid var(--border);display:block}}
figcaption{{color:var(--text2);font-size:.85rem;margin-top:4px}}
</style></head><body><div class="wrap">
<h1>4D-Bauablauf – {html.escape(name)}</h1>
<p>Bonsai-4D-Animation mit wachsenden Bauteilen; grün = in Arbeit. Grundriss-Schnitte: alles über dem Geschoss ausgeblendet. Alle Daten fiktiv.</p>
<section><h2>Videos</h2><div class="grid">{video_html}</div></section>
{reihen}
</div></body></html>
"""
    (render / "Galerie.html").write_text(page, encoding="utf-8")
    print("Galerie:", render / "Galerie.html", f"({len(videos)} Videos, {sum(map(len, geschosse.values()))} Schnitte)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "buerohaus")
