/* Deck behaviour: slide tracking, keyboard / wheel / touch navigation, the route rail,
   the six-step tracker, the overview, and small per-slide effects.
   Exposes window.Deck = { go(n, opts), next(), prev(), current() }. */
(() => {
  'use strict';
  const root = document.documentElement, body = document.body;
  const deck = document.getElementById('deck');
  const anchors = [...document.querySelectorAll('[data-slide]')].sort((a, b) => a.dataset.slide - b.dataset.slide);
  const N = anchors.length;
  const tripEl = document.getElementById('trip');
  const tripStage = tripEl.querySelector('.trip-stage');
  const Trip = window.Trip;
  const mq = matchMedia('(min-width: 900px) and (min-height: 520px) and (min-aspect-ratio: 5/4)');
  const CHAPTERS = ['Opening', 'A short trip across Indonesia', 'How e-government works', 'Indonesia’s experience', 'Evaluating the paper in six steps', 'Closing'];
  const STEP_START = { 1: 12, 2: 13, 3: 14, 4: 15, 5: 16, 6: 17 };
  const STEP_NAME = { 1: 'Analyse the abstract', 2: 'Identify the research problem', 3: 'Analyse the methodology', 4: 'Analyse the results and findings', 5: 'Identify the contribution', 6: 'After the paper' };
  const isTrip = n => n >= 4 && n <= 6;
  const motion = () => root.classList.contains('motion-on');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = n => String(n).padStart(2, '0');

  let deckMode = false, H = 0, tops = [], cur = 0, animating = false, ovOpen = false, holdEnter = false, chapterBusy = false;

  /* ───── build: word splits, rail, steps, overview, mini map ───── */
  document.querySelectorAll('[data-words]').forEach(p => {
    const words = p.textContent.trim().split(/\s+/);
    p.textContent = '';
    words.forEach((w, i) => { const s = document.createElement('span'); s.className = 'w'; s.style.setProperty('--w', i); s.textContent = w; p.append(s, ' '); });
  });

  const railTrack = document.getElementById('railTrack'), railMarker = document.getElementById('railMarker');
  const stops = anchors.map((a, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'stop'; b.dataset.n = pad2(i + 1); b.dataset.title = a.dataset.title;
    b.setAttribute('aria-label', `Slide ${i + 1}: ${a.dataset.title}`);
    if (i === 0 || anchors[i - 1].dataset.ch !== a.dataset.ch) b.classList.add('ch');
    b.appendChild(document.createElement('i'));
    b.addEventListener('click', () => go(i + 1));
    railTrack.insertBefore(b, railMarker);
    return b;
  });

  const stepsNav = document.getElementById('steps');
  const stepBtns = [1, 2, 3, 4, 5, 6].map(s => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'step'; b.textContent = s; b.dataset.title = `Step ${s}: ${STEP_NAME[s]}`;
    b.setAttribute('aria-label', b.dataset.title);
    b.addEventListener('click', () => go(STEP_START[s]));
    stepsNav.appendChild(b);
    return b;
  });

  const ovGrid = document.getElementById('ovGrid'), overview = document.getElementById('overview');
  const ovItems = [];
  CHAPTERS.forEach((name, c) => {
    const sec = document.createElement('section'); sec.className = 'ov-ch';
    const h = document.createElement('h3'); h.textContent = name; sec.appendChild(h);
    const list = document.createElement('div'); list.className = 'ov-list'; sec.appendChild(list);
    anchors.forEach((a, i) => {
      if (+a.dataset.ch !== c) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ov-item';
      const num = document.createElement('b'); num.textContent = pad2(i + 1);
      const t = document.createElement('span'); t.textContent = a.dataset.title;
      b.append(num, t);
      b.addEventListener('click', () => { closeOverview(); go(i + 1, { instant: true }); });
      list.appendChild(b); ovItems[i] = b;
    });
    ovGrid.appendChild(sec);
  });

  // small map of Java against the other islands (its slide was removed; this is skipped when #miniMap is absent)
  const mini = document.getElementById('miniMap'), MAP = window.INDO_MAP;
  if (mini && MAP) {
    const x0 = (94.5 - MAP.lon0) * MAP.s, y0 = (MAP.lat0 - 6.3) * MAP.s, w = (141.5 - 94.5) * MAP.s, h = (6.3 + 11.3) * MAP.s;
    mini.setAttribute('viewBox', `${x0} ${y0} ${w} ${h}`);
    const NS = 'http://www.w3.org/2000/svg';
    const other = document.createElementNS(NS, 'path'); other.setAttribute('class', 'ml');
    other.setAttribute('d', MAP.land.filter(l => l.n !== 'java').map(l => l.d).join(''));
    const java = document.createElementNS(NS, 'path'); java.setAttribute('class', 'mj');
    java.setAttribute('d', MAP.land.filter(l => l.n === 'java').map(l => l.d).join(''));
    mini.append(other, java);
  }

  // slide 3: outline of the archipelago with a small plane crossing it
  document.querySelectorAll('svg[data-map="outline"]').forEach(el => {
    if (!MAP) return;
    const NS = 'http://www.w3.org/2000/svg', X = lon => (lon - MAP.lon0) * MAP.s, Y = lat => (MAP.lat0 - lat) * MAP.s;
    el.setAttribute('viewBox', `${X(93.5)} ${Y(8.5)} ${X(142) - X(93.5)} ${Y(-11.5) - Y(8.5)}`);
    const land = document.createElementNS(NS, 'path'); land.setAttribute('class', 'land'); land.setAttribute('d', MAP.land.map(l => l.d).join(''));
    const arc = document.createElementNS(NS, 'path'); arc.setAttribute('class', 'arc'); arc.id = 'ovArc';
    arc.setAttribute('d', `M${X(94)} ${Y(6.5)}C${X(105)} ${Y(9.5)} ${X(124)} ${Y(8)} ${X(141)} ${Y(-1.5)}`);
    const fly = document.createElementNS(NS, 'g'); fly.setAttribute('class', 'fly');
    fly.innerHTML = '<use href="#i-plane" x="-34" y="-34" width="68" height="68"/><animateMotion dur="11s" repeatCount="indefinite" rotate="auto" keyPoints="0;1;1" keyTimes="0;.72;1" calcMode="linear"><mpath href="#ovArc"/></animateMotion>';
    el.append(land, arc, fly);
  });

  /* ───── measuring ───── */
  function measure() {
    deckMode = mq.matches;
    root.classList.toggle('deck-mode', deckMode);
    root.classList.toggle('flow-mode', !deckMode);
    H = deck.clientHeight;
    root.style.setProperty('--H', H + 'px');
    const base = deck.getBoundingClientRect().top - deck.scrollTop;
    tops = anchors.map(a => Math.round(a.getBoundingClientRect().top - base));
    Trip.resize();
    placeMarker();
  }

  /* ───── per-slide effects ───── */
  const counters = new Map();
  function runCounters(el) {
    el.querySelectorAll('[data-count]').forEach(c => {
      const from = +c.dataset.from, to = +c.dataset.to, dur = +(c.dataset.dur || 1400), delay = +(c.dataset.delay || 0);
      cancelAnimationFrame(counters.get(c)?.raf); clearTimeout(counters.get(c)?.tm);
      if (!motion()) { c.textContent = to; return; }
      const cells = v => { c.innerHTML = String(v).replace(/\d/g, '<i class="dg">$&</i>'); };
      cells(from);
      const st = {};
      st.tm = setTimeout(() => {
        const t0 = performance.now();
        const step = now => {
          const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          if (t < 1) { cells(Math.round(from + (to - from) * e)); st.raf = requestAnimationFrame(step); } else c.textContent = to;
        };
        st.raf = requestAnimationFrame(step);
      }, delay + (deckMode ? 420 : 80));
      counters.set(c, st);
    });
  }
  const tlGhost = document.getElementById('tlGhost');
  let tlTimers = [];
  function runTimeline(on) {
    tlTimers.forEach(clearTimeout); tlTimers = [];
    if (!on || !motion()) { tlGhost.textContent = '2020'; return; }
    const years = ['1998', '2003', '2009', '2018', '2020'];
    tlGhost.textContent = years[0];
    years.forEach((y, i) => tlTimers.push(setTimeout(() => { tlGhost.textContent = y; }, 770 + i * 550)));
  }
  // slide 9: the rider travels the route, lighting each level as it passes
  const route = document.getElementById('route');
  let routeRaf = 0, routeTm = 0;
  function runRoute(on) {
    if (!route) return;
    cancelAnimationFrame(routeRaf); clearTimeout(routeTm);
    const line = document.getElementById('rtLine'), rider = document.getElementById('rtRider');
    const stops = [...route.querySelectorAll('.rt-stop')];
    if (!on) { stops.forEach(s => s.classList.remove('on')); line.style.strokeDashoffset = ''; rider.style.opacity = ''; return; }
    if (!motion() || !deckMode) { stops.forEach(s => s.classList.add('on')); line.style.strokeDashoffset = '0'; return; }
    stops.forEach(s => s.classList.remove('on'));
    const L = line.getTotalLength(), box = () => route.getBoundingClientRect(), svgH = .62, svgTop = .14;
    const xs = stops.map(s => +s.dataset.x);
    const dur = 4200, t0 = performance.now() + 1100;
    routeTm = setTimeout(() => { rider.style.opacity = '1'; }, 1100);
    const step = now => {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const p = line.getPointAtLength(L * e), b = box();
      rider.style.transform = `translate3d(${(p.x / 1000 * b.width).toFixed(1)}px,${(b.height * (svgTop + p.y / 300 * svgH)).toFixed(1)}px,0)`;
      line.style.strokeDashoffset = (1 - e).toFixed(4);
      xs.forEach((x, i) => { if (p.x >= x - 4) stops[i].classList.add('on'); });
      if (t < 1) routeRaf = requestAnimationFrame(step);
      else routeTm = setTimeout(() => { rider.style.opacity = '0'; }, 500);
    };
    routeRaf = requestAnimationFrame(step);
  }
  // slide 14: an exploded view. Layers open downward one by one, then straight leader lines reach each label.
  const anat = document.getElementById('anat'), s15 = document.getElementById('s14');
  const a2svg = document.getElementById('a2svg');
  const NS = 'http://www.w3.org/2000/svg';
  const EDGE = ['#E8D3B0', '#AC4126', '#2F6F69', '#E39A45'];
  let a2 = null, a2Tm = [];
  const el = (n, attrs, parent) => { const e = document.createElementNS(NS, n); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  function a2Build() {
    a2svg.innerHTML = '';
    const lines = el('g', {}, a2svg), plates = el('g', {}, a2svg);
    a2 = { lines, items: [] };
    // drawn bottom layer first so upper layers sit on top
    for (let i = 6; i >= 0; i--) {
      const lbl = anat.querySelector(`.a2-lbl[data-plate="${i}"]`);
      const g = el('g', { class: 'pl' });
      plates.appendChild(g);
      const ln = el('line', { class: 'ln' + (i > 3 ? ' ln--g' : ''), pathLength: 1 }, lines);
      const dot = el('circle', { class: 'dot', r: 3 }, lines);
      a2.items[i] = { i, lbl, g, ln, dot, ghost: i > 3 };
      lbl.addEventListener('pointerenter', () => { g.classList.add('hi'); ln.classList.add('hi'); });
      lbl.addEventListener('pointerleave', () => { g.classList.remove('hi'); ln.classList.remove('hi'); });
    }
  }
  function a2Shape(it, W) {
    const g = it.g; g.innerHTML = '';
    const a = W / 2, b = W / 4, t = Math.max(6, W * .028);
    if (it.ghost) {
      el('polygon', { class: 'ghost-face', points: `${-a},0 0,${-b} ${a},0 0,${b}` }, g);
      const q = el('text', { class: 'ghost-q', x: 0, y: 12, 'text-anchor': 'middle' }, g); q.textContent = '?';
      return;
    }
    const edge = EDGE[it.i];
    el('polygon', { points: `${-a},0 0,${b} 0,${b + t} ${-a},${t}`, fill: edge, opacity: .85 }, g);
    el('polygon', { points: `0,${b} ${a},0 ${a},${t} 0,${b + t}`, fill: edge }, g);
    el('polygon', { class: 'face' + (it.i === 0 ? ' face--0' : ''), points: `${-a},0 0,${-b} ${a},0 0,${b}` }, g);
    // printed lines on the sheet, drawn in the plane of the sheet
    const s = W / 300, iso = el('g', { transform: `matrix(${.5 * s} ${.25 * s} ${-.5 * s} ${.25 * s} 0 0)` }, g);
    if (it.i === 0) {
      const tx = el('text', { class: 'ttl', x: -108, y: -60 }, iso); tx.textContent = 'Utama (2020)';
      [[-108, -38, 190], [-108, -18, 160], [-108, 2, 120]].forEach(([x, y, w]) => el('rect', { class: 'doc', x, y, width: w, height: 9, rx: 4.5 }, iso));
      el('circle', { cx: 80, cy: 70, r: 28, fill: 'none', stroke: 'rgba(172,65,38,.6)', 'stroke-width': 3 }, iso);
    } else {
      [[-110, -70, 200], [-110, -45, 170], [-110, -20, 190], [-110, 5, 120]].forEach(([x, y, w]) => el('rect', { class: 'doc', x, y, width: w, height: 10, rx: 5 }, iso));
      el('rect', { x: -110, y: 40, width: 60, height: 60, rx: 8, fill: edge, opacity: .22 }, iso);
    }
  }
  function a2Layout(collapsed) {
    if (!a2) a2Build();
    const box = anat.getBoundingClientRect(), core = anat.querySelector('.a2-core').getBoundingClientRect();
    const ys = a2.items.map(it => { const r = it.lbl.getBoundingClientRect(); return r.top + r.height / 2 - box.top; });
    // keep the top layer clear of the title and the bottom layer inside the slide
    const head = s15.querySelector('.slide-head').getBoundingClientRect(), foot = s15.querySelector('.slide-foot').getBoundingClientRect();
    const roomTop = ys[0] - (head.bottom - box.top) - 14, roomBot = (foot.top - box.top) - ys[6] - 6;
    const cx = core.left + core.width / 2 - box.left, W = Math.max(120, Math.min(core.width * .7, roomTop * 4, roomBot * 4));
    a2.items.forEach(it => {
      if (it.W !== W) { a2Shape(it, W); it.W = W; }
      const y = collapsed ? ys[0] : ys[it.i];
      it.g.style.transform = `translate(${cx.toFixed(1)}px,${y.toFixed(1)}px)`;
      const lr = it.lbl.getBoundingClientRect(), L = it.lbl.classList.contains('a2-lbl--L');
      const x1 = L ? lr.right - box.left + 14 : lr.left - box.left - 14, x2 = L ? cx - W / 2 - 8 : cx + W / 2 + 8;
      it.ln.setAttribute('x1', x1.toFixed(1)); it.ln.setAttribute('x2', x2.toFixed(1));
      it.ln.setAttribute('y1', ys[it.i].toFixed(1)); it.ln.setAttribute('y2', ys[it.i].toFixed(1));
      it.dot.setAttribute('cx', x1.toFixed(1)); it.dot.setAttribute('cy', ys[it.i].toFixed(1));
    });
  }
  function runAnat(on) {
    if (!anat) return;
    a2Tm.forEach(clearTimeout); a2Tm = [];
    if (!deckMode) { s15.classList.add('lines-on'); return; }
    if (!a2) a2Build();
    const setLines = (show, animate) => a2.items.forEach((it, k) => {
      const d = (6 - it.i) * 0; const order = it.i;
      it.ln.style.transition = animate ? `stroke-dashoffset .7s cubic-bezier(.5,0,.2,1) ${order * .12}s` : 'none';
      it.ln.style.strokeDashoffset = show ? '0' : '1';
      it.dot.style.transition = animate ? `opacity .3s ease ${order * .12 + .5}s` : 'none';
      it.dot.style.opacity = show ? '1' : '0';
    });
    if (!on) { s15.classList.remove('lines-on'); setLines(false, false); return; }
    if (!motion()) { a2.items.forEach(it => { it.g.style.transition = 'none'; }); a2Layout(false); setLines(true, false); s15.classList.add('lines-on'); return; }
    s15.classList.remove('lines-on'); setLines(false, false);
    a2.items.forEach(it => { it.g.style.transition = 'none'; it.g.style.opacity = '0'; });
    a2Layout(true);
    void a2svg.getBoundingClientRect();
    a2Tm.push(setTimeout(() => a2.items.forEach(it => { it.g.style.transition = 'opacity .5s ease'; it.g.style.opacity = '1'; }), 500));
    a2Tm.push(setTimeout(() => {
      a2.items.forEach(it => { it.g.style.transition = `transform 1.15s cubic-bezier(.22,.8,.2,1) ${it.i * .07}s`; });
      a2Layout(false);
    }, 1100));
    a2Tm.push(setTimeout(() => { setLines(true, true); s15.classList.add('lines-on'); }, 2200));
  }
  addEventListener('resize', () => { if (a2 && s15.classList.contains('is-active') && deckMode) { a2.items.forEach(it => { it.g.style.transition = 'none'; }); a2Layout(false); } });

  // slide 12: a street of shophouses; Next opens the next shop and the magnifier glides to its window
  const S13 = (() => {
    const sec = document.getElementById('s12'); if (!sec) return null;
    const street = document.getElementById('s13street'), mag = document.getElementById('s13mag');
    const shops = [...street.querySelectorAll('.rk')], figs = [...mag.querySelectorAll('.mag-fig')];
    const pips = [...document.querySelectorAll('#s13pips li')], part = document.getElementById('s13part');
    let k = 0, x = 0, y = 0, rot = 0, raf = 0, timer = 0;
    const target = () => {
      const b = street.getBoundingClientRect(), r = shops[k].querySelector('.rk-win').getBoundingClientRect();
      return [r.left + r.width / 2 - b.left, Math.min(r.top + r.height * .5, b.bottom - mag.offsetHeight * .55) - b.top];
    };
    const draw = () => { mag.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${rot.toFixed(2)}deg)`; };
    const snap = () => { [x, y] = target(); rot = 0; draw(); };
    // glide to where the window will be once the shops finish resizing, with a small lift and a swing
    function glide(dest, ms) {
      cancelAnimationFrame(raf);
      if (!motion()) { [x, y] = dest; rot = 0; draw(); return; }
      const sx = x, sy = y, t0 = performance.now(), hop = mag.offsetHeight * .14; let lx = x;
      const tick = now => {
        const p = Math.min(1, (now - t0) / ms), e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        x = sx + (dest[0] - sx) * e; y = sy + (dest[1] - sy) * e - Math.sin(Math.PI * p) * hop;
        const v = x - lx; lx = x;
        rot += (Math.max(-15, Math.min(15, v * .55)) - rot) * .22;
        draw();
        if (p < 1) raf = requestAnimationFrame(tick); else { raf = 0; rot = 0; draw(); }
      };
      raf = requestAnimationFrame(tick);
    }
    const follow = (n, ms) => {
      const els = [...shops, ...figs], snapAt = els.map(e => [e.classList.contains('on'), e.classList.contains('seen')]);
      instant(() => mark(n)); const dest = target();
      instant(() => els.forEach((e, i) => { e.classList.toggle('on', snapAt[i][0]); e.classList.toggle('seen', snapAt[i][1]); }));
      mark(n); glide(dest, ms);
    };
    function mark(n) {
      k = n;
      shops.forEach((s, i) => { s.classList.toggle('on', i === k); s.classList.toggle('seen', i < k); });
      pips.forEach((p, i) => { p.classList.toggle('on', i === k); p.classList.toggle('done', i < k); });
      figs.forEach(f => f.classList.toggle('on', +f.dataset.k === k));
      part.textContent = shops[k].querySelector('.rk-grp').textContent;
    }
    const instant = fn => { sec.classList.add('no-tr'); fn(); void street.offsetWidth; sec.classList.remove('no-tr'); };
    return {
      enter(fromAfter) {
        clearTimeout(timer);
        const start = fromAfter ? shops.length - 1 : 0;
        if (deckMode && motion() && !fromAfter) {
          instant(() => { shops.forEach(s => s.classList.remove('on', 'seen')); figs.forEach(f => f.classList.remove('on')); });
          k = start;
          const b = street.getBoundingClientRect(); x = b.width + mag.offsetWidth; y = b.height * .25; rot = -12; draw();
          timer = setTimeout(() => { if (sec.classList.contains('is-active')) follow(k, 1250); }, 1000);
        } else instant(() => { mark(start); snap(); });
      },
      step(d) { const n = k + d; if (n < 0 || n >= shops.length) return false; clearTimeout(timer); follow(n, 1000); return true; },
      relayout() { if (sec.classList.contains('is-active') && !raf) snap(); }
    };
  })();
  addEventListener('resize', () => S13 && S13.relayout());

  // slides 15 and 16: Next lights up one item at a time before moving on; clicking an item lights it.
  // 15: six findings in coloured boxes, then the summary. 16: four contributions in the ribbon infographic.
  function litStepper(id, sel, liveCls, wait, onMark) {
    const sec = document.getElementById(id); if (!sec) return null;
    const items = [...sec.querySelectorAll(sel)];
    let k = -1, timer = 0;
    function mark(n) {
      k = n;
      items.forEach((b, i) => { b.classList.toggle('on', i === n); b.classList.toggle('seen', n >= 0 && i < n); });
      sec.classList.toggle(liveCls, n >= 0);
      if (onMark) onMark(n);
    }
    items.forEach((b, i) => b.addEventListener('click', () => {
      if (!deckMode || !sec.classList.contains('is-active')) return;
      clearTimeout(timer); mark(i);
    }));
    return {
      enter(fromAfter) {
        clearTimeout(timer);
        if (!deckMode) return mark(-1);
        if (fromAfter) return mark(items.length - 1);
        mark(-1);
        // let the items build in first, then light up the first one
        if (!motion()) return mark(0);
        timer = setTimeout(() => { if (sec.classList.contains('is-active') && k < 0) mark(0); }, wait);
      },
      step(d) { const n = k + d; if (n < 0 || n >= items.length) return false; clearTimeout(timer); mark(n); return true; }
    };
  }
  // 15: the stamp shows the lit finding (or, on the summary, all six); its postmark is struck again each time
  const fxPanes = [...document.querySelectorAll('#s15 [data-pane]')];
  const fxVal = document.querySelector('#s15 .fx-val'), fxPm = document.querySelector('#s15 .fx-pm');
  const Findings = litStepper('s15', '[data-fd]', 'fd-live', 1500, n => {
    fxPanes.forEach((p, i) => p.classList.toggle('on', i === n));
    if (fxVal) fxVal.textContent = n >= 6 ? 'Summary' : `${Math.max(n, 0) + 1} / 6`;
    if (fxPm && n >= 0 && motion()) { fxPm.classList.add('restamp'); fxPm.style.animation = 'none'; void fxPm.getBoundingClientRect(); fxPm.style.animation = ''; }
  });
  const Contribs = litStepper('s16', '[data-ct]', 'ct-live', 2500);
  let enteredFrom = 0, backStep = false;   // backStep: the move in progress is Previous, one slide back

  function onEnter(n, el) {
    runCounters(el);
    if (n === 12 && S13) S13.enter(enteredFrom > 12);
    const back = backStep && enteredFrom === n + 1;
    if (n === 15 && Findings) Findings.enter(back);   // Previous from the next slide resumes on the summary; any jump starts at box 1
    if (n === 16 && Contribs) Contribs.enter(back);   // Previous from the next slide resumes on the fourth contribution
    if (n === 11) runTimeline(true);
    if (n === 9) runRoute(true);
    if (n === 14) runAnat(true);
  }

  /* ───── current slide ───── */
  const active = new Set();
  function activate(i) {
    const a = anchors[i];
    if (isTrip(i + 1) || active.has(i)) return;
    active.add(i); a.classList.add('is-active'); onEnter(i + 1, a);
  }
  function deactivate(i) { active.delete(i); anchors[i].classList.remove('is-active'); if (i === 10) runTimeline(false); if (i === 8) runRoute(false); if (i === 13) runAnat(false); }

  function placeMarker() {
    if (!cur || !deckMode) return;
    const b = stops[cur - 1];
    railMarker.style.transform = `translate3d(0,${(b.offsetTop + b.offsetHeight / 2).toFixed(1)}px,0) rotate(${cur * 72}deg)`;
  }
  function setCurrent(n) {
    if (n === cur) return;
    const prev = cur; cur = n; enteredFrom = prev;
    const a = anchors[n - 1];
    body.dataset.tone = a.classList.contains('dark') ? 'dark' : 'paper';
    const step = a.dataset.step;
    if (step) body.dataset.step = step; else delete body.dataset.step;
    stepBtns.forEach((b, i) => { b.classList.toggle('cur', i + 1 === +step); b.classList.toggle('past', !!step && i + 1 < +step); });
    stops.forEach((b, i) => { b.classList.toggle('cur', i === n - 1); b.classList.toggle('past', i < n - 1); });
    ovItems.forEach((b, i) => b.classList.toggle('cur', i === n - 1));
    document.getElementById('cntCur').textContent = pad2(n);
    placeMarker();
    if (isTrip(n)) Trip.enter(n - 4, prev);
    else { if (isTrip(prev)) Trip.leave(); if (!holdEnter) activate(n - 1); }
    try { history.replaceState(null, '', '#s' + n); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { /* the hash is a convenience only */ }
  }

  /* ───── scroll tracking, card-stack parallax ───── */
  const bodies = anchors.map(a => (a.classList.contains('slide') ? a.firstElementChild : null));
  let lastPar = null, lastIn = null, ticking = false;
  function parallax(st) {
    let el = null, inc = null, p = 0;
    if (deckMode && motion() && H) {
      const i = Math.floor(st / H + 1e-4); p = st / H - i;
      if (p > .002 && i < N) {
        el = i === 5 ? tripStage : (i < 3 || i > 5) ? bodies[i] : null;
        if (el && i + 1 < N) inc = isTrip(i + 2) ? tripEl : anchors[i + 1];   // the slide sliding over this one casts a shadow
      }
    }
    if (lastIn && lastIn !== inc) lastIn.classList.remove('is-incoming');
    if (inc) inc.classList.add('is-incoming');
    lastIn = inc;
    if (lastPar && lastPar !== el) { lastPar.style.transform = ''; lastPar.style.opacity = ''; }
    if (el) { el.style.transform = `translate3d(0,${(p * H * .34).toFixed(1)}px,0)`; el.style.opacity = (1 - p * .65).toFixed(3); }
    lastPar = el;
  }
  function update() {
    ticking = false;
    const st = deck.scrollTop;
    if (!animating) {
      let idx = 0;
      if (deckMode) { let best = 1e9; tops.forEach((t, i) => { const d = Math.abs(t - st); if (d < best) { best = d; idx = i; } }); }
      else tops.forEach((t, i) => { if (t <= st + H * .42) idx = i; });
      setCurrent(idx + 1);
    }
    // slides coming into view start their entrance; slides fully out of view reset
    anchors.forEach((a, i) => {
      if (isTrip(i + 1)) return;
      const t = tops[i], h = a.offsetHeight;
      const visible = t < st + H && t + h > st;
      if (!deckMode && t < st + H * .86 && t + h > st + H * .1) activate(i);
      if (!visible && active.has(i) && i !== cur - 1) deactivate(i);
    });
    parallax(st);
    const max = deck.scrollHeight - H;
    document.getElementById('flowFill').style.transform = `scaleX(${max > 0 ? (st / max).toFixed(4) : 0})`;
  }
  deck.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });

  /* ───── navigation ───── */
  const curtain = document.getElementById('curtain');
  let scrollRaf = 0;
  function scrollAnim(n) {
    cancelAnimationFrame(scrollRaf);
    animating = true;
    const from = deck.scrollTop, to = tops[n - 1], dur = motion() ? 1000 : 0, t0 = performance.now();
    deck.style.scrollSnapType = 'none';
    setCurrent(n);
    const done = () => { deck.scrollTop = to; deck.style.scrollSnapType = ''; animating = false; update(); };
    if (!dur) return done();
    const step = now => {
      const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
      deck.scrollTop = from + (to - from) * e;
      t < 1 ? (scrollRaf = requestAnimationFrame(step)) : done();
    };
    scrollRaf = requestAnimationFrame(step);
  }
  function jump(n) {
    cancelAnimationFrame(scrollRaf);
    deck.style.scrollSnapType = 'none';
    deck.scrollTop = tops[n - 1];
    setCurrent(n);
    requestAnimationFrame(() => { deck.style.scrollSnapType = ''; animating = false; update(); });
  }
  /* ───── chapter change: the slide shrinks into the agenda, the next part is marked, then we zoom into it ───── */
  const chapters = document.getElementById('chapters');
  const chItems = [...chapters.querySelectorAll('.ch')];
  const CHAPTER_GATE = { 6: 2, 9: 3 };       // leaving slide 6 opens part 2; leaving slide 9 opens part 3
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const frameOf = part => chItems[part - 1].querySelector('.ch-frame').getBoundingClientRect();
  function deckTo(r, dur) {
    const s = r.width / deck.clientWidth;
    deck.style.transition = dur ? `transform ${dur}ms cubic-bezier(.65,0,.25,1), border-radius ${dur}ms cubic-bezier(.65,0,.25,1)` : 'none';
    deck.style.transform = `translate3d(${r.left.toFixed(1)}px,${r.top.toFixed(1)}px,0) scale(${s.toFixed(4)})`;
    deck.style.borderRadius = (12 / s).toFixed(1) + 'px';
  }
  async function chapterJump(n, part) {
    chapterBusy = animating = true;
    cancelAnimationFrame(scrollRaf);
    chapters.style.setProperty('--ar', (deck.clientWidth / deck.clientHeight).toFixed(4));
    chItems.forEach((c, i) => { c.className = 'ch' + (i < part - 2 ? ' done' : i === part - 2 ? ' cur' : ''); });
    root.classList.add('chaptering');
    chapters.classList.add('show');
    deck.style.transformOrigin = '0 0';
    deck.style.transition = 'none';
    deck.style.transform = 'translate3d(0,0,0) scale(1)';
    void deck.offsetWidth;
    deckTo(frameOf(part - 1), 1050);                 // zoom out into this part's frame
    await pause(1150);
    deck.style.transition = 'opacity .3s ease';
    deck.style.opacity = '0';
    chItems[part - 2].classList.replace('cur', 'done');
    await pause(420);
    holdEnter = true;                                  // move to the next slide while it is hidden
    deck.style.scrollSnapType = 'none';
    deck.scrollTop = tops[n - 1];
    setCurrent(n);
    deckTo(frameOf(part), 0);
    chItems[part - 1].classList.add('next');
    await pause(950);
    deck.style.transition = 'opacity .35s ease';
    deck.style.opacity = '1';
    await pause(380);
    holdEnter = false;
    activate(n - 1);
    deck.style.transition = 'transform 1.1s cubic-bezier(.6,0,.2,1), border-radius 1.1s cubic-bezier(.6,0,.2,1)';
    deck.style.transform = 'translate3d(0,0,0) scale(1)';
    deck.style.borderRadius = '0px';
    setTimeout(() => chapters.classList.remove('show'), 750);
    await pause(1150);
    ['transition', 'transform', 'borderRadius', 'opacity', 'transformOrigin', 'scrollSnapType'].forEach(k => { deck.style[k] = ''; });
    root.classList.remove('chaptering');
    chapterBusy = animating = false;
    update();
  }

  function go(n, opts = {}) {
    if (chapterBusy) return;
    backStep = !!opts.back;
    n = clamp(n, 1, N);
    if (!opts.keepPlay) Trip.stopPlay();
    if (n === cur && Math.abs(deck.scrollTop - tops[n - 1]) < 2) return;
    if (!deckMode) { if (opts.instant) jump(n); else deck.scrollTo({ top: tops[n - 1], behavior: motion() ? 'smooth' : 'auto' }); return; }
    if (!opts.instant && motion() && n === cur + 1 && CHAPTER_GATE[cur]) return chapterJump(n, CHAPTER_GATE[cur]);
    if (opts.instant || !motion()) { animating = true; return jump(n); }
    if (Math.abs(n - cur) > 2) {            // far jump: a batik curtain instead of a long scroll
      animating = true;
      curtain.classList.remove('out'); curtain.classList.add('in');
      setTimeout(() => {
        jump(n);
        curtain.classList.add('out'); curtain.classList.remove('in');
        setTimeout(() => curtain.classList.remove('out'), 600);
      }, 440);
      return;
    }
    scrollAnim(n);
  }
  // slides that step through their own items before Next / Previous leave them
  const STEPPERS = { 12: S13, 15: Findings, 16: Contribs };
  const inner = d => { const s = STEPPERS[cur]; return deckMode && !animating && !!s && s.step(d); };
  const next = () => { if (inner(1)) return; go(cur + 1); };
  const prev = () => { if (inner(-1)) return; go(cur - 1, { back: true }); };
  window.Deck = { go, next, prev, current: () => cur };

  document.getElementById('btnNext').addEventListener('click', next);
  document.getElementById('btnPrev').addEventListener('click', prev);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#s"]');
    if (!a) return;
    const n = +a.getAttribute('href').slice(2);
    if (n) { e.preventDefault(); go(n); }
  });

  let wheelLock = false;
  deck.addEventListener('wheel', e => {
    if (!deckMode || ovOpen) return;
    e.preventDefault();
    if (wheelLock || animating || Math.abs(e.deltaY) < 14) return;
    wheelLock = true; setTimeout(() => { wheelLock = false; }, 1150);
    e.deltaY > 0 ? next() : prev();
  }, { passive: false });

  function fullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { /* the host may refuse full screen */ }
  }
  document.getElementById('btnFull').addEventListener('click', fullscreen);

  /* overview */
  let lastFocus = null;
  function openOverview() { ovOpen = true; lastFocus = document.activeElement; overview.hidden = false; (ovItems[cur - 1] || ovItems[0]).focus(); }
  function closeOverview() { ovOpen = false; overview.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  document.getElementById('btnOverview').addEventListener('click', openOverview);
  document.getElementById('ovClose').addEventListener('click', closeOverview);

  const motionBtn = document.getElementById('motionToggle'), motionNote = document.getElementById('motionNote');
  const paintMotion = () => { motionBtn.textContent = 'Animations: ' + (motion() ? 'on' : 'off'); motionBtn.setAttribute('aria-pressed', motion()); motionNote.hidden = motion(); };
  const toggleMotion = () => {
    const on = !motion();
    root.classList.toggle('motion-on', on); root.classList.toggle('anim', on);
    try { localStorage.setItem('egov-motion', on ? 'on' : 'off'); } catch (e) { /* preference stays for this visit only */ }
    paintMotion();
    if (isTrip(cur)) Trip.enter(cur - 4, 0);
  };
  motionBtn.addEventListener('click', toggleMotion);
  motionNote.addEventListener('click', toggleMotion);
  paintMotion();

  // a mouse click should not leave focus on a button, or Space would press it again instead of moving on
  document.addEventListener('click', e => { const b = e.detail > 0 && e.target.closest && e.target.closest('button'); if (b && !ovOpen) b.blur(); });

  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key;
    if (ovOpen) { if (key === 'Escape' || key === 'o' || key === 'O' || key === 'g' || key === 'G') { e.preventDefault(); closeOverview(); } return; }
    const onControl = e.target.closest && e.target.closest('button,a,input,select,textarea');
    switch (key) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': e.preventDefault(); prev(); break;
      case ' ': if (onControl) return; e.preventDefault(); e.shiftKey ? prev() : next(); break;
      case 'Enter': if (onControl) return; e.preventDefault(); next(); break;
      case 'Home': e.preventDefault(); go(1); break;
      case 'End': e.preventDefault(); go(N); break;
      case 't': case 'T': e.preventDefault(); Trip.togglePlay(); break;
      case 'f': case 'F': e.preventDefault(); fullscreen(); break;
      case 'o': case 'O': case 'g': case 'G': case 'Escape': e.preventDefault(); openOverview(); break;
      default: if (STEP_START[key]) { e.preventDefault(); go(STEP_START[key]); }
    }
  });

  /* ───── start ───── */
  function start() {
    measure();
    const m = /^#s(\d+)$/.exec(location.hash), n = m ? clamp(+m[1], 1, N) : 1;
    if (n > 1) { deck.style.scrollSnapType = 'none'; deck.scrollTop = tops[n - 1]; requestAnimationFrame(() => { deck.style.scrollSnapType = ''; }); }
    setCurrent(n);
    update();
  }
  let rz = 0;
  const onResize = () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => {
      const keep = cur;
      measure();
      if (deckMode && keep) { deck.style.scrollSnapType = 'none'; deck.scrollTop = tops[keep - 1]; requestAnimationFrame(() => { deck.style.scrollSnapType = ''; }); }
      update();
    });
  };
  addEventListener('resize', onResize);
  mq.addEventListener('change', onResize);
  addEventListener('hashchange', () => { const m = /^#s(\d+)$/.exec(location.hash); if (m && +m[1] !== cur) go(+m[1], { instant: true }); });
  addEventListener('load', () => {
    onResize();
    // fetch every illustration up front so a jump never lands on an empty stamp
    document.querySelectorAll('img[loading="lazy"]').forEach(img => { img.loading = 'eager'; });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize);
  start();
})();
