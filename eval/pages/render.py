# Renders the made-up pages in eval/data/letter.json as phone photos. NOT real handwriting: typed text in an
# openly licensed Telugu typeface, with ink wobble, paper, tilt, blur, shading and JPEG loss added.
#
#   python eval/pages/render.py --fonts <folder with the .ttf files> [page ids...]
#
# Needs Google Chrome (headless) and Pillow. The fonts are listed in eval/data/pages/LICENSE.md; download them from
# Google Fonts. Writes eval/data/pages/<id>.jpg. The same seed always gives the same page.
import argparse, html, json, os, random, subprocess, tempfile
from PIL import Image

CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
W, H = 1300, 1750


def hand(page, font_url, rnd):
    r = page["render"]
    ink = rnd.choice(["#1d2a6b", "#22306e", "#2b2b3a", "#16357a"])
    rows = []
    for i, line in enumerate(page["lines"]):
        spans = []
        for w in line.split(" "):
            spans.append(
                f'<span style="display:inline-block;transform:translateY({rnd.uniform(-2.5, 2.5):.1f}px) rotate({rnd.uniform(-2.5, 2.5):.1f}deg) '
                f'skewX({rnd.uniform(-6, 4):.1f}deg) scale({rnd.uniform(0.93, 1.07):.2f});opacity:{rnd.uniform(0.8, 1):.2f}">{html.escape(w)}</span>'
            )
        indent = rnd.uniform(0, 18) + (40 if i > 0 and len(line) < 28 and not line.endswith(".") else 0)
        rows.append(f'<div style="margin-left:{indent:.0f}px;transform:rotate({rnd.uniform(-0.8, 0.8):.2f}deg)">{" ".join(spans)}</div>')
    ruled = "background-image:repeating-linear-gradient(#f3ecd9 0 63px,#a9c1d9 63px 65px);" if r["ruled"] else ""
    light = rnd.choice(["20% 10%", "80% 15%", "30% 90%"])
    return f"""<html><head><meta charset="utf-8"><style>
@font-face{{font-family:H;src:url('{font_url}')}}
body{{margin:0;background:#5a4a3a;width:{W}px;height:{H}px;overflow:hidden}}
.paper{{position:absolute;left:70px;top:60px;width:1160px;height:1630px;background:#f3ecd9;box-shadow:0 18px 40px rgba(0,0,0,.55);
transform:perspective(1600px) rotateX({rnd.uniform(1, 4):.1f}deg) rotate({r["tilt"]}deg);{ruled}}}
.paper:before{{content:"";position:absolute;inset:0;filter:url(#n);opacity:.35}}
.text{{position:absolute;left:90px;top:70px;right:60px;font-family:H;font-size:40px;line-height:64px;color:{ink};filter:url(#w) blur({r["blur"]}px)}}
.shade{{position:absolute;inset:0;background:radial-gradient(ellipse at {light},rgba(255,255,255,.12),rgba(0,0,0,.28) 85%)}}
</style></head><body><svg width="0" height="0"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3"/>
<feColorMatrix values="0 0 0 0 .5  0 0 0 0 .45  0 0 0 0 .35  0 0 0 .6 0"/></filter><filter id="w"><feTurbulence type="turbulence"
baseFrequency=".045" numOctaves="2" seed="{r["seed"]}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="{r["warp"]}"
xChannelSelector="R" yChannelSelector="G"/></filter></svg>
<div class="paper"><div class="text">{"".join(rows)}</div></div><div class="shade"></div></body></html>"""


def card(page, font_url, rnd):
    r = page["render"]
    rows = "".join(f'<div>{html.escape(line)}</div>' for line in page["lines"])
    return f"""<html><head><meta charset="utf-8"><style>
@font-face{{font-family:P;src:url('{font_url}')}}
body{{margin:0;background:#6b5640;width:{W}px;height:{H}px;overflow:hidden}}
.card{{position:absolute;left:150px;top:520px;width:1000px;height:640px;border-radius:28px;background:linear-gradient(#f6f1e4,#e9efe9);
box-shadow:0 14px 30px rgba(0,0,0,.5);transform:perspective(1400px) rotateX({rnd.uniform(2, 6):.1f}deg) rotate({r["tilt"]}deg);overflow:hidden}}
.band{{height:90px;background:#b9b2c4}}
.photo{{position:absolute;left:40px;top:150px;width:210px;height:260px;background:#c9c4bb}}
.text{{position:absolute;left:290px;top:120px;right:30px;font-family:P;font-size:34px;line-height:56px;color:#222;filter:blur({r["blur"]}px)}}
.specimen{{position:absolute;left:0;right:0;bottom:36px;text-align:center;font:800 54px Arial;letter-spacing:4px;color:#b3261e}}
.shade{{position:absolute;inset:0;background:radial-gradient(ellipse at 70% 20%,rgba(255,255,255,.15),rgba(0,0,0,.3) 85%)}}
</style></head><body><div class="card"><div class="band"></div><div class="photo"></div><div class="text">{rows}</div>
<div class="specimen">SPECIMEN - NOT REAL</div></div><div class="shade"></div></body></html>"""


def render(page, fonts, out_dir):
    r = page["render"]
    rnd = random.Random(r["seed"])
    font_url = "file:///" + os.path.abspath(os.path.join(fonts, f'{r["font"]}-Regular.ttf')).replace("\\", "/")
    doc = (card if r["style"] == "card" else hand)(page, font_url, rnd)
    with tempfile.TemporaryDirectory() as tmp:
        page_html = os.path.join(tmp, "page.html")
        shot = os.path.join(tmp, "page.png")
        open(page_html, "w", encoding="utf-8").write(doc)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--allow-file-access-from-files", f"--screenshot={shot}",
                        f"--window-size={W},{H}", "--hide-scrollbars", "file:///" + page_html.replace("\\", "/")], capture_output=True, check=True)
        im = Image.open(shot).convert("RGB").resize((1200, round(1200 * H / W)), Image.LANCZOS)
    out = os.path.join(out_dir, f'{page["id"]}.jpg')
    im.save(out, "JPEG", quality=r["quality"])
    print(out, os.path.getsize(out))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fonts", required=True)
    ap.add_argument("ids", nargs="*")
    a = ap.parse_args()
    data = json.load(open("eval/data/letter.json", encoding="utf-8"))
    for page in data["pages"]:
        if not a.ids or page["id"] in a.ids:
            render(page, a.fonts, "eval/data/pages")


main()
