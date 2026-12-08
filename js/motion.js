/* Home page motion (V5): gold dust, pointer glow on the hero, count-up numbers, a scrolling service ticker,
   reveal-on-scroll and a thin scroll bar. Everything is switched off for people who asked their device for less motion. */
(() => {
  const HW = window.HW;
  const override = (() => { try { return localStorage.getItem('hw_motion') === 'on'; } catch { return false; } })();
  if (override) document.documentElement.classList.add('motion-on');
  const deviceReduces = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const reduce = deviceReduces && !override;
  const fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---- ticker: trust points and categories, one band that slowly slides ---- */
  const ICONS = [
    '<svg viewBox="0 0 24 24"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>',
    '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    '<svg viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/></svg>'
  ];
  function ticker() {
    const track = HW.$('#tickerTrack'); if (!track) return;
    const items = [1, 2, 3, 4].map((n) => `<span class="ticker__it ticker__it--trust">${ICONS[n - 1]}${HW.t('strip' + n)}</span>`);
    HW.CATS.forEach((c) => items.push(`<span class="ticker__it">${HW.L(c.name)}</span>`));
    const row = items.join('<i class="ticker__dot" aria-hidden="true"></i>') + '<i class="ticker__dot" aria-hidden="true"></i>';
    track.innerHTML = `<div class="ticker__row">${row}</div><div class="ticker__row" aria-hidden="true">${row}</div>`;
    const w = track.firstElementChild.scrollWidth;
    track.style.setProperty('--tk-dur', Math.max(30, Math.round(w / 55)) + 's'); // about 55px per second, same speed on any screen
  }

  /* ---- dust: a few gold specks drifting up behind the hero ---- */
  function dust() {
    const box = HW.$('#heroDust'); if (!box || box.children.length) return;
    const r = (a, b) => (a + Math.random() * (b - a)).toFixed(2);
    let h = '';
    for (let i = 0; i < 28; i++) h += `<i style="left:${r(2, 98)}%;--s:${r(3, 7)}px;--d:${r(6, 12)}s;--l:${r(-12, 0)}s;--o:${r(.55, .95)};--x:${r(-60, 60)}px;--t:${r(1.6, 3.2)}s"></i>`;
    box.innerHTML = h;
  }

  /* ---- cinematic background: slow-zoom car photos that cross-fade behind the logo (only while the built-in logo hero is used) ---- */
  function slides() {
    const bg = HW.$('.hero__bg'); if (!bg || document.documentElement.classList.contains('hero-custom') || HW.$('.hero__slides')) return;
    const ids = ['polish', 'ppf', 'thermal', 'wheels'], list = ids.map((id) => HW.CATS.find((c) => c.id === id)).filter((c) => c && c.img);
    if (!list.length) return;
    const box = document.createElement('div'); box.className = 'hero__slides'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = list.map((c, i) => `<img src="${c.img}" alt="" style="--i:${i};--n:${list.length}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`).join('');
    box.style.setProperty('--cycle', list.length * 6 + 's');
    bg.parentElement.insertBefore(box, bg.nextSibling);
  }

  /* ---- pointer glow + tilt on the hero ---- */
  function pointer() {
    const hero = HW.$('.hero'); if (!hero || !fine) return;
    let raf = 0, px = .5, py = .5;
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect(); px = (e.clientX - r.left) / r.width; py = (e.clientY - r.top) / r.height;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; hero.style.setProperty('--mx', (px * 100).toFixed(1) + '%'); hero.style.setProperty('--my', (py * 100).toFixed(1) + '%'); hero.style.setProperty('--tx', ((px - .5) * 2).toFixed(3)); hero.style.setProperty('--ty', ((py - .5) * 2).toFixed(3)); hero.classList.add('is-aiming'); });
    });
    hero.addEventListener('pointerleave', () => { hero.style.setProperty('--tx', 0); hero.style.setProperty('--ty', 0); });
  }

  /* ---- tilt + glare on category and product cards (mouse only) ---- */
  function tilt() {
    if (!fine || window.__hwTilt) return; window.__hwTilt = true;
    let cur = null;
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest && e.target.closest('.cat, #featuredGrid .card');
      if (cur && cur !== el) { cur.classList.remove('tilt'); cur.style.removeProperty('--rx'); cur.style.removeProperty('--ry'); }
      cur = el; if (!el) return;
      const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      el.classList.add('tilt'); el.style.setProperty('--rx', ((.5 - py) * 10).toFixed(2) + 'deg'); el.style.setProperty('--ry', ((px - .5) * 12).toFixed(2) + 'deg');
      el.style.setProperty('--gx', (px * 100).toFixed(0) + '%'); el.style.setProperty('--gy', (py * 100).toFixed(0) + '%');
    });
    document.addEventListener('pointerleave', () => { if (cur) cur.classList.remove('tilt'); }, true);
  }

  /* ---- count-up numbers ---- */
  function countUp(el) {
    const to = Number(el.textContent) || 0; if (reduce || !to) return;
    const t0 = performance.now(), dur = 1300; el.textContent = '0';
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /* ---- reveal on scroll ---- */
  function reveal() {
    if (reduce || !('IntersectionObserver' in window)) return;
    const sel = '.section__head, .cat, #featuredGrid .card, .steps li, .about, .quote-hero, .cta__inner';
    const els = HW.$$(sel).filter((el) => el.getBoundingClientRect().top > window.innerHeight * .9);
    if (!els.length) return;
    document.documentElement.classList.add('js-motion');
    const seen = new Map();
    els.forEach((el) => { const p = el.parentElement, n = seen.get(p) || 0; seen.set(p, n + 1); el.style.setProperty('--rv', Math.min(n, 7) * 70 + 'ms'); el.classList.add('reveal'); });
    const io = new IntersectionObserver((list) => list.forEach((en) => {
      if (!en.isIntersecting) return; const el = en.target; io.unobserve(el); el.classList.add('in');
      setTimeout(() => el.classList.remove('reveal', 'in'), 1100 + parseInt(el.style.getPropertyValue('--rv'), 10 || 0)); // hand hover effects back to the normal styles
    }), { threshold: .12, rootMargin: '0px 0px -4% 0px' });
    els.forEach((el) => io.observe(el));
  }

  /* ---- scroll bar ---- */
  function bar() {
    if (reduce || HW.$('.scrollbar')) return;
    const b = document.createElement('div'); b.className = 'scrollbar'; b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b);
    let raf = 0;
    const upd = () => { raf = 0; const h = document.documentElement.scrollHeight - window.innerHeight; b.style.transform = `scaleX(${h > 0 ? Math.min(1, window.scrollY / h) : 0})`; };
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(upd); }, { passive: true }); upd();
  }

  /* HW.boot keeps only one render function (home.js), so this runs after it by wrapping HW.refresh. */
  /* The device asks for reduced motion: say so, and let the owner play the effects anyway. */
  function chip() {
    const hero = HW.$('.hero'); if (!hero || HW.$('.motion-chip')) return;
    const d = document.createElement('div'); d.className = 'motion-chip';
    d.innerHTML = `<span>${HW.t('motion_note')}</span><button type="button">${HW.t('motion_on')}</button>`;
    d.querySelector('button').onclick = () => { try { localStorage.setItem('hw_motion', 'on'); } catch { /* ignore */ } location.reload(); };
    hero.appendChild(d);
  }
  const draw = () => {
    ticker();
    if (reduce) { chip(); return; }
    slides(); dust(); pointer(); tilt();
    const hero = HW.$('.hero__stats');
    if (hero && !hero.dataset.counted) {
      hero.dataset.counted = '1';
      const nums = [...hero.querySelectorAll('strong')];
      if ('IntersectionObserver' in window) { const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); nums.forEach(countUp); } }); io.observe(hero); } else nums.forEach(countUp);
    }
    if (!document.documentElement.classList.contains('js-motion')) { reveal(); bar(); }
  };
  const base = HW.refresh;
  HW.refresh = () => { base(); draw(); };
})();
