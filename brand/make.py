#!/usr/bin/env python3
"""Too Many Cooks brand kit builder.

Draws every logo file in this folder from ONE pan shape, so a pan can never
ship without its handle. Rules are in brand/README.md.

    pip install playwright && playwright install chromium
    python3 brand/make.py            # rebuild every file
    python3 brand/make.py x-avatar   # rebuild one

The pan here is the same shape as `#pan` in public/index.html and `pan()` in
public/cards.js. If the shape ever changes, change all three.
"""
import asyncio, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
FONTS = (HERE.parent / "public" / "fonts").as_uri()

C = dict(mint="#9FE3CF", cherry="#E4002B", char="#1E1B18", paper="#FFFDF8",
         yolk="#FFC93C", pink="#DB2777", ember="#FF7A1A")

# Handle angles (degrees, 0 = pointing right, negative = up).
UP, DOWN_L, DOWN_R, ICON = -62, 145, 35, -35


def pan(angle):
    """The one and only pan: ring + cherry + egg + HANDLE. `angle` is required."""
    if angle is None:
        raise ValueError("A pan always has a handle. Pass an angle.")
    return (
        '<svg class="pan" viewBox="-52 -52 104 104">'
        f'<g transform="rotate({angle})"><rect x="49" y="-6" width="58" height="13" rx="6.5" fill="currentColor"/>'
        '<circle r="47" fill="currentColor"/><circle r="38" fill="#E4002B"/></g>'
        '<ellipse cx="-8" cy="-2" rx="15" ry="11" fill="#FFFDF8"/><circle cx="-8" cy="-2" r="6" fill="#FFC93C"/></svg>'
    )


def stacked(tag=False):
    """Stacked wordmark. Top pans point up, bottom pans point down and out."""
    t = '<div class="tag">ONE KITCHEN</div>' if tag else ""
    return (f'<div class="wm"><div class="l">T{pan(UP)}{pan(UP)}</div><div class="l">MANY</div>'
            f'<div class="l">C{pan(DOWN_L)}{pan(DOWN_R)}KS</div>{t}</div>')


def oneline():
    """One-line wordmark. All four pans point up."""
    return (f'<div class="wm one"><div class="l">T{pan(UP)}{pan(UP)}<i></i>MANY<i></i>C{pan(UP)}{pan(UP)}KS</div></div>')


CSS = f"""
@font-face{{font-family:LF;font-weight:900;src:url({FONTS}/libre-franklin-latin-900-normal.woff2)}}
@font-face{{font-family:Rubik;font-weight:600;src:url({FONTS}/rubik-latin-600-normal.woff2)}}
@font-face{{font-family:Rubik;font-weight:800;src:url({FONTS}/rubik-latin-800-normal.woff2)}}
@font-face{{font-family:Damion;src:url({FONTS}/damion-latin-400-normal.woff2)}}
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:Rubik,sans-serif;color:{C['char']};position:relative;overflow:hidden;
 display:flex;flex-direction:column;align-items:center;justify-content:center}}
.wm,.hl{{font-family:LF;font-weight:900;line-height:.88;letter-spacing:-.045em}}
.wm .l,.hl .l{{display:flex;align-items:flex-end;justify-content:center}}
.pan{{width:.78em;height:.78em;margin:0 .02em .04em;flex:none;overflow:visible}}
.wm.one i{{width:.3em}}
.hl i{{width:.24em}}
.hl{{letter-spacing:-.03em;line-height:.98;text-align:center}}
.tag,.bar{{font-family:Rubik;font-weight:800;letter-spacing:.32em;background:{C['cherry']};color:#fff;display:inline-block}}
.script{{font-family:Damion}}
.checker{{position:absolute;left:0;right:0;background:conic-gradient({C['char']} 25%,{C['paper']} 0 50%,{C['char']} 0 75%,{C['paper']} 0) 0 0/var(--c) var(--c);height:var(--c)}}
.checker.top{{top:0}}.checker.bot{{bottom:0}}
.foot{{position:absolute;left:80px;right:80px;bottom:44px;display:flex;justify-content:space-between;align-items:baseline;font-weight:800;font-size:32px}}
.foot .r{{font-weight:600;font-size:28px}}
"""


def page(w, h, bg, body, extra=""):
    return (f'<!doctype html><meta charset="utf-8"><style>{CSS}html,body{{width:{w}px;height:{h}px}}'
            f'body{{background:{bg}}}{extra}</style><body>{body}</body>')


def avatar(bg, ink):
    # Sized so the whole mark, handles included, sits inside a circle crop.
    return page(512, 512, bg, stacked(), f"body{{color:{ink}}}.wm{{font-size:96px;margin-top:6px}}")


def hat(x, y, w, rot, band):
    """A faint chef hat for backgrounds (same drawing as the site's floating hats)."""
    return (f'<svg class="hat" style="left:{x}px;top:{y}px;width:{w}px;height:{w}px;transform:rotate({rot}deg)" viewBox="0 0 64 64">'
            '<circle cx="20" cy="24" r="13" fill="#FFFDF8"/><circle cx="32" cy="17" r="15" fill="#FFFDF8"/><circle cx="44" cy="24" r="13" fill="#FFFDF8"/>'
            f'<rect x="19" y="26" width="26" height="26" rx="3" fill="#FFFDF8"/><rect x="19" y="43" width="26" height="9" fill="{band}"/></svg>')


def invite():
    """Discord invite background. SQUARE on purpose (1080 drawn at 2x = 2160x2160).

    The phone app asks Discord for a small copy and shows only the middle strip of
    it at full height, so a 16:9 picture comes out blurry there. A square picture
    puts nearly twice as many pixels in that strip. Two layouts share the square:

    - Phone: sees x 290-790 (308-772 on the narrowest), full height, with the invite
      box over y 300-780. Logo sits top centre, text bottom centre.
    - Computer (16:9): sees the full width but only y 236-844, with the invite box in
      the middle. Logo sits on the left, text on the right, hats around them.
      Neither layout can see the other's logo or text.
    """
    hats = "".join(hat(x, y, w, r, band) for x, y, w, r, band in [
        (26, 262, 84, -14, C["cherry"]), (150, 300, 66, 12, C["char"]), (20, 700, 70, 16, C["char"]), (130, 728, 88, -10, C["cherry"]),
        (836, 258, 72, 14, C["char"]), (960, 290, 86, -12, C["cherry"]), (826, 716, 88, 8, C["cherry"]), (966, 742, 64, -18, C["char"])])
    return page(1080, 1080, C["mint"],
        '<div class="checker top" style="--c:27px"></div><div class="checker bot" style="--c:27px"></div>'
        f'{hats}<div class="ph top">{stacked(tag=True)}</div>'
        '<div class="ph low"><div class="bar">THE KITCHEN IS OPEN</div><div class="sub">Every pick voted on.<br>Every result posted.</div></div>'
        f'<div class="pc left">{stacked(tag=True)}</div>'
        '<div class="pc right"><div class="bar">THE KITCHEN IS OPEN</div><div class="sub">Every pick<br>voted on.<br>Every result<br>posted.</div></div>',
        ".hat{position:absolute;opacity:.5}"
        ".ph{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center}"
        ".ph.top{top:66px}.ph.top .wm{font-size:46px}.ph.top .tag{font-size:10px;padding:5px 2px 5px 6px;margin-top:10px}"
        ".wm .l{justify-content:flex-start}"
        ".ph.low{top:858px;gap:16px}"
        f".bar{{font-size:20px;letter-spacing:.14em;padding:8px 9px 8px 13px;background:{C['char']}}}"
        ".sub{font-weight:800;font-size:27px;line-height:1.25;text-align:center}"
        ".pc{position:absolute;top:236px;height:608px;width:250px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px}"
        ".pc.left{left:22px}.pc.right{left:808px}"
        ".pc .wm{font-size:54px}.pc .tag{font-size:12px;padding:6px 3px 6px 7px;margin-top:12px}"
        ".pc .bar{font-size:15px;letter-spacing:.1em;padding:7px 7px 7px 10px}.pc .sub{font-size:30px}")


def chat_bg():
    """iMessage chat background (430x932 drawn at 3x = 1290x2796).

    Message bubbles sit on top of this, so it is a quiet pattern: faint hats, pans
    (handles on, always) and eggs on mint. No words, nothing a bubble could half cover.
    """
    import random
    r = random.Random(20)
    out = ""
    for row in range(9):
        for col in range(4):
            x = col * 108 + (54 if row % 2 else 0) + r.randint(-10, 10) - 10
            y = row * 106 + r.randint(-10, 10) - 6
            kind = (row * 3 + col) % 4
            rot = r.randint(-22, 22)
            if kind in (0, 2):
                out += hat(x, y, r.randint(60, 78), rot, C["cherry"] if kind == 0 else C["char"])
            elif kind == 1:
                out += f'<div class="p" style="left:{x + 8}px;top:{y + 14}px;transform:rotate({rot // 2}deg)">{pan(ICON)}</div>'
            else:
                out += (f'<svg class="egg" style="left:{x + 6}px;top:{y + 10}px;transform:rotate({rot}deg)" viewBox="-30 -30 60 60">'
                        '<ellipse rx="26" ry="19" fill="#FFFDF8"/><circle cx="-2" cy="-2" r="9" fill="#FFC93C"/></svg>')
    # Black (char) at the owner's request, Dec 20. Pans use paper ink on dark, per the brand kit.
    return page(430, 932, C["char"], out,
        f"body{{color:{C['paper']}}}.hat{{position:absolute;opacity:.2}}.egg{{position:absolute;width:56px;height:56px;opacity:.22}}"
        ".p{position:absolute;font-size:50px;opacity:.3}.p .pan{display:block}")


ASSETS = {
    "imessage-background.png": (430, 932, chat_bg(), 3),
    "imessage-icon.png": (512, 512, avatar(C["mint"], C["char"]), 2),
    "discord-invite.png": (1080, 1080, invite(), 2),
    # file: (width, height, html)
    "x-avatar.png": (512, 512, avatar(C["char"], C["paper"])),
    "discord-icon.png": (512, 512, avatar(C["mint"], C["char"])),
    "whop-banner.png": (1500, 500, page(1500, 500, C["mint"],
        f'<div class="checker top" style="--c:40px"></div>{oneline()}'
        '<div class="tag">ONE KITCHEN</div><div class="script">every pick is tested before it\'s served</div>',
        ".wm{font-size:100px;margin-top:64px}.tag{font-size:30px;padding:14px 18px 14px 30px;margin-top:26px}"
        ".script{font-size:42px;margin-top:20px}")),
    "launch/launch-1-hero.png": (1600, 900, page(1600, 900, C["mint"],
        '<div class="checker top" style="--c:48px"></div><div class="checker bot" style="--c:48px"></div>'
        '<div class="script">they say too many cooks spoil the broth.</div>'
        f'<div class="hl"><div class="l">THE<i></i>KITCHEN</div><div class="l">IS<i></i>{pan(DOWN_L)}PEN</div></div>'
        '<div class="bar">TOO MANY COOKS • ONE KITCHEN</div>'
        '<div class="script">every pick is tested before it\'s served</div>',
        ".hl{font-size:186px;margin:26px 0 58px}.script{font-size:56px}"
        ".bar{font-size:36px;letter-spacing:.2em;padding:10px 20px 10px 28px;margin-bottom:54px}")),
    "launch/launch-3-rooms.png": (1600, 900, page(1600, 900, C["char"],
        f'<div class="hl"><div class="l">VIP<i></i>GETS</div><div class="l">THREE<i></i>R{pan(DOWN_L)}{pan(DOWN_R)}MS</div></div>'
        '<div class="rooms">'
        f'<div class="room" style="background:{C["mint"]}"><b>#the-pass</b><span>The Executive<br>Chefs\' picks</span></div>'
        f'<div class="room" style="background:{C["pink"]};color:{C["paper"]}"><b>#the-pastry-case</b><span>Player props &amp;<br>prop parlays</span></div>'
        f'<div class="room" style="background:{C["ember"]}"><b>#the-smoker</b><span>Long shot parlays.<br>Low and slow.</span></div>'
        '</div><div class="bar">$4.99 / MONTH • CANCEL ANYTIME</div>'
        '<div class="foot"><span>toomanycooks.xyz</span><span class="r">21+ • entertainment only</span></div>',
        f"body{{color:{C['paper']};justify-content:flex-start;padding-top:74px}}.hl{{font-size:136px;line-height:.96}}"
        f".rooms{{display:flex;gap:40px;margin:62px 0 50px}}.room{{width:430px;height:290px;border:5px solid {C['paper']};border-radius:24px;"
        f"box-shadow:9px 9px 0 {C['paper']};color:{C['char']};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center}}"
        ".room b{font-weight:800;font-size:40px}.room span{font-weight:600;font-size:37px;line-height:1.35}"
        ".bar{font-size:36px;letter-spacing:.2em;padding:10px 20px 10px 28px}")),
    "launch/launch-4-record.png": (1600, 900, page(1600, 900, C["mint"],
        '<div class="checker top" style="--c:48px"></div>'
        f'<div class="hl"><div class="l">EVERY<i></i>RESULT</div><div class="l">P{pan(DOWN_L)}STED</div></div>'
        '<div class="script">win or loss</div>'
        '<div class="chips"><span>FULL PUBLIC RECORD</span><span>NO DELETED LOSSES</span><span>FLAT UNITS ON SINGLES</span></div>'
        '<div class="url">toomanycooks.xyz</div>'
        '<div class="fine">21+ • entertainment only • bet what you can afford to lose</div>',
        f"body{{justify-content:flex-start;padding-top:112px}}.hl{{font-size:150px;line-height:1.02}}"
        f".script{{font-size:66px;color:{C['cherry']};margin-top:26px}}"
        f".chips{{display:flex;gap:28px;margin-top:34px}}.chips span{{background:{C['char']};color:#fff;font-weight:800;font-size:28px;letter-spacing:.2em;padding:8px 14px 8px 20px}}"
        f".url{{font-family:LF;font-weight:900;font-size:48px;background:{C['paper']};border:5px solid {C['char']};border-radius:30px;box-shadow:9px 9px 0 {C['char']};width:800px;text-align:center;padding:18px 0 22px;margin-top:50px}}"
        ".fine{font-weight:600;font-size:26px;margin-top:44px}")),
}


async def main(only):
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for name, (w, h, html, *scale) in ASSETS.items():
            if only and not any(o in name for o in only):
                continue
            tmp = HERE / f".tmp-{pathlib.Path(name).stem}.html"
            tmp.write_text(html)
            pg = await b.new_page(viewport={"width": w, "height": h}, device_scale_factor=scale[0] if scale else 1)
            await pg.goto(tmp.as_uri())
            await pg.evaluate("document.fonts.ready")
            await pg.screenshot(path=str(HERE / name))
            await pg.close()
            tmp.unlink()
            print("built", name)
        await b.close()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
