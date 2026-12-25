/* Too Many Cooks: the chefs' cards.
   Each Discord post is drawn here, in the browser that posts the pick, as an SVG with the site's own
   fonts baked in, then turned into a PNG. (The server is on Cloudflare's free plan, which leaves no
   room to draw pictures, so the kitchen's own browser does the plating.)

   TMCCards.render(station, { pick, data, record }) -> Promise<Blob>   station: expo | butcher | garde | line | result
   The Lucky 7 Ladder card is station ladder (data = the ladder).
   Scheduled posts use the same drawing: lineboard | prepsheet | recap (a GitHub job opens /plate.html and calls render).
   TMCCards.svg(station, ...) -> { svg, w, h } is the same card for the site itself to show.
*/
window.TMCCards = (() => {
  const C = {
    mint: "#9fe3cf", mint2: "#c9f1e5", cherry: "#e4002b", cherry2: "#b8001f", char: "#1e1b18", paper: "#fffdf8",
    line: "#e6dfd2", mute: "#5d574e", cobalt: "#1d4fd8", yolk: "#ffc93c", win: "#16794a",
    pink: "#db2777", pink2: "#be185d", blush: "#fbcfe8", ember: "#ff7a1a", ember2: "#c2410c", kraft: "#c9a27e", kraft2: "#b48a63",
  };
  const W = 1200;
  const FONTS = [
    ["Libre Franklin", 900, "libre-franklin-latin-900-normal"], ["Libre Franklin", 700, "libre-franklin-latin-700-normal"],
    ["Rubik", 400, "rubik-latin-400-normal"], ["Rubik", 600, "rubik-latin-600-normal"], ["Rubik", 800, "rubik-latin-800-normal"],
    ["Damion", 400, "damion-latin-400-normal"],
  ];
  const LF = "Libre Franklin", RB = "Rubik", DM = "Damion";

  // ---------- fonts, measuring, text ----------
  let fontCSS = null;
  async function loadFonts() {
    if (fontCSS) return fontCSS;
    const b64 = (buf) => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
    const faces = await Promise.all(FONTS.map(async ([fam, wt, file]) => {
      const buf = await fetch("/fonts/" + file + ".woff2").then((r) => { if (!r.ok) throw new Error("font"); return r.arrayBuffer(); });
      // The page measures text with these same files, wherever the card is drawn (the Kitchen page,
      // the site's results, the plating page), so every card is laid out identically.
      try { const face = new FontFace(fam, buf.slice(0), { weight: String(wt) }); await face.load(); document.fonts.add(face); } catch (e) {}
      return `@font-face{font-family:"${fam}";font-weight:${wt};src:url(data:font/woff2;base64,${b64(buf)}) format("woff2")}`;
    }));
    await Promise.all(FONTS.map(([fam, wt]) => document.fonts.load(`${wt} 40px "${fam}"`)));
    fontCSS = faces.join("");
    return fontCSS;
  }
  const mctx = document.createElement("canvas").getContext("2d");
  const tw = (t, size, fam = LF, wt = 900, ls = 0) => { mctx.font = `${wt} ${size}px "${fam}"`; return mctx.measureText(String(t)).width + ls * Math.max(0, String(t).length - 1); };
  const fit = (t, maxW, start, min, fam = LF, wt = 900) => { let s = start; while (s > min && tw(t, s, fam, wt) > maxW) s -= 2; return s; };
  function wrap(t, maxW, size, fam = RB, wt = 400, maxLines = 3) {
    const words = String(t || "").split(/\s+/).filter(Boolean), lines = [];
    let cur = "";
    for (const w of words) {
      const next = cur ? cur + " " + w : w;
      if (tw(next, size, fam, wt) <= maxW || !cur) cur = next; else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines.length = maxLines; let l = lines[maxLines - 1]; while (l && tw(l + "\u2026", size, fam, wt) > maxW) l = l.slice(0, -1); lines[maxLines - 1] = l + "\u2026"; }
    return lines;
  }
  const clip = (t, maxW, size, fam = RB, wt = 400) => { t = String(t || ""); if (tw(t, size, fam, wt) <= maxW) return t; while (t && tw(t + "\u2026", size, fam, wt) > maxW) t = t.slice(0, -1); return t + "\u2026"; };
  const x = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const T = (px, py, t, { size = 30, fam = RB, wt = 400, fill = C.char, anchor = "start", ls = 0, op = 1, rot = 0 } = {}) =>
    `<text x="${px}" y="${py}" font-family="${fam}" font-weight="${wt}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${ls ? ` letter-spacing="${ls}"` : ""}${op < 1 ? ` opacity="${op}"` : ""}${rot ? ` transform="rotate(${rot} ${px} ${py})"` : ""}>${x(t)}</text>`;

  // ---------- shared pieces ----------
  const pan = (cx, cy, s = 1, ink = C.char) =>
    `<g transform="translate(${cx} ${cy}) scale(${s})"><g transform="rotate(-35)"><rect x="49" y="-6" width="58" height="13" rx="6.5" fill="${ink}"/><circle r="47" fill="${ink}"/><circle r="38" fill="${C.cherry}"/></g><ellipse cx="-8" cy="-2" rx="15" ry="11" fill="${C.paper}"/><circle cx="-8" cy="-2" r="6" fill="${C.yolk}"/></g>`;
  const brand = (bx, by, ink = C.char) => pan(bx + 18, by - 10, 0.3, ink) + T(bx + 44, by, "TOO MANY COOKS", { size: 22, fam: LF, wt: 900, fill: ink, ls: 2 });
  function chip(px, py, t, { bg = C.char, fg = C.paper, size = 22, wt = 800, fam = RB, h = 40, pad = 16, r = 20, anchor = "start" } = {}) {
    const w = tw(t, size, fam, wt) + pad * 2, left = anchor === "end" ? px - w : px;
    return { w, svg: `<rect x="${left}" y="${py}" width="${w}" height="${h}" rx="${r}" fill="${bg}"/>` + T(left + pad, py + h / 2 + size * 0.36, t, { size, fam, wt, fill: fg }) };
  }
  function stamp(cx, cy, t, color, { size = 40, rot = -6, op = 1 } = {}) {
    const w = tw(t, size, LF, 900, 3) + 44, h = size + 26;
    return `<g transform="rotate(${rot} ${cx} ${cy})" opacity="${op}"><rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="10" fill="none" stroke="${color}" stroke-width="6"/><rect x="${cx - w / 2 + 8}" y="${cy - h / 2 + 8}" width="${w - 16}" height="${h - 16}" rx="6" fill="none" stroke="${color}" stroke-width="2"/>${T(cx, cy + size * 0.36, t, { size, fam: LF, wt: 900, fill: color, anchor: "middle", ls: 3 })}</g>`;
  }
  // A paper ticket with zigzag top and bottom edges.
  function ticket(px, py, w, h, fill = C.paper, tooth = 14) {
    let d = `M${px} ${py + tooth}`;
    for (let i = 0; i < w / (tooth * 2); i++) d += ` l${tooth} ${-tooth} l${tooth} ${tooth}`;
    d += ` L${px + w} ${py + h - tooth}`;
    for (let i = 0; i < w / (tooth * 2); i++) d += ` l${-tooth} ${tooth} l${-tooth} ${-tooth}`;
    return `<path d="${d} Z" fill="${fill}"/>`;
  }
  const checker = (px, py, w, h, a, b, sq) => {
    let s = `<rect x="${px}" y="${py}" width="${w}" height="${h}" fill="${b}"/>`;
    for (let r = 0; r < Math.ceil(h / sq); r++) for (let c = 0; c < Math.ceil(w / sq); c++) if ((r + c) % 2 === 0) s += `<rect x="${px + c * sq}" y="${py + r * sq}" width="${Math.min(sq, w - c * sq)}" height="${Math.min(sq, h - r * sq)}" fill="${a}"/>`;
    return s;
  };
  const pepper = (px, py, on) =>
    `<g transform="translate(${px} ${py})"><path d="M6 10 C2 26 12 46 34 50 C24 40 22 26 24 12 Z" fill="${on ? C.cherry : "none"}" stroke="${on ? C.cherry2 : "#cfc8bd"}" stroke-width="3" stroke-linejoin="round"/><path d="M14 10 C14 4 20 2 24 4 L22 10" fill="${on ? C.win : "none"}" stroke="${on ? C.win : "#cfc8bd"}" stroke-width="3" stroke-linejoin="round"/></g>`;
  // The Pastry Chef's meter is sweet, not spicy: a cupcake per unit (frosting, sprinkles, a cherry on top).
  const cupcake = (px, py, on) => {
    const line = on ? "#9d174d" : "#cfc8bd";
    return `<g transform="translate(${px} ${py})">`
      + `<path d="M9 31 L37 31 L33 52 L13 52 Z" fill="${on ? C.yolk : "none"}" stroke="${on ? "#b45309" : line}" stroke-width="3" stroke-linejoin="round"/>`
      + (on ? `<path d="M18 33 L19.5 50 M28 33 L26.5 50" stroke="#b45309" stroke-width="2.5" stroke-linecap="round"/>` : "")
      + `<path d="M6 31 C1 22 9 15 15 17 C14 8 27 4 31 12 C39 10 46 21 40 31 Z" fill="${on ? "#ff8fbf" : "none"}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>`
      + (on ? `<path d="M14 24 l5 -2 M24 17 l4 3 M30 25 l5 -1" stroke="${C.paper}" stroke-width="3" stroke-linecap="round"/>` : "")
      + `<circle cx="23" cy="5" r="5.5" fill="${on ? C.cherry : "none"}" stroke="${on ? C.cherry2 : line}" stroke-width="3"/>`
      + `</g>`;
  };
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seedOf = (s) => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 2147483647; return h || 7; };
  const gameLine = (g) => g ? `${g.league} \u00b7 ${g.short} \u00b7 ${g.day.toUpperCase()} \u00b7 ${g.kickoff}` : "";
  const sign = (n) => (n > 0 ? "+" : "") + (Math.round(n * 10) / 10);
  const spr = (v) => (v == null ? "?" : v === 0 ? "PK" : sign(v));
  // A quarter-unit play (0.25u) shows its result to the cent (\u22120.25u, not \u22120.3u); everything else keeps one decimal.
  const dp = (u) => (Math.round(Number(u) * 100) % 10 ? 2 : 1);
  const unitsText = (u) => `${u} UNIT${Number(u) === 1 ? "" : "S"}`;
  const payout = (p) => { const o = Number(String(p.odds || "0").replace("+", "")); return !o ? 0 : Math.round(p.units * (o > 0 ? o : 10000 / -o)) / 100; };
  const propText = (q) => q.player + " " + (q.side === "yes" ? q.market : (q.side === "over" ? "Over " : "Under ") + q.num + " " + q.market);
  const propMarket = (q) => (q.side === "yes" ? q.market : (q.side === "over" ? "OVER " : "UNDER ") + q.num + " " + q.market).toUpperCase();

  function svgDoc(h, body, bg) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}"><style>${fontCSS}</style><rect width="${W}" height="${h}" fill="${bg}"/>${body}</svg>`;
  }
  // The card is drawn as an SVG picture with its fonts inside it, then copied onto a canvas. Safari
  // (every browser on an iPhone) can hand the picture over before those fonts are ready, and the copy
  // then has every shape and no words at all. So the words are checked before the card leaves: the
  // drawing is compared with the same card with its text taken out, and while the two still match
  // it waits and looks again. A card that never gets its words is not sent (the caller posts text).
  async function toPNG(svg, h) {
    const load = (src) => new Promise((ok, no) => { const img = new Image(); img.decoding = "sync"; img.onload = () => ok(img); img.onerror = () => no(new Error("card image")); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src); });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const sw = 300, sh = Math.max(1, Math.round(h / 4));
    const small = (im) => { const c = document.createElement("canvas"); c.width = sw; c.height = sh; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, sw, sh); return g.getImageData(0, 0, sw, sh).data; };
    const same = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
    let img = await load(svg);
    if (/<text[\s>]/.test(svg)) {
      const bare = small(await load(svg.replace(/<text[\s>][\s\S]*?<\/text>/g, "")));
      let ok = false;
      for (let t = 0; t < 14 && !ok; t++) {
        if (t) { await sleep(150); if (t % 3 === 0) img = await load(svg); }
        ok = !same(small(img), bare);
      }
      if (!ok) throw new Error("card text did not draw");
    }
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = h;
    cv.getContext("2d").drawImage(img, 0, 0, W, h);
    return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error("card png"))), "image/png"));
  }

  // ---------- EXPO: the ticket ----------
  function legRows(rows, px, py, w, color, numFill) {
    let s = "", y = py;
    rows.forEach((r, i) => {
      s += `<circle cx="${px + 22}" cy="${y + 4}" r="22" fill="${color}"/>` + T(px + 22, y + 13, String(i + 1), { size: 24, fam: LF, wt: 900, fill: numFill, anchor: "middle" });
      s += T(px + 62, y + 14, clip(r.main, w - 62 - (r.tag ? tw(r.tag, 20, RB, 800) + 50 : 0), 34, LF, 700), { size: 34, fam: LF, wt: 700 });
      if (r.tag) s += chip(px + w, y - 14, r.tag, { bg: C.line, fg: C.char, size: 20, h: 36, anchor: "end" }).svg;
      if (r.sub) s += T(px + 62, y + 48, clip(r.sub, w - 62, 24), { size: 24, fill: C.mute });
      y += r.sub ? 84 : 62;
    });
    return { svg: s, h: y - py };
  }
  function expoCard(pick, data) {
    const g = data && data.found && data.game, kind = pick.type;
    const pit = kind === "longshot", pastry = kind === "prop", legs = pit ? pick.legs || [] : pastry ? pick.props || [] : [];
    const multi = pit || (pastry && legs.length > 1);
    const theme = pit ? { bg: C.char, head: C.char, headInk: C.ember, accent: C.ember2, stampT: "PARLAY", who: "PITMASTER" }
      : pastry ? { bg: C.blush, head: C.pink, headInk: C.paper, accent: C.pink2, stampT: multi ? "PROP PARLAY" : "PROP", who: "PASTRY CHEF" }
      : kind === "bonus" ? { bg: C.yolk, head: C.cobalt, headInk: C.paper, accent: C.cobalt, stampT: "SIDE DISH", who: "THE KITCHEN" }
      : { bg: C.mint, head: C.cherry, headInk: C.paper, accent: C.cherry, stampT: "CHEF'S SPECIAL", who: "THE KITCHEN" };
    const tx = 90, tw0 = 1020, inner = tx + 56, innerW = tw0 - 112;
    let body = "", y = 0;
    // header band
    // The chef who posted it signs the ticket (owner's call, Dec 24): "CHEF NAME" on a single play,
    // "PASTRY CHEF · NAME" / "PITMASTER · NAME" in the other rooms. A pick nobody was tagged on keeps the station name.
    const chefName = String(pick.chef || "").trim().toUpperCase();
    const who = !chefName ? theme.who : pit || pastry ? theme.who + " \u00b7 " + chefName : "CHEF " + chefName;
    const whoMax = innerW - tw("ORDER UP", 66, LF, 900, 1) - 36;
    let whoS = chefName ? 26 : 22; while (whoS > 14 && tw(who, whoS, RB, 800, 3) > whoMax) whoS -= 1;
    const head = (top) => `<rect x="${tx}" y="${top}" width="${tw0}" height="104" fill="${theme.head}"/>` +
      T(inner, top + 72, "ORDER UP", { size: 66, fam: LF, wt: 900, fill: theme.headInk, ls: 1 }) +
      T(tx + tw0 - 56, top + 46, who, { size: whoS, fam: RB, wt: 800, fill: theme.headInk, anchor: "end", ls: 3, op: chefName ? 1 : 0.9 }) +
      T(tx + tw0 - 56, top + 80, pit ? "fresh off the smoker" : pastry ? "fresh from the pastry case" : "hot off the pass", { size: 30, fam: DM, fill: theme.headInk, anchor: "end" });
    const meta = g ? gameLine(g) : `${String(pick.sport || "").toUpperCase()} \u00b7 ${pick.date}`;
    let content = "", cy = 0; // content measured from ticket top + 104
    cy = 104 + 58;
    content += T(inner, cy, clip(meta, innerW - 410, fit(meta, innerW - 410, 26, 19, RB, 600), RB, 600), { size: fit(meta, innerW - 410, 26, 19, RB, 600), wt: 600, fill: C.mute, ls: 1 });
    const stS = theme.stampT.length > 10 ? 30 : 36, stW = tw(theme.stampT, stS, LF, 900, 3) + 44;
    const stampSvg = `<rect x="${tx + tw0 - 56 - stW + 6}" y="${128 - (stS + 26) / 2 + 6}" width="${stW - 12}" height="${stS + 14}" fill="${C.paper}" transform="rotate(-5 ${tx + tw0 - 56 - stW / 2} 128)"/>` + stamp(tx + tw0 - 56 - stW / 2, 128, theme.stampT, theme.accent, { size: stS, rot: -5 });
    cy += 30;
    if (!multi) {
      const big = pastry ? legs[0].player.toUpperCase() : (pick.team + (pick.line ? " " + pick.line : "")).toUpperCase();
      // A long pick ("NO TOUCHDOWN: 1ST TOUCHDOWN") used to run off the right edge at the smallest size.
      // It now breaks onto a second line, and shrinks further only if two lines still can't hold it.
      const bigW = innerW - 20;
      let bs = fit(big, bigW, 140, 64), bigLines = [big];
      if (tw(big, bs, LF, 900) > bigW) {
        for (bs = 96; bs > 44; bs -= 2) { bigLines = wrap(big, bigW, bs, LF, 900, 9); if (bigLines.length <= 2 && bigLines.every((l) => tw(l, bs, LF, 900) <= bigW)) break; }
        if (bigLines.length > 2 || bigLines.some((l) => tw(l, bs, LF, 900) > bigW)) bigLines = wrap(big, bigW, bs, LF, 900, 2).map((l) => clip(l, bigW, bs, LF, 900));
      }
      bigLines.forEach((l, i) => { cy += bs * (i ? 1.02 : 0.95); content += T(inner, cy, l, { size: bs, fam: LF, wt: 900, ls: -2 }); });
      if (pastry) {
        const m = propMarket(legs[0]), ms = fit(m, innerW - 20, 64, 34);
        cy += ms + 10;
        content += T(inner, cy, clip(m, innerW - 20, ms, LF, 900), { size: ms, fam: LF, wt: 900, fill: theme.accent });
      }
      const sub = pastry ? [legs[0].team, pick.odds].filter(Boolean).join("  \u00b7  ") : pick.matchup || (g ? `${g.away.name} at ${g.home.name}` : "");
      if (sub) { cy += 52; content += T(inner, cy, clip(sub, innerW, 32), { size: 32, fill: C.mute }); }
    } else {
      const title = pit ? (legs.length === 1 ? "SINGLE LEG" : `${legs.length}-LEG PARLAY`) : `${legs.length}-LEG PROP PARLAY`;
      cy += 92;
      content += T(inner, cy, String(pick.odds), { size: 104, fam: LF, wt: 900, fill: theme.accent, ls: -2 });
      content += T(inner + tw(pick.odds, 104, LF, 900) + 30, cy - 40, title, { size: fit(title, innerW - tw(pick.odds, 104, LF, 900) - 40, 34, 22), fam: LF, wt: 900 });
      content += T(inner + tw(pick.odds, 104, LF, 900) + 30, cy, `${pick.units}u to win ${payout(pick)}u`, { size: 32, wt: 600, fill: C.mute });
      cy += 56;
      const rows = legs.map((l) => pit
        ? { main: l.pick, sub: [l.kind === "player" ? "Player prop" : "", l.game].filter(Boolean).join(" \u00b7 "), tag: (l.sport || "").replace("College Football", "CFB").replace("College Basketball", "CBB").toUpperCase() }
        : { main: propText(l), sub: l.team || "" });
      const lr = legRows(rows, inner, cy, innerW, pit ? C.ember : C.pink, C.paper);
      content += lr.svg; cy += lr.h - 20;
    }
    // heat
    cy += 70;
    if (!multi) {
      const n = Math.min(5, Math.max(1, Math.round(Number(pick.units) || 1)));
      const sweet = pick.type === "prop"; // the pastry case counts units in cupcakes, everyone else in peppers
      content += T(inner, cy, sweet ? "SUGAR" : "HEAT", { size: 26, fam: LF, wt: 900, ls: 3 });
      for (let i = 0; i < 5; i++) content += sweet ? cupcake(inner + 122 + i * 54, cy - 44, i < n) : pepper(inner + 90 + i * 50, cy - 40, i < n);
      content += T(inner + innerW, cy, unitsText(pick.units), { size: 44, fam: LF, wt: 900, anchor: "end" });
      // the price it was bet at and what a win pays (the pastry ticket already prints its odds up top)
      if (pick.odds && payout(pick)) content += T(inner + innerW, cy - 52, (pastry ? "" : pick.odds + "  \u00b7  ") + `TO WIN ${payout(pick)}U`, { size: 26, fam: LF, wt: 900, fill: theme.accent, anchor: "end", ls: 1 });
    } else {
      content += T(inner, cy, "STAKE", { size: 26, fam: LF, wt: 900, ls: 3 }) + T(inner + 110, cy, unitsText(pick.units), { size: 34, fam: LF, wt: 900 });
      content += T(inner + innerW, cy, `TO WIN ${payout(pick)}U`, { size: 40, fam: LF, wt: 900, fill: theme.accent, anchor: "end" });
    }
    // note
    if (pick.note) {
      const lines = wrap(`\u201c${pick.note}\u201d`, innerW, 40, DM, 400, 2);
      cy += 22;
      lines.forEach((l) => { cy += 48; content += T(inner, cy, l, { size: 40, fam: DM, fill: theme.accent }); });
    }
    cy += 46;
    content += `<line x1="${inner}" y1="${cy}" x2="${inner + innerW}" y2="${cy}" stroke="${C.line}" stroke-width="3" stroke-dasharray="10 8"/>`;
    cy += 48;
    content += brand(inner, cy) + T(inner + innerW, cy, "VIP \u00b7 " + (pit ? "#the-smoker" : pastry ? "#the-pastry-case" : "#the-pass") + " \u00b7 toomanycooks.xyz", { size: 22, wt: 600, fill: C.mute, anchor: "end" });
    const th = cy + 40, H = th + 120;
    // backdrop
    let bg = "";
    if (pit) {
      bg += `<defs><radialGradient id="glow" cx="50%" cy="100%" r="75%"><stop offset="0" stop-color="${C.ember}" stop-opacity=".75"/><stop offset=".55" stop-color="${C.cherry}" stop-opacity=".25"/><stop offset="1" stop-color="${C.char}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#glow)"/>`;
      const r = rnd(seedOf(pick.odds));
      for (let i = 0; i < 16; i++) { const fx = i * 80 + r() * 30, fh = 60 + r() * 90; bg += `<path d="M${fx} ${H} C${fx + 10} ${H - fh * 0.6} ${fx + 46} ${H - fh * 0.7} ${fx + 30} ${H - fh} C${fx + 70} ${H - fh * 0.5} ${fx + 70} ${H - 20} ${fx + 80} ${H} Z" fill="${i % 3 ? C.ember : C.yolk}" opacity="${0.55 + r() * 0.35}"/>`; }
    } else if (pastry) {
      const r = rnd(seedOf(pick.note + legs.length));
      const cols = [C.pink, C.yolk, C.mint, C.cobalt, C.paper, C.cherry];
      for (let i = 0; i < 70; i++) { const sx = r() * W, sy = r() * H; bg += `<rect x="${sx}" y="${sy}" width="22" height="7" rx="3.5" fill="${cols[i % cols.length]}" transform="rotate(${r() * 180} ${sx} ${sy})" opacity=".85"/>`; }
    } else {
      bg += checker(0, H - 46, W, 46, C.char, C.paper, 23);
      bg += checker(0, 0, W, 23, C.char, C.paper, 23);
    }
    const shadow = `<g transform="translate(12 16)" opacity=".22">${ticket(tx, 50, tw0, th, C.char)}</g>`;
    body = bg + `<g transform="rotate(-0.8 ${W / 2} ${H / 2})">${shadow}${ticket(tx, 50, tw0, th)}<g transform="translate(0 64)">${head(0)}${content}${stampSvg}</g></g>`;
    return { svg: svgDoc(H, body, theme.bg), h: H };
  }

  // ---------- BUTCHER: the injury report ----------
  const STATUS = (s) => {
    const k = String(s || "").toLowerCase();
    if (k === "out") return { bg: C.cherry, fg: C.paper, t: "OUT" };
    if (k === "doubtful") return { bg: C.ember, fg: C.char, t: "DOUBTFUL" };
    if (k === "questionable") return { bg: C.yolk, fg: C.char, t: "QUESTIONABLE" };
    if (k.includes("day")) return { bg: C.mint, fg: C.char, t: "DAY-TO-DAY" };
    if (k === "inactive") return { bg: C.line, fg: C.mute, t: "INACTIVE" };
    return { bg: C.line, fg: C.char, t: String(s || "").toUpperCase() };
  };
  const cleaver = (px, py, s = 1) => `<g transform="translate(${px} ${py}) scale(${s}) rotate(-24)"><rect x="-58" y="-38" width="104" height="66" rx="7" fill="${C.paper}" stroke="${C.char}" stroke-width="7"/><circle cx="24" cy="-18" r="8" fill="${C.char}"/><rect x="40" y="-12" width="56" height="20" rx="10" fill="${C.char}"/><path d="M-52 18h90" stroke="#cfc8bd" stroke-width="5"/></g>`;
  // a hanging meat tag
  function tag(px, py, w, h, fill = C.paper) {
    const c = 34;
    return `<path d="M${px + c} ${py} H${px + w} V${py + h} H${px} V${py + c} Z" fill="${fill}" stroke="${C.char}" stroke-width="4"/><circle cx="${px + 26}" cy="${py + 26}" r="9" fill="${C.kraft}" stroke="${C.char}" stroke-width="4"/><path d="M${px + 26} ${py + 17} C${px + 10} ${py - 30} ${px + 60} ${py - 40} ${px + 90} ${py - 60}" stroke="${C.cherry2}" stroke-width="4" fill="none"/>`;
  }
  function injuryTag(px, py, w, t) {
    const rows = t.now.slice(0, 7), more = t.now.length - rows.length;
    const rowH = 66, h = 150 + Math.max(1, rows.length) * rowH + (more > 0 ? 34 : 0) + (t.ir.length ? 54 : 0) + 20;
    let s = tag(px, py, w, h);
    s += T(px + 58, py + 76, t.abbr, { size: 64, fam: LF, wt: 900, ls: -1 });
    if (t.role) { const r = chip(px + w - 24, py + 30, t.role.toUpperCase(), { bg: t.role === "opponent" ? C.char : C.cherry, fg: C.paper, size: 18, h: 34, anchor: "end" }); s += r.svg; }
    const qbOut = t.now.some((i) => i.qb);
    s += T(px + 58, py + 112, clip(t.name, w - 90 - (qbOut ? 190 : 0), 22), { size: 22, wt: 600, fill: C.mute });
    let y = py + 150;
    if (!rows.length) {
      s += stamp(px + w / 2, y + 22, "CLEAN CUTTING BOARD", C.win, { size: 26, rot: -4 });
      y += rowH;
    }
    rows.forEach((i) => {
      const st = STATUS(i.status), c = chip(px + 30, y - 4, st.t, { bg: st.bg, fg: st.fg, size: 18, h: 34, r: 8, pad: 10 });
      s += c.svg;
      const nameX = px + 30 + 168, room = w - (nameX - px) - 24;
      s += T(nameX, y + 20, i.name, { size: fit(i.name, room, 28, 20, LF, 700), fam: LF, wt: 700, fill: i.qb ? C.cherry : C.char });
      s += T(nameX, y + 48, clip([i.pos, i.what].filter(Boolean).join(" \u00b7 "), room, 20, RB, 600), { size: 20, wt: 600, fill: C.mute });
      y += rowH;
    });
    if (more > 0) { s += T(px + 30, y + 14, `+${more} more on the board`, { size: 22, wt: 600, fill: C.mute }); y += 34; }
    if (t.ir.length) {
      y += 14;
      s += `<line x1="${px + 30}" y1="${y - 10}" x2="${px + w - 24}" y2="${y - 10}" stroke="${C.line}" stroke-width="3" stroke-dasharray="8 6"/>`;
      s += T(px + 30, y + 24, clip(`IN THE FREEZER (IR): ${t.ir.join(", ")}`, w - 54, 20, RB, 600), { size: 20, wt: 600, fill: C.cobalt });
    }
    if (qbOut) s += stamp(px + w - 110, py + 104, "QB OUT", C.cherry, { size: 28, rot: -7 });
    return { svg: s, h };
  }
  function butcherCard(d) {
    let s = "", y = 64;
    s += cleaver(120, 96, 0.95);
    s += T(206, y + 50, "THE BUTCHER'S BLOCK", { size: 66, fam: LF, wt: 900, ls: -1 });
    s += T(210, y + 100, d.kind === "parlay" ? "every leg, checked for cuts" : "fresh cuts from the injury report", { size: 40, fam: DM, fill: C.cherry2 });
    y += 150;
    if (d.kind === "parlay") {
      // one long tag: each game, each player
      const rows = [];
      d.games.forEach((g) => { rows.push({ head: gameLine(g.game) }); g.players.forEach((p) => rows.push({ p })); });
      d.lost.forEach((n) => rows.push({ p: { player: n, status: "?" }, lost: true }));
      const h = 70 + rows.reduce((a, r) => a + (r.head ? 56 : 58 + (r.p && r.p.team && r.p.team.names && r.p.team.names.length ? 26 : 0)), 0) + 20;
      let t = tag(60, y + 40, W - 120, h), ty = y + 40 + 70;
      rows.forEach((r) => {
        if (r.head) { t += T(110, ty + 6, r.head, { size: 24, fam: RB, wt: 800, fill: C.mute, ls: 1 }); ty += 56; return; }
        const p = r.p, tm = p.team, cuts = tm ? tm.out + tm.doubtful : 0;
        const st = r.lost ? { bg: C.line, fg: C.char, t: "COULDN'T PLACE" }
          : tm ? (tm.qb ? { bg: C.cherry, fg: C.paper, t: "QB " + (/out/i.test(tm.qb) ? "OUT" : "ON THE BLOCK") } : cuts ? { bg: C.yolk, fg: C.char, t: tm.abbr + " \u00b7 " + tm.out + " OUT" + (tm.doubtful ? " \u00b7 " + tm.doubtful + " DOUBTFUL" : "") } : { bg: C.win, fg: C.paper, t: (tm.abbr ? tm.abbr + " \u00b7 " : "") + "NO KEY CUTS" })
          : p.status ? STATUS(p.status) : { bg: C.win, fg: C.paper, t: "NOT ON THE BLOCK" };
        t += T(110, ty + 8, clip(p.player, 560, 34, LF, 900), { size: 34, fam: LF, wt: 900 });
        const c = chip(W - 90, ty - 22, st.t + (p.what ? " \u00b7 " + p.what.toUpperCase() : ""), { bg: st.bg, fg: st.fg, size: 20, h: 38, r: 8, anchor: "end" });
        t += c.svg; ty += 58;
        if (tm && tm.names && tm.names.length) { t += T(130, ty - 12, clip(tm.names.join("  \u00b7  "), W - 280, 22, RB, 600), { size: 22, fam: RB, wt: 600, fill: C.cherry2 }); ty += 26; }
      });
      s += t; y += 40 + h;
    } else {
      // the prop's player first
      for (const p of d.butcher.players) {
        const st = p.status ? STATUS(p.status) : null;
        const h = 120;
        s += tag(60, y + 40, W - 120, h, st ? C.paper : "#eefaf5");
        s += T(110, y + 40 + 72, clip(p.player.toUpperCase(), 600, 52, LF, 900), { size: 52, fam: LF, wt: 900, ls: -1 });
        s += T(110, y + 40 + 106, st ? "check his status before lock" : "healthy and on the menu", { size: 26, fam: DM, fill: st ? C.cherry2 : C.win });
        const stT = st ? (st.t + (p.what ? " \u00b7 " + p.what.toUpperCase() : "")) : "NOT ON THE BLOCK", stw = tw(stT, 28, LF, 900, 3) + 44;
        s += stamp(W - 90 - stw / 2, y + 40 + 62, stT, st ? (st.bg === C.yolk ? C.ember2 : st.bg) : C.win, { size: 28, rot: -4 });
        y += 40 + h + 10;
      }
      // the two teams, side by side
      const tw2 = (W - 120 - 40) / 2;
      const a = injuryTag(60, y + 60, tw2, d.butcher.teams[0]), b = injuryTag(60 + tw2 + 40, y + 60, tw2, d.butcher.teams[1]);
      s += a.svg + b.svg;
      y += 60 + Math.max(a.h, b.h);
    }
    y += 50;
    s += T(60, y, "OUT = chopped  \u00b7  DOUBTFUL = on the block  \u00b7  QUESTIONABLE = being sharpened  \u00b7  INACTIVE = healthy scratch  \u00b7  IR = in the freezer", { size: fit("OUT = chopped  \u00b7  DOUBTFUL = on the block  \u00b7  QUESTIONABLE = being sharpened  \u00b7  INACTIVE = healthy scratch  \u00b7  IR = in the freezer", W - 120, 21, 15, RB, 600), wt: 600, fill: C.char, op: 0.75 });
    y += 46;
    s += brand(60, y) + T(W - 60, y, d.game ? gameLine(d.game) : "Injuries: ESPN", { size: 22, wt: 600, fill: C.char, anchor: "end", op: 0.75 });
    const H = y + 40;
    // kraft paper fibers
    const r = rnd(seedOf(d.pick)); let fib = "";
    for (let i = 0; i < 90; i++) { const fx = r() * W, fy = r() * H; fib += `<path d="M${fx} ${fy} q${10 + r() * 30} ${r() * 6 - 3} ${30 + r() * 60} ${r() * 10 - 5}" stroke="${C.kraft2}" stroke-width="2" fill="none" opacity=".55"/>`; }
    return { svg: svgDoc(H, fib + s, C.kraft), h: H };
  }

  // ---------- GARDE MANGER: weather, rest and travel ----------
  const thermo = (px, py, level, hot) => `<g transform="translate(${px} ${py})"><rect x="-22" y="0" width="44" height="210" rx="22" fill="${C.paper}" stroke="${C.char}" stroke-width="7"/><circle cx="0" cy="236" r="42" fill="${hot}" stroke="${C.char}" stroke-width="7"/><rect x="-9" y="${200 - level * 180}" width="18" height="${level * 180 + 30}" fill="${hot}"/>${[40, 80, 120, 160].map((t) => `<path d="M28 ${t}h22" stroke="${C.char}" stroke-width="6" stroke-linecap="round"/>`).join("")}</g>`;
  const snowflake = (px, py, s, op) => `<g transform="translate(${px} ${py}) scale(${s})" stroke="${C.paper}" stroke-width="5" stroke-linecap="round" opacity="${op}"><path d="M0 -20V20M-20 0H20M-14 -14L14 14M14 -14L-14 14"/></g>`;
  function weatherPanel(px, py, w, h, wx, g) {
    let s = `<rect x="${px}" y="${py}" width="${w}" height="${h}" rx="22" fill="${C.paper}" stroke="${C.char}" stroke-width="5"/>`;
    s += T(px + 34, py + 56, "WEATHER", { size: 26, fam: LF, wt: 900, ls: 4 });
    if (!wx || wx.indoor || wx.unknown) {
      const head = !wx ? "INDOORS" : wx.indoor ? "DOME GAME" : "FORECAST PENDING";
      const sub = !wx ? "hoops don't get rained out" : wx.indoor ? "climate controlled, weather is off the table" : "too far out for a kickoff forecast";
      s += T(px + 34, py + 170, head, { size: fit(head, w - 68, 80, 40), fam: LF, wt: 900, ls: -1 });
      s += T(px + 34, py + 224, sub, { size: 34, fam: DM, fill: C.cobalt });
      if (wx && wx.venue) s += T(px + 34, py + h - 40, clip(wx.venue, w - 68, 24), { size: 24, wt: 600, fill: C.mute });
      return s;
    }
    const flag = wx.flags.length > 0, hot = wx.temp >= 85 ? C.ember : wx.temp <= 35 ? C.cobalt : C.cherry;
    s += thermo(px + 90, py + 90, Math.max(0.05, Math.min(1, (wx.temp - 10) / 90)), hot);
    s += T(px + 170, py + 190, `${wx.temp}\u00b0`, { size: 120, fam: LF, wt: 900, ls: -3 });
    const stats = [["WIND", `${wx.wind} mph`], ["GUSTS", `${wx.gust} mph`], [wx.snow ? "SNOW/ICE" : "RAIN", `${wx.pop}%`]];
    stats.forEach(([k, v], i) => { const sx = px + 170 + i * 150; s += T(sx, py + 240, k, { size: 18, wt: 800, fill: C.mute, ls: 2 }) + T(sx, py + 276, v, { size: 32, fam: LF, wt: 900 }); });
    const vt = flag ? "WEATHER FLAG" : "CLEAR TO COOK", vw = tw(vt, 24, LF, 900, 3) + 44;
    s += stamp(px + w - 30 - vw / 2, py + 46, vt, flag ? C.cherry : C.win, { size: 24, rot: 4 });
    if (flag) wrap(wx.flags.map((f) => f.charAt(0).toUpperCase() + f.slice(1)).join(" \u00b7 "), w - 200, 24, RB, 700, 2).forEach((l, i) => { s += T(px + 170, py + 322 + i * 30, l, { size: 24, wt: 700, fill: C.cherry2 }); });
    s += T(px + 170, py + h - 24, clip(wx.venue, w - 200, 22), { size: 22, wt: 600, fill: C.mute });
    return s;
  }
  function restPanel(px, py, w, h, r) {
    let s = `<rect x="${px}" y="${py}" width="${w}" height="${h}" rx="22" fill="${C.paper}" stroke="${C.char}" stroke-width="5"/>`;
    s += T(px + 34, py + 56, "REST & TRAVEL", { size: 26, fam: LF, wt: 900, ls: 4 });
    if (!r) { s += T(px + 34, py + 140, "Not tracked for this sport.", { size: 28, fill: C.mute }); return s; }
    const labels = r.teams.map((t) => r.kind === "nfl"
      ? { abbr: t.abbr, big: t.bye ? "OFF A BYE" : `${t.days} DAYS`, small: t.bye ? "fully rested" : t.short ? "short week" : t.roadAgain ? "of rest, road again" : "of rest", warn: t.short || t.roadAgain }
      : { abbr: t.abbr, big: t.b2b ? "BACK-TO-BACK" : "FRESH LEGS", small: t.b2b ? (t.miles ? `${t.miles.toLocaleString()} mi from ${t.from}` : t.from ? `in from ${t.from}` : "played yesterday") : "no game yesterday", warn: t.b2b });
    labels.forEach((l, i) => {
      const ly = py + 90 + i * 150, lw = w - 68;
      s += `<rect x="${px + 34}" y="${ly}" width="${lw}" height="126" rx="14" fill="${l.warn ? "#fff4cc" : C.mint2}" stroke="${l.warn ? C.ember : C.win}" stroke-width="4" stroke-dasharray="${l.warn ? "0" : "12 6"}"/>`;
      s += T(px + 58, ly + 80, l.abbr, { size: 48, fam: LF, wt: 900, ls: -1 });
      const bx = px + 58 + Math.max(110, tw(l.abbr, 48, LF, 900) + 24), room = lw - (bx - px - 34) - 20;
      s += T(bx, ly + 62, l.big, { size: fit(l.big, room, 40, 24), fam: LF, wt: 900, fill: l.warn ? C.ember2 : C.char });
      s += T(bx, ly + 100, l.small, { size: fit(l.small, room, 26, 16, RB, 600), wt: 600, fill: C.mute });
    });
    return s;
  }
  function gardeCard(d) {
    let s = "";
    const r = rnd(seedOf(d.pick));
    for (let i = 0; i < 18; i++) s += snowflake(r() * W, r() * 700, 0.6 + r() * 0.8, 0.5);
    s += thermo(110, 40, 0.3, C.cobalt).replace('translate(110 40)', 'translate(96 46) scale(.42)');
    s += T(150, 104, "WEATHER MANAGER", { size: 54, fam: LF, wt: 900, ls: -1 });
    s += T(152, 150, "the forecast", { size: 40, fam: DM, fill: C.cobalt });
    let H;
    if (d.kind === "parlay") {
      let y = 200;
      d.games.forEach((g) => { const gx = 60 + 34 + tw("WEATHER", 26, LF, 900, 4) + 28;
        s += weatherPanel(60, y, W - 120, 380, g.weather, g.game) + T(gx, y + 55, clip(gameLine(g.game), W - 120 - (gx - 60) - 330, 20, RB, 700), { size: 20, wt: 700, fill: C.mute }); y += 410; });
      H = y + 70;
    } else {
      s += T(W - 60, 150, gameLine(d.game), { size: 22, wt: 700, fill: C.char, anchor: "end", op: 0.75 });
      s += weatherPanel(60, 200, 620, 410, d.weather, d.game);
      s += restPanel(710, 200, 430, 410, d.rest);
      H = 690;
    }
    s += brand(60, H - 40) + T(W - 60, H - 40, "Weather: Open-Meteo \u00b7 Schedule: ESPN", { size: 20, wt: 600, fill: C.char, anchor: "end", op: 0.7 });
    return { svg: svgDoc(H, s, C.mint), h: H };
  }

  // ---------- LINE COOK: the number ----------
  function lineCard(d) {
    let s = "";
    for (let gx = 0; gx < W; gx += 40) s += `<line x1="${gx}" y1="0" x2="${gx}" y2="2000" stroke="${C.paper}" stroke-opacity=".07" stroke-width="2"/>`;
    for (let gy = 0; gy < 2000; gy += 40) s += `<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="${C.paper}" stroke-opacity=".07" stroke-width="2"/>`;
    s += `<g transform="translate(70 52)"><rect width="104" height="84" rx="12" fill="${C.paper}" stroke="${C.char}" stroke-width="6"/><path d="M16 64l24-26 18 12 30-32" fill="none" stroke="${C.cherry}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    s += T(196, 104, "LINE COOK", { size: 66, fam: LF, wt: 900, fill: C.paper, ls: -1 });
    s += T(200, 150, d.kind === "single" ? "where the number's at" : "the game on the board", { size: 40, fam: DM, fill: C.yolk });
    const panel = (py, g, l, showEdge) => {
      let p = `<rect x="60" y="${py}" width="${W - 120}" height="${showEdge && l.edge ? 400 : 300}" rx="22" fill="${C.paper}" stroke="${C.char}" stroke-width="5"/>`;
      p += T(96, py + 52, gameLine(g), { size: 22, wt: 800, fill: C.mute, ls: 1 });
      if (!l || l.none) { p += T(96, py + 170, "NO LINE POSTED YET", { size: 64, fam: LF, wt: 900 }); return { svg: p, h: 300 }; }
      const openT = l.game ? (l.spread ? l.spread.openText : "") : l.spread ? `${l.team} ${spr(l.spread.open)}` : "";
      const nowT = l.game ? (l.spread ? l.spread.nowText : "") : l.spread ? `${l.team} ${spr(l.spread.now)}` : "";
      if (openT) {
        p += T(96, py + 100, "SPREAD \u00b7 OPEN", { size: 20, wt: 800, fill: C.mute, ls: 2 }) + T(96, py + 176, openT, { size: fit(openT, 400, 76, 40), fam: LF, wt: 900, fill: C.mute });
        p += `<path d="M540 ${py + 150} h90 m-26 -26 l26 26 l-26 26" fill="none" stroke="${C.cherry}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
        p += T(670, py + 100, "NOW", { size: 20, wt: 800, fill: C.mute, ls: 2 }) + T(670, py + 176, nowT, { size: fit(nowT, 440, 96, 44), fam: LF, wt: 900 });
      }
      if (l.total) {
        const mv = l.total.open != null ? Math.round((l.total.now - l.total.open) * 10) / 10 : 0;
        const o = `TOTAL  ${l.total.open ?? "?"}`, ow = tw(o, 34, LF, 900);
        p += T(96, py + 252, o, { size: 34, fam: LF, wt: 900, fill: C.mute });
        p += `<path d="M${96 + ow + 20} ${py + 240} h40 m-14 -14 l14 14 l-14 14" fill="none" stroke="${C.cherry}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
        p += T(96 + ow + 80, py + 252, String(l.total.now), { size: 34, fam: LF, wt: 900 });
        if (mv) p += chip(96 + ow + 100 + tw(String(l.total.now), 34, LF, 900), py + 222, `${mv > 0 ? "UP" : "DOWN"} ${Math.abs(mv)}`, { bg: mv > 0 ? C.win : C.cherry, size: 20, h: 40 }).svg;
      }
      if (showEdge && l.edge) {
        const n = l.edge.n, good = n > 0, bad = n < 0;
        const col = good ? C.win : bad ? C.cherry : C.yolk, ink = good || bad ? C.paper : C.char;
        const msg = good ? `WE BEAT THE MARKET BY ${n}` : bad ? `MARKET IS ${-n} BETTER THAN OUR TICKET` : "RIGHT ON THE NUMBER";
        p += `<rect x="96" y="${py + 290}" width="${W - 192}" height="80" rx="14" fill="${col}"/>`;
        p += T(126, py + 344, msg, { size: fit(msg, W - 520, 40, 26), fam: LF, wt: 900, fill: ink });
        p += T(W - 126, py + 344, `OURS ${l.edge.kind === "spread" ? spr(l.edge.ours) : l.edge.ours}  \u00b7  MKT ${l.edge.kind === "spread" ? spr(l.edge.market) : l.edge.market}`, { size: 24, wt: 800, fill: ink, anchor: "end" });
        return { svg: p, h: 400 };
      }
      return { svg: p, h: 300 };
    };
    let y = 200;
    if (d.kind === "parlay") d.games.forEach((g) => { const r = panel(y, g.game, g.line, false); s += r.svg; y += r.h + 26; });
    else { const r = panel(y, d.game, d.line, d.kind === "single"); s += r.svg; y += r.h + 26; }
    const prov = d.kind === "parlay" ? (d.games[0] && d.games[0].line.provider) : d.line && d.line.provider;
    const H = y + 70;
    s += brand(60, H - 40, C.paper) + T(W - 60, H - 40, `Lines: ${prov || "ESPN"} via ESPN`, { size: 20, wt: 600, fill: C.paper, anchor: "end", op: 0.8 });
    return { svg: svgDoc(H, s, C.cobalt), h: H };
  }

  // ---------- DISHWASHER: the result ----------
  function resultCard(pick, record) {
    const r = pick.result;
    const th = r === "win" ? { bg: C.mint, ink: C.win, word: "CLEAN PLATE", line: "licked clean" } : r === "loss" ? { bg: "#ffd9de", ink: C.cherry, word: "SENT BACK", line: "back to the kitchen" } : { bg: C.line, ink: C.mute, word: "COMPED", line: "on the house" };
    // A Lucky 7 Ladder play: dollars, not units. pick.ladder = { n, play, from, to, hits }.
    const lad = pick.type === "ladder" && pick.ladder;
    const profit = lad ? 0 : r === "win" ? (payout(pick) || pick.units) : r === "loss" ? -pick.units : 0; // a win pays its odds; no odds on the pick, it pays its units
    const what = lad ? `${lad.len === 4 ? "Lucky 4s" : "Lucky 7"} \u00b7 Play ${lad.play}` : pick.type === "prop" && pick.props ? (pick.props.length === 1 ? propText(pick.props[0]) : `${pick.props.length}-leg prop parlay ${pick.odds}`) : pick.type === "longshot" ? `${pick.team} ${pick.odds}` : `${pick.team}${pick.line ? " " + pick.line : ""}`;
    const H = 675;
    let s = "";
    // the plate
    s += `<circle cx="300" cy="330" r="210" fill="${C.paper}" stroke="${C.char}" stroke-width="8"/><circle cx="300" cy="330" r="150" fill="none" stroke="${C.line}" stroke-width="10"/>`;
    if (r === "win") s += `<path d="M190 250a130 130 0 0 1 90-70" stroke="${C.mint}" stroke-width="16" stroke-linecap="round" fill="none"/>` + [[460, 150, 18], [500, 200, 10], [420, 110, 8]].map(([a, b, c]) => `<circle cx="${a}" cy="${b}" r="${c}" fill="none" stroke="${C.win}" stroke-width="5"/>`).join("");
    if (r === "loss") s += `<path d="M300 120 L280 220 L320 280 L285 380 L310 540" stroke="${C.char}" stroke-width="7" fill="none" stroke-linejoin="round"/>`;
    s += stamp(300, 330, th.word, th.ink, { size: 50, rot: -12 });
    s += T(580, 150, "THE DISHWASHER", { size: 26, fam: LF, wt: 900, ls: 4, fill: C.char });
    s += T(580, 200, th.line, { size: 40, fam: DM, fill: th.ink });
    // A parlay lists its legs under the title, small, so the card says what cashed (or what didn't).
    const legs = lad ? (pick.legs || []).map((l) => l.pick + (l.sport ? " \u00b7 " + l.sport : "")).filter(Boolean)
      : pick.type === "longshot" ? (pick.legs || []).map((l) => l.pick).filter(Boolean)
      : pick.type === "prop" && (pick.props || []).length > 1 ? pick.props.map(propText) : [];
    const big = what.toUpperCase(), top = legs.length ? 48 : 64, bs = fit(big, 560, top, 36), bl = wrap(big, 560, bs, LF, 900, legs.length ? 1 : 2);
    let y = legs.length ? 252 : 270; bl.forEach((l) => { s += T(580, y, l, { size: bs, fam: LF, wt: 900, ls: -1 }); y += bs + 8; });
    if (legs.length) {
      const many = legs.length > 5, ls = many ? 18 : 21, step = many ? 23 : 28, max = 6;
      y += 4;
      legs.slice(0, legs.length > max ? max - 1 : max).forEach((t, i) => { s += T(580, y, clip(`${i + 1}. ${t}`, 560, ls, RB, 600), { size: ls, wt: 600, fill: C.char }); y += step; });
      if (legs.length > max) { s += T(580, y, `+${legs.length - max + 1} more legs`, { size: ls, wt: 600, fill: C.mute }); y += step; }
      y += 66;
    } else y += 70;
    const money = (v) => "$" + Math.round(v).toLocaleString("en-US");
    const bigTxt = lad ? (r === "win" ? `${money(lad.from)} \u2192 ${money(lad.to)}` : `${money(lad.from)} \u2192 $0`)
      : (profit > 0 ? "+" : profit < 0 ? "\u2212" : "") + Math.abs(profit).toFixed(dp(pick.units)) + "u";
    s += T(580, y, bigTxt, { size: lad ? fit(bigTxt, 560, 80, 48) : legs.length ? 80 : 110, fam: LF, wt: 900, fill: th.ink, ls: -3 });
    if (lad) { pick = { ...pick, final: pick.odds ? `Priced at ${pick.odds}` : "" }; const N = lad.len === 4 ? 4 : 7; record = r === "win" ? (lad.hits >= N ? `LADDER #${lad.n} \u00b7 ${N} FOR ${N}, CASHED` : `LADDER #${lad.n} \u00b7 ${lad.hits} FOR ${lad.hits}`) : `LADDER #${lad.n} \u00b7 BUSTED`; }
    if (pick.final) { y += legs.length ? 44 : 56; s += T(580, y, clip(lad ? pick.final : `Final: ${pick.final}`, 560, 30), { size: 30, wt: 600, fill: C.mute }); }
    // Units only. A pick graded before Dec 19 has "3-1 (+2.0u)" saved on it: show just the units.
    const inParens = record && String(record).match(/\(([^)]+)\)/);
    if (inParens) record = inParens[1];
    if (record) { y += legs.length ? 44 : 52; s += T(580, y, lad ? record : `ALL TIME  ${record}`, { size: 30, fam: LF, wt: 900 }); }
    s += checker(0, H - 46, W, 46, C.char, C.paper, 23);
    s += brand(60, H - 76) + T(W - 60, H - 76, "every result, win or loss \u00b7 toomanycooks.xyz", { size: 20, wt: 600, fill: C.char, anchor: "end", op: 0.75 });
    return { svg: svgDoc(H, s, th.bg), h: H };
  }

  // ---------- the scheduled posts: the same kitchen, drawn from the same data the text would use ----------
  const arrow = (ax, ay, len, sw, col = C.cherry) => `<path d="M${ax} ${ay} h${len} m${-len * 0.36} ${-len * 0.36} l${len * 0.36} ${len * 0.36} l${-len * 0.36} ${len * 0.36}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const cap = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);

  // LINE COOK: big moves since open, across the slate.
  function lineBoard(d) {
    let s = "";
    for (let gx = 0; gx < W; gx += 40) s += `<line x1="${gx}" y1="0" x2="${gx}" y2="2400" stroke="${C.paper}" stroke-opacity=".07" stroke-width="2"/>`;
    for (let gy = 0; gy < 2400; gy += 40) s += `<line x1="0" y1="${gy}" x2="${W}" y2="${gy}" stroke="${C.paper}" stroke-opacity=".07" stroke-width="2"/>`;
    s += `<g transform="translate(70 52)"><rect width="104" height="84" rx="12" fill="${C.paper}" stroke="${C.char}" stroke-width="6"/><path d="M16 64l24-26 18 12 30-32" fill="none" stroke="${C.cherry}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    s += T(196, 104, "LINE COOK", { size: 66, fam: LF, wt: 900, fill: C.paper, ls: -1 });
    s += T(200, 150, "big moves since open", { size: 40, fam: DM, fill: C.yolk });
    if (d.stamp) s += T(W - 60, 150, String(d.stamp).toUpperCase(), { size: 22, wt: 700, fill: C.paper, anchor: "end", op: 0.85 });
    let y = 200;
    (d.rows || []).forEach((r) => {
      const h = 172;
      s += `<rect x="60" y="${y}" width="${W - 120}" height="${h}" rx="22" fill="${C.paper}" stroke="${C.char}" stroke-width="5"/>`;
      if (r.mine) s += `<rect x="60" y="${y}" width="${W - 120}" height="${h}" rx="22" fill="none" stroke="${C.yolk}" stroke-width="10"/><rect x="60" y="${y}" width="${W - 120}" height="${h}" rx="22" fill="none" stroke="${C.char}" stroke-width="3"/>`;
      const tag = r.mine ? chip(W - 92, y + 22, "ON OUR TICKET", { bg: C.cherry, size: 18, h: 36, anchor: "end" }) : null;
      if (tag) s += tag.svg;
      s += T(96, y + 50, clip(`${r.league} \u00b7 ${r.short} \u00b7 ${r.kickoff}`, W - 200 - (tag ? tag.w + 20 : 0), 24, RB, 800), { size: 24, wt: 800, ls: 0.5 });
      const cols = [];
      if (r.spread) cols.push({ label: "SPREAD", note: `${r.spread.by} TOWARD ${r.spread.toward}`, open: String(r.spread.open), now: String(r.spread.now), col: C.cobalt });
      if (r.total) cols.push({ label: "TOTAL", note: `${r.total.up ? "UP" : "DOWN"} ${r.total.by}`, open: String(r.total.open), now: String(r.total.now), col: r.total.up ? C.win : C.cherry });
      cols.forEach((c, i) => {
        const cx = 96 + i * 520;
        s += T(cx, y + 92, c.label, { size: 18, wt: 800, fill: C.mute, ls: 2 });
        s += chip(cx + tw(c.label, 18, RB, 800, 2) + 16, y + 70, c.note, { bg: c.col, size: 16, h: 30, pad: 12, r: 15 }).svg;
        const os = fit(c.open, 170, 40, 22), ns = fit(c.now, 210, 54, 28), ow = tw(c.open, os, LF, 900);
        s += T(cx, y + 148, c.open, { size: os, fam: LF, wt: 900, fill: C.mute });
        s += arrow(cx + ow + 26, y + 134, 36, 7);
        s += T(cx + ow + 84, y + 148, c.now, { size: ns, fam: LF, wt: 900 });
      });
      y += h + 18;
    });
    const H = y + 62;
    s += brand(60, H - 40, C.paper) + T(W - 60, H - 40, "Opening vs current line \u00b7 DraftKings via ESPN", { size: 20, wt: 600, fill: C.paper, anchor: "end", op: 0.8 });
    return { svg: svgDoc(H, s, C.cobalt), h: H };
  }

  // GARDE MANGER: the daily prep sheet (weather flags, rest and travel).
  function prepSheet(d) {
    let s = "";
    const r = rnd(seedOf(d.day));
    for (let i = 0; i < 34; i++) s += snowflake(r() * W, r() * 2200, 0.6 + r() * 0.8, 0.5);
    s += thermo(110, 40, 0.3, C.cobalt).replace("translate(110 40)", "translate(96 46) scale(.42)");
    s += T(150, 104, "WEATHER MANAGER", { size: 54, fam: LF, wt: 900, ls: -1 });
    s += T(152, 150, "the daily prep sheet", { size: 40, fam: DM, fill: C.cobalt });
    s += T(W - 60, 150, String(d.day || "").toUpperCase(), { size: 22, wt: 700, anchor: "end", op: 0.75 });
    const head = (y, t, sub) => T(60, y, t, { size: 26, fam: LF, wt: 900, ls: 4 }) + (sub ? T(60 + tw(t, 26, LF, 900, 4) + 22, y, sub, { size: 22, wt: 600, fill: C.mute }) : "");
    const box = (y, h, fill = C.paper) => `<rect x="60" y="${y}" width="${W - 120}" height="${h}" rx="22" fill="${fill}" stroke="${C.char}" stroke-width="5"/>`;
    let y = 196;
    const wx = d.weather;
    if (wx) {
      s += head(y + 30, "WEATHER", `${wx.checked} outdoor game${wx.checked === 1 ? "" : "s"} checked`);
      y += 54;
      if (!wx.flagged.length) {
        s += box(y, 160) + T(96, y + 84, "NOTHING TO FLAG", { size: 60, fam: LF, wt: 900, ls: -1 });
        s += T(98, y + 130, "calm and dry at every outdoor kickoff", { size: 34, fam: DM, fill: C.cobalt });
        s += stamp(W - 230, y + 80, "CLEAR TO COOK", C.win, { size: 28, rot: 4 });
        y += 178;
      } else wx.flagged.forEach((g) => {
        const sw = tw("WEATHER FLAG", 22, LF, 900, 3) + 44;
        s += box(y, 160);
        s += T(96, y + 52, clip(`${g.league} \u00b7 ${g.short} \u00b7 ${g.kickoff}`, W - 250 - sw, 26, RB, 800), { size: 26, wt: 800 });
        s += T(96, y + 84, clip(g.venue, W - 250 - sw, 20, RB, 600), { size: 20, wt: 600, fill: C.mute });
        s += T(96, y + 130, clip(g.flags.map(cap).join(" \u00b7 "), W - 200, 28, RB, 700), { size: 28, wt: 700, fill: C.cherry2 });
        s += stamp(W - 92 - sw / 2, y + 50, "WEATHER FLAG", C.cherry, { size: 22, rot: 4 });
        y += 178;
      });
    }
    if (d.rest && d.rest.length) {
      y += wx ? 14 : 0;
      s += head(y + 30, "REST & TRAVEL");
      y += 54;
      d.rest.forEach((n) => {
        const lines = wrap(n.bits.map(cap).join(" \u00b7 "), 660, 24, RB, 600, 3), h = Math.max(92, 40 + lines.length * 32 + 12);
        s += box(y, h) + `<rect x="60" y="${y}" width="14" height="${h}" rx="7" fill="${C.ember}"/>`;
        s += T(100, y + 46, n.league, { size: 18, wt: 800, fill: C.mute, ls: 2 }) + T(100, y + 76, clip(n.short, 290, 28, LF, 900), { size: 28, fam: LF, wt: 900 });
        lines.forEach((l, i) => { s += T(420, y + 50 + i * 32 + (h - 40 - lines.length * 32) / 2 - 6, l, { size: 24, wt: 600 }); });
        y += h + 14;
      });
    }
    const H = y + 70;
    s += brand(60, H - 40) + T(W - 60, H - 40, "Weather: Open-Meteo \u00b7 Schedule: ESPN", { size: 20, wt: 600, fill: C.char, anchor: "end", op: 0.7 });
    return { svg: svgDoc(H, s, C.mint), h: H };
  }

  // DISHWASHER: the tab, yesterday's dishes and the running record.
  function recapCard(d) {
    let s = "";
    const rows = d.rows || [];
    s += `<g transform="translate(60 44)"><circle cx="52" cy="52" r="50" fill="${C.paper}" stroke="${C.char}" stroke-width="7"/><circle cx="52" cy="52" r="33" fill="none" stroke="${C.line}" stroke-width="7"/></g>`;
    s += T(190, 104, "THE TAB", { size: 66, fam: LF, wt: 900, ls: -1 });
    s += T(192, 150, "yesterday's dishes, washed and counted", { size: 40, fam: DM, fill: C.cherry });
    s += T(W - 60, 150, String(d.day || "").toUpperCase(), { size: 22, wt: 700, anchor: "end", op: 0.75 });
    const two = rows.some((r) => r.game), rowH = two ? 84 : 66, th = 56 + rows.length * rowH + (d.more > 0 ? 44 : 0) + 30;
    let y = 196;
    s += ticket(68, y, 1064, th);
    y += 44;
    const col = { win: C.win, loss: C.cherry, push: C.mute }, word = { win: "WIN", loss: "LOSS", push: "PUSH" };
    rows.forEach((r, i) => {
      if (i) s += `<path d="M96 ${y - 6}H${W - 96}" stroke="${C.line}" stroke-width="3" stroke-dasharray="4 8"/>`;
      s += `<rect x="96" y="${y + 6}" width="96" height="38" rx="19" fill="${col[r.result] || C.mute}"/>` + T(144, y + 32, word[r.result] || "", { size: 18, wt: 800, fill: C.paper, anchor: "middle", ls: 1 });
      const p = (r.profit > 0 ? "+" : r.profit < 0 ? "\u2212" : "") + Math.abs(r.profit).toFixed(dp(r.units)) + "u";
      s += T(W - 96, y + 38, p, { size: 34, fam: LF, wt: 900, fill: col[r.result] || C.mute, anchor: "end" });
      s += T(W - 290, y + 36, `${r.units}u`, { size: 24, wt: 600, fill: C.mute, anchor: "end" });
      if (r.game) {
        s += T(214, y + 28, clip(r.text, W - 290 - 214 - 90, 28, RB, 700), { size: 28, wt: 700 });
        s += T(214, y + 60, clip(r.game, W - 290 - 214 - 90, 20, RB, 600), { size: 20, wt: 600, fill: C.mute });
      } else s += T(214, y + 36, clip(r.text, W - 290 - 214 - 90, 28, RB, 700), { size: 28, wt: 700 });
      y += rowH;
    });
    if (d.more > 0) { s += T(214, y + 24, `and ${d.more} more`, { size: 24, wt: 600, fill: C.mute }); }
    y = 196 + th + 26;
    const stats = d.stats || [], gap = 18, bw = (W - 120 - gap * (stats.length - 1)) / Math.max(1, stats.length);
    stats.forEach(([k, v], i) => {
      const bx = 60 + i * (bw + gap), first = i === 0;
      s += `<rect x="${bx}" y="${y}" width="${bw}" height="124" rx="18" fill="${first ? C.char : C.paper}" stroke="${C.char}" stroke-width="5"/>`;
      s += T(bx + 22, y + 42, String(k).toUpperCase(), { size: 18, wt: 800, fill: first ? C.mint : C.mute, ls: 2 });
      s += T(bx + 22, y + 94, v, { size: fit(v, bw - 44, 36, 20), fam: LF, wt: 900, fill: first ? C.paper : C.char });
    });
    y += 124;
    const H = y + 120;
    s += checker(0, H - 46, W, 46, C.char, C.paper, 23);
    s += brand(60, H - 76) + T(W - 60, H - 76, "every result, win or loss \u00b7 toomanycooks.xyz", { size: 20, wt: 600, fill: C.char, anchor: "end", op: 0.75 });
    return { svg: svgDoc(H, s, C.mint), h: H };
  }

  // LUCKY 7 LADDER: seven plays in a row, the whole roll riding on each. Play 1 at the bottom, cash out
  // at the top. The play that is up next (or the one just graded) gets the big panel; the rest are thin rungs.
  // d = { n, start, free, plays: [{ legs: [{ pick, sport }], odds, status: "next" | "hit" | "bust" }] }
  const ladderMult = (odds) => { const n = Number(String(odds || "").replace("+", "")); return !n ? 1.5 : n > 0 ? 1 + n / 100 : 1 + 100 / -n; };
  function ladderCard(d) {
    const K = { rung: "#2b2723", edge: "#4b453e", dim: "#a39b8f", soft: "#d8d2c4", sub: "#5d574e", win: "#3ecf8e", winbg: "#17382b" };
    const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
    const N = d.len === 4 ? 4 : 7; // Lucky 7 (7 plays) or Lucky 4s (4 plays)
    // Each ladder has its own colors. Lucky 7: char board, yolk 7, cherry ribbon. Lucky 4s: deep cobalt
    // board, mint 4, yolk ribbon, so the two never look alike in a feed.
    const SCHEMES = {
      char: { bg: C.char, l1: C.paper, l2: C.mint, digit: C.yolk, tag: C.paper, ribbon: C.cherry, rink: C.paper, stamp: C.cherry, sink: C.paper, sline: C.paper, rail: C.yolk, bar: C.yolk, bink: C.char, dead: C.cherry, start: C.yolk, amt: C.mint, foot: C.paper },
      cobalt: { bg: "#0c2370", l1: C.paper, l2: C.yolk, digit: C.mint, tag: C.paper, ribbon: C.yolk, rink: "#0c2370", stamp: C.paper, sink: C.cobalt, sline: C.cobalt, rail: C.mint, bar: C.mint, bink: C.char, dead: C.cherry, start: C.mint, amt: C.yolk, foot: C.paper,
        k: { rung: "#15308a", edge: "#2f52b5", dim: "#a9bdf0", soft: "#cfdbf7", winbg: "#0f4a43" } },
      mint: { bg: C.mint, l1: C.char, l2: C.cherry, digit: C.char, tag: C.char, ribbon: C.char, rink: C.yolk, stamp: C.cherry, sink: C.paper, sline: C.paper, rail: C.char, bar: C.cherry, bink: C.paper, dead: C.char, start: C.char, amt: C.yolk, foot: C.char,
        k: { rung: C.char, edge: "#3a3530", dim: "#b9b0a2", soft: "#e2dccf", winbg: "#14513a", fdim: "#2f5f52", fsoft: "#1e1b18" } },
      cherry: { bg: "#b8001f", l1: C.paper, l2: C.yolk, digit: C.paper, tag: C.paper, ribbon: C.char, rink: C.yolk, stamp: C.yolk, sink: C.char, sline: C.char, rail: C.paper, bar: C.yolk, bink: C.char, dead: C.char, start: C.paper, amt: C.yolk, foot: C.paper,
        k: { rung: "#8a0017", edge: "#d33a52", dim: "#ffc2cb", soft: "#ffe3e7", winbg: "#14513a" } },
    };
    // Each ladder has its own colors so the two never look alike in a feed. d.scheme can override.
    const Z = SCHEMES[d.scheme] || (N === 4 ? SCHEMES.cherry : SCHEMES.char);
    if (Z.k) Object.assign(K, Z.k);
    const plays = (d.plays || []).slice(0, N), start = Number(d.start) || (N === 4 ? 1000 : 300);
    const rungs = [start]; for (let i = 0; i < N; i++) rungs.push(rungs[i] * ladderMult(plays[i] && plays[i].odds));
    const bustAt = plays.findIndex((p) => p.status === "bust"), hits = plays.filter((p) => p.status === "hit").length, cashed = hits === N;
    let big = plays.findIndex((p) => p.status === "next"); if (big < 0) big = bustAt >= 0 ? bustAt : hits - 1;
    const goal = start * Math.pow(1.5, N), goalText = goal >= 1000 ? "$" + Math.floor(goal / 1000) + "K" : money(goal);
    let s = "";
    s += T(60, 150, "LUCKY", { size: 128, fam: LF, wt: 900, fill: Z.l1, ls: -2 }) + T(60, 262, "LADDER", { size: 128, fam: LF, wt: 900, fill: Z.l2, ls: -2 });
    s += T(590, 290, String(N), { size: 380, fam: LF, wt: 900, fill: Z.digit, ls: -10 });
    s += T(64, 318, `${N} plays. ${N} days. ${N} for ${N} cashes.`, { size: 33, wt: 800, fill: Z.tag });
    s += `<g transform="translate(${W - 176} 112) rotate(8)"><rect x="-116" y="-50" width="232" height="100" rx="14" fill="${Z.stamp}"/><rect x="-106" y="-40" width="212" height="80" rx="8" fill="none" stroke="${Z.sline}" stroke-width="3"/>`
      + (d.free ? T(0, -2, "FREE", { size: 44, fam: LF, wt: 900, fill: Z.sink, anchor: "middle", ls: 2 }) + T(0, 28, "LADDER #" + (d.n || 1), { size: 20, wt: 800, fill: Z.sink, anchor: "middle", ls: 3 })
        : T(0, -4, "LADDER", { size: 30, fam: LF, wt: 900, fill: Z.sink, anchor: "middle", ls: 3 }) + T(0, 32, "#" + (d.n || 1), { size: 36, fam: LF, wt: 900, fill: Z.sink, anchor: "middle" })) + `</g>`;
    s += `<rect x="60" y="346" width="${W - 120}" height="92" rx="14" fill="${Z.ribbon}"/>` + T(92, 407, `${money(start)} INTO ${goalText}`, { size: 58, fam: LF, wt: 900, fill: Z.rink, ls: -1 }) + T(W - 92, 404, "every play around -200", { size: 28, wt: 800, fill: Z.rink, anchor: "end" });
    const lx = 60, lw = W - 120, top = 470, gap = 9, R = lx + lw - 36;
    const hs = []; for (let i = 0; i < N; i++) hs.push(i === big && plays[i] ? Math.max(244, 120 + plays[i].legs.length * 60) : 64);
    const base = top + 118 + hs.reduce((a, b) => a + b + gap, 0), H = base + 177;
    s += `<rect x="${lx + 36}" y="${top + 40}" width="22" height="${base - top + 10}" rx="11" fill="${Z.rail}"/><rect x="${lx + lw - 58}" y="${top + 40}" width="22" height="${base - top + 10}" rx="11" fill="${Z.rail}"/>`;
    const dead = bustAt >= 0;
    s += `<rect x="${lx}" y="${top}" width="${lw}" height="104" rx="18" fill="${dead ? Z.dead : Z.bar}"/>`
      + T(lx + 40, top + 68, dead ? `BUSTED ON PLAY ${bustAt + 1}` : cashed ? `CASHED \u00b7 ${N} FOR ${N}` : `CASH OUT \u00b7 ${N} FOR ${N}`, { size: 40, fam: LF, wt: 900, fill: dead ? C.paper : Z.bink, ls: 1 })
      + (dead ? T(lx + lw - 40, top + 70, `${hits} FOR ${N}`, { size: 52, fam: LF, wt: 900, fill: C.paper, anchor: "end" }) : T(lx + lw - 40, top + 76, money(rungs[N]), { size: 80, fam: LF, wt: 900, fill: Z.bink, anchor: "end", ls: -2 }));
    let y = top + 118;
    for (let i = N - 1; i >= 0; i--) {
      const p = plays[i], h = hs[i], st = (p && p.status) || "", next = st === "next", hit = st === "hit", bust = st === "bust", mid = y + h / 2, isBig = i === big && !!p;
      const lit = isBig, ink = lit ? C.char : C.paper, sub = lit ? K.sub : K.dim;
      s += `<rect x="${lx}" y="${y}" width="${lw}" height="${h}" rx="16" fill="${lit ? C.paper : hit ? K.winbg : K.rung}" stroke="${lit ? (bust ? C.cherry : hit ? K.win : C.yolk) : hit ? K.win : K.edge}" stroke-width="${lit ? 8 : 3}"/>`;
      const cf = hit ? (lit ? C.win : K.win) : bust || next ? C.cherry : C.char, mark = hit ? "\u2713" : bust ? "\u2715" : i + 1;
      const legs = p ? p.legs : [], tag = legs.length > 1 ? ` \u00b7 ${legs.length}-LEG PARLAY` : "", label = `PLAY ${i + 1}` + (isBig ? tag : "");
      const to = dead && i >= bustAt ? "" : money(rungs[i + 1]), from = dead && i > bustAt ? "" : money(rungs[i]) + " \u2192";
      if (isBig) {
        const tx = lx + 140;
        s += `<circle cx="${lx + 74}" cy="${mid}" r="42" fill="${cf}"/>` + T(lx + 74, mid + 17, mark, { size: 50, fam: LF, wt: 900, fill: C.paper, anchor: "middle" });
        s += T(tx, y + 50, label, { size: 24, wt: 800, fill: sub, ls: 2 });
        const pill = next ? ["UP NEXT", C.yolk, C.char] : hit ? ["HIT", C.win, C.paper] : ["BUSTED", C.cherry, C.paper];
        const px = tx + tw(label, 24, RB, 800, 2) + 22, pw = tw(pill[0], 20, RB, 800, 1.5) + 44;
        s += `<rect x="${px}" y="${y + 24}" width="${pw}" height="36" rx="18" fill="${pill[1]}"/>` + T(px + pw / 2, y + 50, pill[0], { size: 20, wt: 800, fill: pill[2], anchor: "middle", ls: 1.5 });
        legs.forEach((L, k) => {
          const ly = y + (legs.length === 1 ? 148 : 112) + k * 60, sport = String(L.sport || "").toUpperCase(), room = R - 250 - tx - (sport ? tw(sport, 22, RB, 800, 2) + 14 : 0);
          const z = fit(L.pick, room, 46, 28), t = clip(L.pick, room, z, LF, 900);
          s += T(tx, ly, t, { size: z, fam: LF, wt: 900, fill: ink, ls: -0.5 });
          if (sport) s += T(tx + tw(t, z, LF, 900, -0.5) + 14, ly - 3, sport, { size: 22, wt: 800, fill: sub, ls: 2 });
        });
        if (p.odds) s += `<rect x="${R - 160}" y="${y + 26}" width="160" height="64" rx="12" fill="${C.char}"/>` + T(R - 80, y + 73, p.odds, { size: 42, fam: LF, wt: 900, fill: C.yolk, anchor: "middle" });
        if (bust) s += T(R, y + h - 34, "$0", { size: 84, fam: LF, wt: 900, fill: C.cherry, anchor: "end", ls: -2 }) + T(R, y + h - 112, money(rungs[i]) + " \u2192", { size: 30, wt: 800, fill: sub, anchor: "end" });
        else s += T(R, y + h - 112, from, { size: 30, wt: 800, fill: sub, anchor: "end" }) + T(R, y + h - 34, to, { size: 84, fam: LF, wt: 900, fill: hit ? C.win : C.char, anchor: "end", ls: -2 });
      } else {
        s += `<circle cx="${lx + 62}" cy="${mid}" r="23" fill="${cf}" stroke="${hit || bust ? "none" : K.edge}" stroke-width="3"/>` + T(lx + 62, mid + 10, mark, { size: 28, fam: LF, wt: 900, fill: C.paper, anchor: "middle" });
        s += T(lx + 116, mid + 8, label, { size: 21, wt: 800, fill: sub, ls: 2 });
        const tx = lx + 116 + tw(label, 21, RB, 800, 2) + 20, said = p ? legs.map((L) => L.pick).join(" + ") : dead ? "" : "Pick drops game day";
        s += T(tx, mid + 9, clip(said, R - 300 - tx, 24, LF, 900), { size: 24, fam: LF, wt: 900, fill: p ? C.paper : K.soft });
        s += T(R, mid + 13, to, { size: 38, fam: LF, wt: 900, fill: hit ? K.win : Z.amt, anchor: "end" });
        if (to) s += T(R - 170, mid + 8, from, { size: 21, wt: 600, fill: sub, anchor: "end" });
      }
      y += h + gap;
    }
    s += T(lx + lw / 2, base + 34, `\u2191  START HERE WITH ${money(start)}  \u2191`, { size: 30, fam: LF, wt: 900, fill: Z.start, anchor: "middle", ls: 2 });
    s += T(60, H - 66, "Every ladder gets posted, cashed or busted.", { size: 23, wt: 600, fill: K.fsoft || K.soft });
    s += pan(84, H - 28, 0.2, Z.foot) + T(110, H - 20, "TOO MANY COOKS", { size: 19, wt: 800, fill: Z.foot, ls: 4 }) + T(W - 60, H - 20, "21+ \u00b7 entertainment only \u00b7 toomanycooks.xyz", { size: 19, wt: 600, fill: K.fdim || K.dim, anchor: "end" });
    return { svg: svgDoc(H, s, Z.bg), h: H };
  }

  // One place decides what every card looks like: Discord, the site and the scheduled posts all call this.
  function build(station, { pick, data, record } = {}) {
    const card = station === "expo" ? expoCard(pick, data)
      : station === "butcher" ? butcherCard(data)
      : station === "garde" ? gardeCard(data)
      : station === "line" ? lineCard(data)
      : station === "result" ? resultCard(pick, record)
      : station === "lineboard" ? lineBoard(data)
      : station === "prepsheet" ? prepSheet(data)
      : station === "recap" ? recapCard(data)
      : station === "ladder" ? ladderCard(data) : null;
    if (!card) throw new Error("No card for " + station);
    return card;
  }
  async function render(station, args) {
    await loadFonts();
    const card = build(station, args);
    return toPNG(card.svg, card.h);
  }
  // The same drawing as a picture the page can show as is (the site's results use this).
  async function svg(station, args) {
    await loadFonts();
    const card = build(station, args);
    return { svg: card.svg, w: W, h: card.h };
  }
  return { render, svg };
})();
