# Too Many Cooks brand kit

## The one rule

**Every pan has a handle. Always. No size, colour or platform exception.**

A red circle with an egg is not the logo. A pan is: ring, cherry centre, egg, handle.
If a pan would be too small to show its handle, make the mark bigger or use the
pan icon alone. Never drop the handle.

Plain text is fine. "TOO MANY COOKS" set in ordinary letters (card footers, the
site header, red bars) needs no pans. The rule applies whenever an O is drawn as a pan.

## The pan

One shape, used everywhere. Do not redraw it.

```svg
<g transform="rotate(ANGLE)">
  <rect x="49" y="-6" width="58" height="13" rx="6.5" fill="INK"/>  <!-- handle -->
  <circle r="47" fill="INK"/><circle r="38" fill="#E4002B"/>
</g>
<ellipse cx="-8" cy="-2" rx="15" ry="11" fill="#FFFDF8"/><circle cx="-8" cy="-2" r="6" fill="#FFC93C"/>
```

It lives in three places that must stay identical: `#pan` in `public/index.html`,
`pan()` in `public/cards.js`, and `pan()` in `brand/make.py`.
INK is char `#1E1B18` on light backgrounds and paper `#FFFDF8` on dark ones.
Inside lettering the pan is `.78em` wide.

## Which way the handle points

| Where the pan sits | Angle | Looks like |
|---|---|---|
| Top line of a block (TOO), or a one-line wordmark | -62° | up and to the right |
| A lower line, left pan of a pair or a single pan (first O in COOKS, OPEN, POSTED) | 145° | down and to the left |
| A lower line, right pan of a pair (second O in COOKS, ROOMS) | 35° | down and to the right |
| Standalone pan icon | -35° | up and to the right |

Handles point away from the line of text next to them, so they never cut through it.

## The marks

| Mark | Use it for | Pans |
|---|---|---|
| Stacked wordmark (TOO / MANY / COOKS) | Site hero, link preview, profile pictures, Discord banner, Whop product image | 4, top pair up, bottom pair down |
| One-line wordmark | Wide banners | 4, all up |
| Pan icon | Favicon, phone icon, Whop logo, site header, card footers | 1 |
| Headline pan (one O in a headline) | Launch and promo graphics | Same pan, same rule |

## Where each file is used

| File | Used on |
|---|---|
| `whop-banner.png` (1500x500) | X banner, Whop store banner |
| `x-avatar.png` (512, char) | X profile picture |
| `discord-icon.png` (512, mint) | Discord server icon |
| `launch/launch-1-hero.png`, `-3-rooms.png`, `-4-record.png` (1600x900) | X launch posts |
| `launch/launch-2-brigade.png` | X launch post (no pans in it) |
| `public/img/og.png` | Link preview for the site |
| `public/favicon.svg`, `public/img/apple-touch-icon.png` | Browser tab and phone icon |

The Discord server banner and the Whop product image are uploaded on those sites
and are not in this repo. Both use the stacked wordmark with handles.

## Colours and type

Mint `#9FE3CF`, cherry `#E4002B`, char `#1E1B18`, paper `#FFFDF8`, yolk `#FFC93C`,
cobalt `#1D4FD8`, pink `#DB2777` (pastry case), ember `#FF7A1A` (smoker).
Libre Franklin 900 for headlines and the wordmark, Rubik 600/800 for everything else,
Damion for script lines.

## Making or changing a graphic

Do not hand-draw a logo file. Add it to `ASSETS` in `brand/make.py` and run:

```
python3 brand/make.py            # rebuild all
python3 brand/make.py x-avatar   # rebuild one
```

`make.py` has one `pan(angle)` function and it refuses to draw a pan without an angle,
so a handle-less pan cannot come out of it.

## Check before anything goes live

1. Count the pans. Does each one have a handle?
2. Do the handles follow the angle table?
3. Is it the same pan shape, not a redrawn one?
4. Do two marks on the same screen (banner and profile picture) match?
5. Describing the smoker: no odds (no "+5000").
