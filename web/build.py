"""Builds /index.html (landing) and /lab.html (simulation and study) from the parts in web/."""
import hashlib
import json
from pathlib import Path

W = Path(__file__).resolve().parent
SITE = "https://neurolobster-eight.vercel.app"
paper = (W / "paper.html").read_text()
v = lambda n: f"web/{n}?v={hashlib.sha256((W / n).read_bytes()).hexdigest()[:8]}"  # new content, new URL


def social(title, text, path):
    return f"""<link rel="canonical" href="{SITE}{path}">
<meta property="og:type" content="website"><meta property="og:url" content="{SITE}{path}">
<meta property="og:title" content="{title}"><meta property="og:description" content="{text}">
<meta property="og:image" content="{SITE}/web/shots/card.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@johnnny_0x">"""


def bars():
    rows = json.loads((W / "data.js").read_text()[len("export default "):])["mismatch"]["rows"]
    names = [("nerves", "Nerves only", "#0f9d8a"), ("weak", "Nerves + weak feedback", "#0f9d8a"), ("body", "Body only", "#ff5a3c"), ("cut", "No link", "#ff5a3c")]
    top = max(rows[k][-1]["slip"][2] for k, *_ in names)
    html, alt = "", []
    for k, n, c in names:
        m, lo, hi = rows[k][-1]["slip"]
        html += f'<div class="bar" style="--c:{c}"><span>{n}</span><u><i style="width:{m / top:.1%}"></i><s style="left:{lo / top:.1%};width:{(hi - lo) / top:.1%}"></s></u><b>{m:.2f}</b></div>'
        alt.append(f"{n} {m:.2f}")
    return html, ", ".join(alt)


HTML, ALT = bars()
T, X = "NeuroLobster: what keeps a lobster in step?", "A simulated lobster you can take apart. Click its nerves, stomach and legs, and see what keeps eight legs in step."
(W.parent / "index.html").write_text(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{T}</title>
<meta name="description" content="{X}">
{social(T, X, "/")}
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Crect width='10' height='10' fill='%23ff5a3c'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="{v('landing.css')}">
<link rel="preload" as="image" href="https://images.higgs.ai/?default=1&amp;output=webp&amp;url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261030_025250_100df7b8-31fd-4614-aa4a-c1b7d5b6b273.png&amp;w=1600&amp;q=85" crossorigin="anonymous" fetchpriority="high">
</head>
<body>
{(W / "landing.html").read_text().replace("<!--BARS-->", HTML).replace("<!--BARALT-->", ALT)}
<script type="module" src="{v('landing.js')}"></script>
</body>
</html>
""")

(W.parent / "lab.html").write_text(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>NeuroLobster: two neural rhythms in one simulated body</title>
<meta name="description" content="An open simulation study: a conductance-based pyloric network and a separate load-coupled walking controller in a 24-actuator lobster body.">
{social("NeuroLobster: the simulation and the study", X, "/lab")}
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Crect width='10' height='10' fill='%23ff5a3c'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap">
<link rel="stylesheet" href="{v('hero.css')}">
<link rel="stylesheet" href="{v('paper.css')}">
<link rel="preload" href="web/shell.glb" as="fetch" crossorigin>
<link rel="preload" href="web/shell_color.jpg" as="image" crossorigin>
<link rel="preload" href="web/shell_normal.jpg" as="image" crossorigin>
<link rel="preload" href="web/shell_orm.jpg" as="image" crossorigin>
<script type="importmap">{{"imports":{{"./web/data.js":"./{v('data.js')}","three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}}}</script>
</head>
<body>
{(W / "hero.html").read_text()}
{paper}
<script type="module" src="{v('lobster.js')}"></script>
<script type="module" src="{v('paper.js')}"></script>
</body>
</html>
""")
