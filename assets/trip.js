/* The trip (slides 4–6): a chart-table map of Indonesia with a plane, a train and a ferry.
   Exposes window.Trip = { enter(stop, fromSlide), leave(), resize(), togglePlay(), stopPlay() }.
   Geometry comes from assets/map.js (window.INDO_MAP). */
(() => {
  'use strict';
  const M = window.INDO_MAP;
  const stage = document.querySelector('.trip-stage');
  const noop = () => {};
  if (!M || !stage) { window.Trip = { enter: noop, leave: noop, resize: noop, togglePlay: noop, stopPlay: noop }; return; }

  const NS = 'http://www.w3.org/2000/svg';
  const root = document.documentElement;
  const svg = document.getElementById('map');
  const top = document.getElementById('mapTop');
  const focus = stage.querySelector('.trip-focus');
  const panels = [...stage.querySelectorAll('.trip-panel')];
  const cards = [...stage.querySelectorAll('.postcard')];
  const cntIslands = document.getElementById('cntIslands');
  const cntJava = document.getElementById('cntJava');
  const dotsBox = document.getElementById('dotsJava');
  const playBtn = document.getElementById('tripPlay');

  const motion = () => root.classList.contains('motion-on');
  const P = (lon, lat) => [(lon - M.lon0) * M.s, (M.lat0 - lat) * M.s];
  const mk = (name, attrs, parent) => {
    const e = document.createElementNS(NS, name);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const fmt = n => n.toLocaleString('en-US');
  // while a number is counting, each digit sits in an equal-width cell so the words after it stay still
  const ticking = (el, str) => { el.innerHTML = String(str).replace(/\d/g, '<i class="dg">$&</i>'); };
  const easeIO = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeSine = t => -(Math.cos(Math.PI * t) - 1) / 2;

  /* ───── base map ───── */
  const gGrat = mk('g', null, svg);
  for (let lon = 90; lon <= 150; lon += 5) { const [x] = P(lon, 0); mk('line', { class: 'grat', x1: x, x2: x, y1: 0, y2: M.h }, gGrat); }
  for (let lat = 10; lat >= -15; lat -= 5) { const [, y] = P(0, lat); mk('line', { class: 'grat' + (lat === 0 ? ' grat--eq' : ''), x1: 0, x2: M.w, y1: y, y2: y }, gGrat); }
  mk('path', { class: 'nb', d: M.nb }, svg);
  const allD = M.land.map(l => l.d).join('');
  const halos = [mk('path', { class: 'halo halo--1', d: allD }, svg), mk('path', { class: 'halo halo--2', d: allD }, svg)];
  const gLand = mk('g', null, svg);
  const isles = M.land.map(l => {
    const el = mk('path', { class: 'isl' + (l.n ? ' ' + l.n : ''), d: l.d }, gLand);
    el.style.setProperty('--s0', l.a > 4 ? .97 : l.a > .3 ? .82 : .25);
    return { el, x: l.x, n: l.n };
  });
  const named = n => isles.filter(i => i.n === n).map(i => i.el);

  /* screen-constant items: placed in map units, drawn at a fixed pixel size */
  const items = [];
  let k = 1, ui = 1;          // k: map units per pixel; ui: size of pins and vehicles relative to the screen
  const place = it => it.el.setAttribute('transform',
    `translate(${it.x.toFixed(2)} ${it.y.toFixed(2)}) rotate(${(it.rot || 0).toFixed(1)}) scale(${(k * (it.sc || 1) * (it.ui ? ui : 1)).toFixed(4)}) translate(${it.dx || 0} ${it.dy || 0})`);
  const item = (parent, cls, lon, lat, opt = {}) => {
    const [x, y] = P(lon, lat);
    const it = Object.assign({ el: mk('g', { class: cls }, parent), x, y }, opt);
    items.push(it);
    return it;
  };
  const put = (it, x, y, rot, sc) => { it.x = x; it.y = y; if (rot != null) it.rot = rot; if (sc != null) it.sc = sc; place(it); };

  /* sea routes with small boats (stop 0: "boats are part of daily travel") */
  const SEA = [
    [[106.9, -5.95], [107.9, -3.0], [109.15, -0.1]],
    [[112.75, -7.1], [113.2, -5.2], [114.5, -3.5]],
    [[112.95, -7.0], [116.2, -6.5], [119.3, -5.2]],
    [[119.3, -4.9], [117.9, -3.1], [116.95, -1.4]],
    [[119.6, -5.75], [124.2, -7.1], [128.05, -3.8]],
    [[128.3, -3.5], [129.3, -1.9], [131.15, -1.0]],
    [[115.3, -8.85], [119.4, -10.7], [123.45, -10.3]],
    [[125.3, 1.4], [126.3, 1.7], [127.3, 0.9]],
  ];
  const gSea = mk('g', null, svg);
  const boats = SEA.map(([a, c, b], i) => {
    const A = P(...a), C = P(...c), B = P(...b);
    const path = mk('path', { class: 'sea-route', d: `M${A[0]} ${A[1]}Q${C[0]} ${C[1]} ${B[0]} ${B[1]}` }, gSea);
    const it = item(gSea, 'boatg', a[0], a[1], { ui: 1 });
    mk('circle', { class: 'boat', r: 3.6 }, it.el);
    return { it, path, L: 0, sp: .22 + (i % 3) * .05, ph: i * 1.7 };
  });

  /* labels */
  const gLbl = mk('g', null, svg);
  const label = (text, lon, lat, cls, opt) => { const it = item(gLbl, 'lbl ' + cls, lon, lat, opt); mk('text', null, it.el).textContent = text; return it; };
  label('Sumatra', 101.9, -0.9, 's0');
  label('Kalimantan', 113.7, -0.7, 's0');
  label('Sulawesi', 120.6, -2.05, 's0 lbl--out');
  label('Papua', 137.9, -4.2, 's0');
  label('Java', 110.4, -7.15, 's0 s1');
  label('Java', 114.2, -8.22, 's2');
  label('Bali', 115.07, -8.36, 's1');
  label('Bali', 114.68, -8.27, 's2');
  label('Java Sea', 112.4, -4.95, 'lbl--sea s0');
  label('Java Sea', 110.6, -6.15, 'lbl--sea s1');
  label('Indian Ocean', 117.4, -10.8, 'lbl--sea s0');
  label('Indian Ocean', 109.6, -8.72, 'lbl--sea s1');
  label('Banda Sea', 127.6, -6.0, 'lbl--sea s0');
  label('Pacific Ocean', 139.4, 2.4, 'lbl--sea s0');
  const lblStrait = label('Bali Strait', 114.462, -8.335, 'lbl--sea s2 late');
  label('Equator', 94.8, 0, 'lbl--eq s0', { dy: -6 });

  /* ───── top layer: routes, pins, vehicles ───── */
  const crPath = pts => {
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  };
  const defs = mk('defs', null, top);
  const clipFor = id => { const c = mk('clipPath', { id }, defs); return mk('rect', { x: 0, y: 0, width: 0, height: M.h }, c); };
  const clipTo = (rect, x0, x1) => { rect.setAttribute('x', Math.min(x0, x1)); rect.setAttribute('width', Math.abs(x1 - x0)); };
  const clipFlight = clipFor('clipFlight'), clipLand = clipFor('clipLand'), clipRail = clipFor('clipRail');

  const JKT = [106.845, -6.2], BWI = [114.385, -8.155], GIL = [114.462, -8.148];
  const flightPts = [[92.6, 7.6], [98.5, 3.6], [104.5, 0.2], [111, -2.4], [118.5, -3.6], [126.5, -2.9], [134, -3.1], [144, -1.6]].map(p => P(...p));
  const flightPath = mk('path', { class: 'route', d: crPath(flightPts), 'clip-path': 'url(#clipFlight)' }, top);
  const [lx0, ly0] = P(114.8, -4.5), [lcx, lcy] = P(109.4, -4.3), [lx1, ly1] = P(...JKT);
  const landPath = mk('path', { class: 'route', d: `M${lx0} ${ly0}Q${lcx} ${lcy} ${lx1} ${ly1}`, 'clip-path': 'url(#clipLand)' }, top);
  const railPts = [JKT, [107.45, -6.42], [108.55, -6.78], [109.15, -6.95], [109.7, -6.98], [110.42, -7.05], [111.6, -7.18], [112.72, -7.3], [113.22, -7.8], [113.72, -8.17], [114.2, -8.2], BWI].map(p => P(...p));
  const railD = crPath(railPts);
  const gRail = mk('g', { 'clip-path': 'url(#clipRail)' }, top);
  const railPath = mk('path', { class: 'route route--rail', d: railD }, gRail);
  mk('path', { class: 'route route--ties', d: railD }, gRail);
  const [fx0, fy0] = P(...BWI), [fx1, fy1] = P(...GIL);
  const ferryPath = mk('path', { class: 'route route--ferry', d: `M${fx0} ${fy0}Q${(fx0 + fx1) / 2} ${(fy0 + fy1) / 2 - 1.1} ${fx1} ${fy1}` }, top);

  const pin = (lon, lat) => { const it = item(top, 'pin', lon, lat, { ui: 1 }); mk('circle', { class: 'pin-ring', r: 11 }, it.el); mk('circle', { class: 'pin-dot', r: 5.5 }, it.el); return it; };
  const pinJ = pin(...JKT), pinB = pin(...BWI), pinG = pin(...GIL);
  const gCity = mk('g', null, top);
  const city = (text, lon, lat, cls, opt) => { const it = item(gCity, 'lbl lbl--city ' + cls, lon, lat, opt); mk('text', null, it.el).textContent = text; return it; };
  const lblJ = city('Jakarta', JKT[0], JKT[1], 's1 late', { dx: 12, dy: -10 });
  const lblB = city('Banyuwangi', BWI[0], BWI[1], 's1 s2 late end', { dx: -13, dy: 5 });

  const PLANE = 'M22 0C22-2.4 18-3.2 12-3.2H5L-5-19h-4.5l4.6 15.8h-8.6L-17.5-9h-3.6L-19 0l-2.1 9h3.6l4-5.8h8.6L-9.5 19H-5L5 3.2h7C18 3.2 22 2.4 22 0Z';
  const shadow = item(top, 'veh', 100, 0, { sc: 1.25, ui: 1 });
  mk('path', { class: 'plane-shadow', d: PLANE }, shadow.el);
  const plane = item(top, 'veh', 100, 0, { sc: 1.25, ui: 1 });
  mk('path', { class: 'plane-body', d: PLANE }, plane.el);
  const cars = [0, 1, 2].map(i => {
    const it = item(top, 'veh car', JKT[0], JKT[1], { ui: 1 });
    mk('rect', { x: -9, y: -4.6, width: 18, height: 9.2, rx: i === 0 ? 4 : 2.2 }, it.el);
    mk('rect', { class: 'win', x: -5.5, y: -2, width: 11, height: 4, rx: 1 }, it.el);
    return it;
  });
  const ferry = item(top, 'veh', BWI[0], BWI[1], { sc: 1.8, ui: 1 });
  mk('path', { class: 'ferry-wake', d: 'M-13 -4q-7 2-12 -1M-13 4q-7 -2-12 1' }, ferry.el);
  mk('path', { class: 'ferry-hull', d: 'M-12-5.5H5Q14 0 5 5.5H-12Q-14.5 0-12-5.5Z' }, ferry.el);
  mk('rect', { class: 'ferry-cabin', x: -7, y: -2.6, width: 9, height: 5.2, rx: 1.2 }, ferry.el);

  const show = (it, on) => it.el.classList.toggle('show', !!on);
  const len = p => p._L || (p._L = p.getTotalLength());
  const at = (path, t) => {
    const L = len(path), s = Math.max(0, Math.min(1, t)) * L;
    const p = path.getPointAtLength(s), a = path.getPointAtLength(Math.max(0, s - 1.5)), b = path.getPointAtLength(Math.min(L, s + 1.5));
    return { x: p.x, y: p.y, a: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI };
  };

  /* dots for 56.1% */
  const dots = [];
  for (let i = 0; i < 100; i++) dots.push(dotsBox.appendChild(document.createElement('i')));
  const setDots = n => dots.forEach((d, i) => d.classList.toggle('on', i < n));

  /* ───── camera ───── */
  const BOX = { all: [94.6, 6.4, 141.4, -11.3], java: [104.85, -5.6, 115.3, -8.95], straitWide: [113.3, -7.6, 115.95, -8.95], strait: [114.12, -7.98, 114.78, -8.38] };
  let W = 1, Hh = 1, fcx = .5, fcy = .7, views = {}, view = null, target = 'all';
  const toView = b => {
    const f = focus.getBoundingClientRect();
    const [x0, y0] = P(b[0], b[1]), [x1, y1] = P(b[2], b[3]);
    const sc = Math.min(f.width / (x1 - x0), f.height / (y1 - y0));
    return { fx: (x0 + x1) / 2, fy: (y0 + y1) / 2, w: W / sc };
  };
  const setView = v => {
    view = v;
    const h = v.w * Hh / W, x = v.fx - fcx * v.w, y = v.fy - fcy * h;
    const vb = `${x.toFixed(2)} ${y.toFixed(2)} ${v.w.toFixed(2)} ${h.toFixed(2)}`;
    svg.setAttribute('viewBox', vb); top.setAttribute('viewBox', vb);
    k = v.w / W;
    top.style.setProperty('--k', k.toFixed(4));
    for (const it of items) place(it);
  };
  function resize() {
    const s = stage.getBoundingClientRect(), f = focus.getBoundingClientRect();
    if (!s.width || !s.height) return;
    W = s.width; Hh = s.height;
    ui = Math.max(.6, Math.min(1.2, Math.min(W / 100, Hh / 56.25) / 15));
    fcx = (f.left - s.left + f.width / 2) / W; fcy = (f.top - s.top + f.height / 2) / Hh;
    for (const n in BOX) views[n] = toView(BOX[n]);
    setView(views[target]);
  }

  /* ───── tiny timeline helpers (all cancel when gen changes) ───── */
  let gen = 0;
  const sleep = (ms, g) => new Promise(r => setTimeout(() => r(g === gen), ms));
  const tween = (dur, fn, ease, g) => new Promise(res => {
    if (!motion() || dur <= 0) { fn(1); return res(g === gen); }
    const t0 = performance.now();
    const step = now => {
      if (g !== gen) return res(false);
      const t = Math.min(1, (now - t0) / dur);
      fn((ease || easeIO)(t));
      t < 1 ? requestAnimationFrame(step) : res(true);
    };
    requestAnimationFrame(step);
  });
  const camTo = (name, dur, g, ease) => {
    target = name;
    const a = view, b = views[name];
    if (!a) { setView(b); return Promise.resolve(true); }
    stage.classList.add('is-moving');
    const r = b.w / a.w, same = Math.abs(a.w - b.w) < 1e-6;
    return tween(dur, t => {
      const w = a.w * Math.pow(r, t), m = same ? 1 - t : (w - b.w) / (a.w - b.w);
      setView({ fx: b.fx + (a.fx - b.fx) * m, fy: b.fy + (a.fy - b.fy) * m, w });
    }, ease, g).then(ok => { if (g === gen) stage.classList.remove('is-moving'); return ok; });
  };

  /* ───── state ───── */
  let stop = 0, live = false, revealed = false, railDone = false, ferryOn = false, ferryT0 = 0;
  const revealAll = () => { isles.forEach(i => i.el.classList.add('on')); revealed = true; stage.classList.add('is-revealed'); cntIslands.textContent = fmt(17380); };
  const hideAll = () => { isles.forEach(i => i.el.classList.remove('on')); revealed = false; stage.classList.remove('is-revealed'); };
  const hl = on => named('java').forEach(e => e.classList.toggle('hl', on));
  const hlBali = on => named('bali').forEach(e => e.classList.toggle('hl2', on));
  const late = (it, on) => it.el.classList.toggle('show', !!on);
  const vis = (el, on) => { el.style.opacity = on ? '' : '0'; };
  const setRail = on => { railDone = on; clipTo(clipRail, railPts[0][0] - 2, on ? railPts[railPts.length - 1][0] + 4 : railPts[0][0] - 2); cars.forEach(c => show(c, false)); show(pinB, on); late(lblB, on); };
  const resetVehicles = () => { [plane, shadow, ferry, ...cars].forEach(v => show(v, false)); ferryOn = false; late(lblStrait, false); vis(flightPath, false); vis(landPath, false); vis(ferryPath, false); };
  const setPanel = s => {
    stage.dataset.stop = s;
    panels.forEach(p => p.classList.toggle('is-active', +p.dataset.stop === s));
    cards.forEach(c => c.classList.toggle('is-on', +c.dataset.stop === s));
  };

  async function flyOver(g) {
    hideAll(); hl(false); hlBali(false); setRail(false);
    [pinJ, pinG].forEach(p => show(p, false)); late(lblJ, false);
    ticking(cntIslands, '0');
    clipTo(clipFlight, 0, 0); vis(flightPath, true);
    const x0 = flightPts[0][0];
    let idx = 0, shown = 0;
    await sleep(650, g);
    if (g !== gen) return;
    show(plane, true); show(shadow, true);
    const ok = await tween(5600, t => {
      const p = at(flightPath, t);
      put(plane, p.x, p.y, p.a, 1.25); put(shadow, p.x + 14 * k * ui, p.y + 20 * k * ui, p.a, 1.25);
      clipTo(clipFlight, x0, p.x);
      const lead = p.x + 70;
      while (idx < isles.length && isles[idx].x <= lead) isles[idx++].el.classList.add('on');
      shown += (17380 * idx / isles.length - shown) * .16;
      ticking(cntIslands, fmt(Math.round(shown)));
    }, easeSine, g);
    if (!ok) return;
    revealAll();
    show(plane, false); show(shadow, false); vis(flightPath, false);
  }

  async function landAndRide(g, withLanding) {
    const count = sleep(900, g).then(ok => ok && tween(1900, t => { const v = 56.1 * t; if (t < 1) ticking(cntJava, v.toFixed(1)); else cntJava.textContent = '56.1'; setDots(Math.round(v)); }, easeOut, g));
    if (withLanding) {
      show(pinJ, false); late(lblJ, false);
      clipTo(clipLand, 0, 0); vis(landPath, true);
      await sleep(1000, g); if (g !== gen) return;
      show(plane, true); show(shadow, true);
      const ok = await tween(2500, t => {
        const p = at(landPath, t), sc = 1.3 - .78 * t;
        put(plane, p.x, p.y, p.a, sc); put(shadow, p.x + 14 * k * ui * (1 - t), p.y + 22 * k * ui * (1 - t), p.a, sc);
        clipTo(clipLand, lx0, p.x);
      }, easeOut, g);
      if (!ok) return;
      show(plane, false); show(shadow, false); vis(landPath, false);
    }
    show(pinJ, true); late(lblJ, true);
    await count;
    if (railDone) return;
    await sleep(700, g); if (g !== gen) return;
    cars.forEach(c => show(c, true));
    const L = len(railPath), x0 = railPts[0][0] - 2;
    const ok = await tween(4600, t => {
      const gap = 21 * k * ui / L;
      cars.forEach((c, i) => { const p = at(railPath, t - i * gap); put(c, p.x, p.y, p.a); });
      clipTo(clipRail, x0, at(railPath, t).x + 1.5 * k);
    }, easeIO, g);
    if (!ok) return;
    railDone = true; clipTo(clipRail, x0, railPts[railPts.length - 1][0] + 4);
    show(pinB, true); late(lblB, true);
    await sleep(900, g); if (g !== gen) return;
    cars.forEach(c => show(c, false));
  }

  function ambient(now) {
    if (!live) return;
    requestAnimationFrame(ambient);
    const t = now / 1000;
    if (stop === 0 && revealed) {
      for (const b of boats) {
        if (!b.L) b.L = b.path.getTotalLength();
        const u = (Math.sin(t * b.sp + b.ph) + 1) / 2, p = b.path.getPointAtLength(b.L * u);
        put(b.it, p.x, p.y);
      }
    }
    if (stop === 2 && ferryOn) {
      const ph = (t - ferryT0) * .42, u = (1 - Math.cos(ph)) / 2, back = Math.sin(ph) < 0;
      const p = at(ferryPath, u);
      put(ferry, p.x, p.y, p.a + (back ? 180 : 0) + Math.sin(t * 2.2) * 3);
    }
  }

  async function enter(s, from) {
    const g = ++gen;
    const inside = from >= 4 && from <= 6;
    stop = s;
    if (!views.all) resize();
    setPanel(s);
    stage.classList.add('is-live');
    if (!live) { live = true; requestAnimationFrame(ambient); }
    resetVehicles();

    if (!motion()) {               // static version: final state of each stop
      revealAll(); hl(s > 0); hlBali(s === 2); setRail(s > 0);
      show(pinJ, s === 1); late(lblJ, s === 1); show(pinG, s === 2);
      cntJava.textContent = '56.1'; setDots(56);
      vis(ferryPath, s === 2); late(lblStrait, s === 2); if (s === 2) { show(ferry, true); put(ferry, (fx0 + fx1) / 2, (fy0 + fy1) / 2 - .5, 0); }
      target = s === 0 ? 'all' : s === 1 ? 'java' : 'strait'; setView(views[target]);
      return;
    }

    if (s === 0) {
      hl(false); hlBali(false);
      [pinJ, pinB, pinG].forEach(p => show(p, false)); [lblJ, lblB].forEach(l => late(l, false));
      if (!inside || !revealed) { target = 'all'; setView(views.all); await flyOver(g); }
      else { setRail(false); camTo('all', 1700, g); }
    } else if (s === 1) {
      if (!revealed) revealAll();
      if (!inside) { setView(views.all); setRail(false); }
      hlBali(false); show(pinG, false);
      if (railDone) { show(pinB, true); late(lblB, true); }
      camTo('java', 1900, g);
      setTimeout(() => { if (g === gen) hl(true); }, 700);
      ticking(cntJava, '0.0'); setDots(0);
      await landAndRide(g, from !== 6);
    } else {
      if (!revealed) revealAll();
      hl(true); setRail(true); show(pinJ, false); late(lblJ, false);
      if (!inside) setView(views.java);
      vis(ferryPath, true);
      const ok = await camTo('straitWide', 1900, g);
      if (!ok) return;
      hlBali(true); show(pinG, true);
      show(ferry, true); ferryOn = true; ferryT0 = performance.now() / 1000;
      setTimeout(() => { if (g === gen) late(lblStrait, true); }, 4200);
      camTo('strait', 13000, g, easeOut);
    }
  }

  function leave() { gen++; live = false; stage.classList.remove('is-live', 'is-moving'); }

  /* ───── Play the trip ───── */
  let playing = false, playGen = 0;
  const setBtn = () => {
    playBtn.querySelector('span').textContent = playing ? 'Stop' : 'Play the trip';
    playBtn.querySelector('use').setAttribute('href', playing ? '#i-stop' : '#i-play');
  };
  function stopPlay() { if (!playing) return; playing = false; playGen++; setBtn(); }
  async function togglePlay() {
    if (playing) return stopPlay();
    const D = window.Deck; if (!D) return;
    playing = true; setBtn();
    const pg = ++playGen;
    const wait = ms => new Promise(r => setTimeout(() => r(pg === playGen), ms));
    if (D.current() === 4) enter(0, 0); else D.go(4, { keepPlay: true });
    if (!(await wait(motion() ? 9000 : 3500))) return;
    D.go(5, { keepPlay: true });
    if (!(await wait(motion() ? 11500 : 3500))) return;
    D.go(6, { keepPlay: true });
    if (!(await wait(motion() ? 9000 : 3500))) return;
    stopPlay();
  }
  playBtn.addEventListener('click', togglePlay);

  /* ───── init ───── */
  setPanel(0);
  resetVehicles();
  if (!root.classList.contains('anim')) revealAll();
  resize();
  window.Trip = { enter, leave, resize, togglePlay, stopPlay };
})();
