/* Site content layer (V4): the catalog (categories + products), the home-page hero media, and the pictures/videos behind them.

   Three layers, lowest first:
     1. js/data.js            – the original catalog written in code
     2. content/site.js       – what the owner PUBLISHED (a file in the repo, so every visitor sees it)
     3. localStorage hw4_content + IndexedDB – the owner's own draft in this browser (pictures live in IndexedDB)
   The owner edits layer 3 in admin.html, previews it, then downloads a "publish package" (admin → Publish) and uploads it to GitHub.
   With a real back end (see backend/) layers 2 and 3 are replaced by database rows and a storage bucket; the rest of the site does not change.

   A content patch looks like  { hero, cats: { id: {...fields} }, products: { id: {...fields} } }.
   For items that exist in data.js the fields are overrides; for items the owner added they are the whole item.
   `_del: 1` on an item means "removed" – it stays as a tombstone so old orders can still show its name. */
(() => {
  'use strict';
  const HW = window.HW;
  const KEY = 'hw4_content';
  const BASE_CATS = HW.CATS.slice();
  const BASE_PRODUCTS = HW.PRODUCTS.slice();
  const FEATURED_DEFAULT = ['polish-hero', 'ppf-full', 'thermal-a', 'wheels-protect', 'dc-m550', 'repaint-glasurit', 'wash-nano', 'service-jp'];
  const LANGS = ['ar', 'en'];
  /* Names and descriptions are plain text: angle brackets are removed so nothing typed in the back office can become markup on the site. */
  const plain = (v) => (typeof v === 'string' ? v.replace(/[<>]/g, '') : v);
  const plainLines = (v) => (Array.isArray(v) ? v.map(plain) : v);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- the owner's draft (this browser) ---------- */
  const readLocal = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  let local = readLocal();
  /* V3 stored price / visibility / duration overrides under hw3_catalog – carry them over once. */
  if (!localStorage.getItem(KEY)) {
    try {
      const old = JSON.parse(localStorage.getItem('hw3_catalog'));
      if (old && typeof old === 'object' && Object.keys(old).length) {
        local = { products: {} };
        Object.entries(old).forEach(([id, o]) => { const p = {}; ['base', 'was', 'hidden', 'dur'].forEach((k) => { if (k in o) p[k] = o[k]; }); if (Object.keys(p).length) local.products[id] = p; });
        localStorage.setItem(KEY, JSON.stringify(local));
      }
    } catch { /* nothing to carry over */ }
  }
  const published = () => window.HW_PUBLISHED || {};
  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify(local)); } catch { throw Object.assign(new Error('storage full'), { code: 'storage_full' }); }
    build();
    window.dispatchEvent(new Event('hw:content'));
  };

  /* ---------- media: pictures and videos the owner uploads (IndexedDB, with a memory fallback) ---------- */
  const mem = new Map();   // fallback when IndexedDB is not available
  const urls = new Map();  // media id -> blob: URL, ready for <img src>
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      if (!window.indexedDB) { rej(new Error('no indexedDB')); return; }
      const r = indexedDB.open('hw4_media', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const run = (mode, fn) => open().then((db) => new Promise((res, rej) => {
      const t = db.transaction('files', mode), rq = fn(t.objectStore('files'));
      t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    }));
    return { all: () => run('readonly', (s) => s.getAll()), get: (id) => run('readonly', (s) => s.get(id)), put: (rec) => run('readwrite', (s) => s.put(rec)), del: (id) => run('readwrite', (s) => s.delete(id)) };
  })();
  const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const SAFE = /^(https?:|data:image\/|\/|\.\/|[\w-]+\/|[\w.-]+$)/i;

  const media = HW.media = {
    /* Turn a stored reference into something usable as a src: 'idb:<id>' → blob URL, normal paths pass through. */
    url(ref) {
      if (!ref || typeof ref !== 'string') return '';
      if (ref.startsWith('idb:')) return urls.get(ref.slice(4)) || '';
      return SAFE.test(ref) && !/^javascript:/i.test(ref) ? ref : '';
    },
    isLocal: (ref) => typeof ref === 'string' && ref.startsWith('idb:'),
    async put(blob, name = '') {
      const id = newId('m'), rec = { id, blob, name, type: blob.type, size: blob.size };
      try { await idb.put(rec); } catch { mem.set(id, rec); media.temporary = true; }
      urls.set(id, URL.createObjectURL(blob));
      return `idb:${id}`;
    },
    async blob(ref) {
      if (!media.isLocal(ref)) return null;
      const id = ref.slice(4);
      if (mem.has(id)) return mem.get(id).blob;
      try { const r = await idb.get(id); return r ? r.blob : null; } catch { return null; }
    },
    async drop(id) {
      mem.delete(id);
      try { await idb.del(id); } catch { /* ignore */ }
      if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
    },
    ids: () => [...urls.keys()],
    temporary: false, // true when the browser would not give us permanent storage (private mode): pictures are lost on reload
    /* Shrink a photo before it is stored: longest side `max` px. GIF and SVG are kept as they are. */
    async image(file, { max = 1600, q = 0.82 } = {}) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
      let bmp = null;
      try { bmp = await createImageBitmap(file); } catch {
        bmp = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = URL.createObjectURL(file); });
      }
      if (!bmp) return file;
      const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, k = Math.min(1, max / Math.max(w, h));
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
      const ctx = cv.getContext('2d'); ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
      const type = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
      const out = await new Promise((res) => cv.toBlob(res, type, q));
      if (!out) return file;
      return k === 1 && out.size > file.size ? file : out;
    }
  };
  /* Everything pictures-and-video the owner stored must be readable before a page draws. */
  media.ready = idb.all().then((rs) => { rs.forEach((r) => urls.set(r.id, URL.createObjectURL(r.blob))); }).catch(() => {});

  /* ---------- merging the layers ---------- */
  const mergedKind = (kind) => {
    const out = {};
    [published(), local].forEach((L) => {
      const m = (L && L[kind]) || {};
      Object.keys(m).forEach((id) => {
        const prev = out[id] || {}, cur = m[id] || {};
        out[id] = { ...prev, ...cur };
        ['name', 'desc', 'includes', 'notes'].forEach((f) => { if (prev[f] || cur[f]) out[id][f] = { ...(prev[f] || {}), ...(cur[f] || {}) }; });
      });
    });
    return out;
  };

  function build() {
    const cp = mergedKind('cats'), pp = mergedKind('products');
    /* categories */
    const cids = [...BASE_CATS.map((c) => c.id), ...Object.keys(cp).filter((id) => !BASE_CATS.some((b) => b.id === id))];
    const allCats = cids.map((id) => {
      const b = BASE_CATS.find((x) => x.id === id), o = cp[id] || {};
      const c = { img: '', type: 'service', ...(b || {}), ...o, id };
      c.name = { ar: '', en: '', ...((b && b.name) || {}), ...(o.name || {}) }; c.name.ar = plain(c.name.ar); c.name.en = plain(c.name.en);
      c.deleted = !!o._del; c.custom = !b;
      if (c.type !== 'part') c.type = 'service';
      return c;
    });
    const catById = Object.fromEntries(allCats.map((c) => [c.id, c]));
    /* products */
    const pids = [...BASE_PRODUCTS.map((p) => p.id), ...Object.keys(pp).filter((id) => !BASE_PRODUCTS.some((b) => b.id === id))];
    const allProducts = pids.map((id) => {
      const b = BASE_PRODUCTS.find((x) => x.id === id), o = pp[id] || {};
      const p = { includes: { ar: [], en: [] }, notes: { ar: [], en: [] }, specs: [], badges: [], incomplete: false, groups: [], img: '', was: null, ...(b || {}), ...o, id };
      ['name', 'desc', 'includes', 'notes'].forEach((f) => { p[f] = { ...(f === 'includes' || f === 'notes' ? { ar: [], en: [] } : { ar: '', en: '' }), ...((b && b[f]) || {}), ...(o[f] || {}) }; });
      LANGS.forEach((l) => { p.name[l] = plain(p.name[l]); p.desc[l] = plain(p.desc[l]); p.includes[l] = plainLines(p.includes[l]); p.notes[l] = plainLines(p.notes[l]); });
      p.groups = (p.groups || []).map((g) => ({ ...g, label: { ar: plain(g.label.ar), en: plain(g.label.en) }, options: (g.options || []).map((x) => ({ ...x, label: { ar: plain(x.label.ar), en: plain(x.label.en) } })) }));
      p.base = Number(p.base) || 0; p.was = Number(p.was) || 0;
      const cat = catById[p.cat];
      p.type = cat ? cat.type : (b && b.type) || 'service';
      p._base = b ? b.base : p.base; p._was = b ? b.was : 0;
      p.hidden = !!o.hidden; p.deleted = !!o._del; p.custom = !b;
      p.featured = 'featured' in o ? !!o.featured : (!b ? false : FEATURED_DEFAULT.includes(id));
      p.dur = typeof p.dur === 'number' && p.dur > 0 ? p.dur : undefined;
      return p;
    });
    const shownCat = (c) => !c.deleted;
    const swap = (target, list) => { target.splice(0, target.length, ...list); return target; };
    HW.ALL_CATS = swap(HW.ALL_CATS || [], allCats);
    HW.CATS = swap(HW.CATS, allCats.filter(shownCat));
    HW.ALL_PRODUCTS = swap(HW.ALL_PRODUCTS || [], allProducts);
    HW.PRODUCTS = swap(HW.PRODUCTS, allProducts.filter((p) => !p.hidden && !p.deleted && catById[p.cat] && shownCat(catById[p.cat])));
  }

  /* ---------- hero ---------- */
  const HERO_DEFAULT = { mode: 'logo', interval: 5, slides: [], video: { src: '' } };
  HW.getHero = () => {
    const h = local.hero || published().hero || {};
    return { ...HERO_DEFAULT, ...h, slides: Array.isArray(h.slides) ? h.slides : [], video: { ...HERO_DEFAULT.video, ...(h.video || {}) } };
  };
  /* A video link → how to show it. YouTube and Vimeo become an embed, anything else is a video file. */
  HW.parseVideo = (ref) => {
    const s = String(ref || '').trim();
    if (!s) return null;
    if (media.isLocal(s)) return { kind: 'file', src: media.url(s) };
    if (!/^https?:\/\//i.test(s) && !/^[\w./-]+\.(mp4|webm|ogv|m4v|mov)(\?.*)?$/i.test(s)) return null;
    let m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/i);
    if (m) return { kind: 'embed', src: `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&mute=1&loop=1&playlist=${m[1]}&controls=0&playsinline=1&rel=0&modestbranding=1` };
    m = s.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (m) return { kind: 'embed', src: `https://player.vimeo.com/video/${m[1]}?background=1&autoplay=1&loop=1&muted=1` };
    return { kind: 'file', src: s };
  };

  let heroTimer = null, heroCleanup = null;
  /* Draw the hero picture area into `el`. Used by the home page and by the admin preview. */
  HW.mountHero = (el, hero = HW.getHero(), { preview = false } = {}) => {
    if (!el) return;
    document.documentElement.classList.remove('hero-custom'); // set early by the home page so the logo does not flash before the slideshow
    if (heroTimer) { clearInterval(heroTimer); heroTimer = null; }
    if (heroCleanup) { heroCleanup(); heroCleanup = null; }
    const logo = `<img class="logo--dark" src="assets/logo-transparent.png" alt="HeroWorks" width="520" height="520" fetchpriority="high"><img class="logo--light" src="assets/logo-light.png" alt="HeroWorks" width="520" height="520">`;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const slides = (hero.slides || []).map((s) => ({ src: media.url(s.src), cap: s.cap || {} })).filter((s) => s.src);
    if (hero.mode === 'slides' && slides.length) {
      const many = slides.length > 1, lang = HW.lang, rtlDoc = lang === 'ar'; // not document.dir: the page direction is only updated after the page has drawn
      el.innerHTML = `<div class="hmedia" role="region" aria-roledescription="carousel" aria-label="HeroWorks">
        ${slides.map((s, i) => `<figure class="hmedia__slide ${i === 0 ? 'is-on' : ''}" ${i ? 'aria-hidden="true"' : ''}><img src="${esc(s.src)}" alt="${esc((s.cap[lang] || '') || 'HeroWorks')}" ${i ? '' : 'fetchpriority="high"'} decoding="async">${s.cap[lang] ? `<figcaption>${esc(s.cap[lang])}</figcaption>` : ''}</figure>`).join('')}
        ${many ? `<button type="button" class="hmedia__nav hmedia__l" aria-label="${HW.t(rtlDoc ? 'next' : 'prev')}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button>
        <button type="button" class="hmedia__nav hmedia__r" aria-label="${HW.t(rtlDoc ? 'prev' : 'next')}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg></button>
        <div class="hmedia__dots">${slides.map((_, i) => `<button type="button" class="${i === 0 ? 'is-on' : ''}" data-i="${i}" aria-label="${i + 1}"></button>`).join('')}</div>` : ''}</div>`;
      if (!many) return;
      const root = el.querySelector('.hmedia'), figs = [...root.querySelectorAll('.hmedia__slide')], dots = [...root.querySelectorAll('.hmedia__dots button')];
      let cur = 0, hover = false;
      const go = (n) => {
        cur = (n + figs.length) % figs.length;
        figs.forEach((f, i) => { f.classList.toggle('is-on', i === cur); f.setAttribute('aria-hidden', i === cur ? 'false' : 'true'); });
        dots.forEach((d, i) => d.classList.toggle('is-on', i === cur));
      };
      /* the left arrow goes "back" in English and "forward" in Arabic, because Arabic is read right to left */
      const rtl = rtlDoc;
      root.querySelector('.hmedia__l').onclick = () => go(cur + (rtl ? 1 : -1));
      root.querySelector('.hmedia__r').onclick = () => go(cur + (rtl ? -1 : 1));
      dots.forEach((d) => { d.onclick = () => go(Number(d.dataset.i)); });
      root.addEventListener('mouseenter', () => { hover = true; }); root.addEventListener('mouseleave', () => { hover = false; });
      root.addEventListener('focusin', () => { hover = true; }); root.addEventListener('focusout', () => { hover = false; });
      let x0 = null;
      root.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
      root.addEventListener('pointerup', (e) => { if (x0 != null && Math.abs(e.clientX - x0) > 40) go(cur + ((e.clientX < x0) === rtl ? -1 : 1)); x0 = null; });
      if (!reduce) heroTimer = setInterval(() => { if (!hover && !document.hidden && (preview || document.body.contains(root))) go(cur + 1); }, Math.max(2, Number(hero.interval) || 5) * 1000);
      return;
    }
    if (hero.mode === 'video') {
      const v = HW.parseVideo(hero.video && hero.video.src);
      if (v && v.kind === 'file' && v.src) {
        el.innerHTML = `<div class="hmedia hmedia--video"><video src="${esc(v.src)}" ${reduce ? 'controls' : 'autoplay'} muted loop playsinline preload="metadata" aria-label="HeroWorks"></video></div>`;
        const vid = el.querySelector('video'); vid.muted = true;
        if (!reduce) { const p = vid.play(); if (p && p.catch) p.catch(() => { vid.controls = true; }); }
        return;
      }
      if (v && v.kind === 'embed') {
        el.innerHTML = `<div class="hmedia hmedia--video"><iframe src="${esc(v.src)}" title="HeroWorks" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" loading="lazy" tabindex="-1"></iframe></div>`;
        return;
      }
    }
    el.innerHTML = logo;
  };

  /* ---------- API used by the admin pages ---------- */
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const refsIn = (v, set) => {
    if (typeof v === 'string') { if (v.startsWith('idb:')) set.add(v.slice(4)); } else if (Array.isArray(v)) v.forEach((x) => refsIn(x, set)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => refsIn(x, set));
    return set;
  };
  const content = HW.content = {
    newId: (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    slug: (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24),
    local: () => clone(local),
    hasDraft: () => !!(local.hero || Object.keys(local.cats || {}).length || Object.keys(local.products || {}).length),
    draftCount: () => (local.hero ? 1 : 0) + Object.keys(local.cats || {}).length + Object.keys(local.products || {}).length,
    isPublishedItem: (kind, id) => !!((published()[kind] || {})[id]) || (kind === 'cats' ? BASE_CATS : BASE_PRODUCTS).some((b) => b.id === id),
    baseOf: (kind, id) => (kind === 'cats' ? BASE_CATS : BASE_PRODUCTS).find((b) => b.id === id) || null,
    /* Change some fields of one category or product. A product/category the owner adds is passed in full the first time. */
    setItem(kind, id, partial) { local[kind] = local[kind] || {}; local[kind][id] = { ...(local[kind][id] || {}), ...partial }; persist(); content.gc(); },
    /* Replace the owner's own overrides of one item with exactly `fields` (used by the edit dialogs). */
    putItem(kind, id, fields) { local[kind] = local[kind] || {}; local[kind][id] = fields; persist(); content.gc(); },
    removeItem(kind, id) { content.setItem(kind, id, { _del: 1 }); },
    restoreItem(kind, id) { content.setItem(kind, id, { _del: 0 }); },
    setHero(h) { local.hero = clone(h); persist(); content.gc(); },
    /* Throw away this browser's draft and go back to what is published. */
    reset() { local = {}; localStorage.removeItem(KEY); build(); window.dispatchEvent(new Event('hw:content')); return content.gc(); },
    /* Delete stored pictures nothing points to any more. */
    async gc() {
      const used = new Set(); refsIn(local, used); refsIn(published(), used);
      await Promise.all(media.ids().filter((id) => !used.has(id)).map((id) => media.drop(id)));
    },

    /* ----- publish package: content/site.js + content/media/* + sitemap.xml, as one zip ----- */
    async buildPackage() {
      const patch = { v: 1, publishedAt: new Date().toISOString(), hero: HW.getHero(), cats: mergedKind('cats'), products: mergedKind('products') };
      const refs = new Set(); refsIn(patch, refs);
      const names = {}, files = [];
      const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/ogg': 'ogv' };
      for (const id of refs) {
        const b = await media.blob(`idb:${id}`); if (!b) continue;
        const name = `content/media/${id}.${EXT[b.type] || 'bin'}`; names[id] = name;
        files.push({ name, data: new Uint8Array(await b.arrayBuffer()) });
      }
      const rewrite = (v) => (typeof v === 'string' ? (v.startsWith('idb:') ? (names[v.slice(4)] || '') : v) : Array.isArray(v) ? v.map(rewrite) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x)])) : v);
      const out = rewrite(patch);
      const enc = new TextEncoder();
      files.unshift({ name: 'content/site.js', data: enc.encode(`/* Published by the owner back office on ${patch.publishedAt}. Upload this file and the media folder next to it. */\nwindow.HW_PUBLISHED = ${JSON.stringify(out, null, 1)};\n`) });
      files.push({ name: 'sitemap.xml', data: enc.encode(content.sitemap(out)) });
      return { blob: zip(files), files: files.map((f) => f.name), count: files.length };
    },
    sitemap(out) {
      const today = new Date().toISOString().slice(0, 10), root = 'https://heroworkskw.com/';
      const u = (p, pr) => `  <url><loc>${root}${p}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`;
      const cats = HW.ALL_CATS.filter((c) => !c.deleted), cids = new Set(cats.map((c) => c.id));
      const prods = HW.ALL_PRODUCTS.filter((p) => !p.hidden && !p.deleted && cids.has(p.cat));
      void out;
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[u('', '1.0'), u('shop.html', '0.9'), u('quote.html', '0.8'), u('contact.html', '0.7'),
        ...cats.map((c) => u(`shop.html?cat=${encodeURIComponent(c.id)}`, '0.8')), ...prods.map((p) => u(`product.html?id=${encodeURIComponent(p.id)}`, '0.6'))].join('\n').replace(/&/g, '&amp;')}\n</urlset>\n`;
    }
  };

  /* ---------- a tiny zip writer (no compression), so the package needs no library ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = []; let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + size;
    });
    const csize = central.reduce((s, x) => s + (x.byteLength ?? x.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }
  content._zip = zip; content._crc32 = crc32;

  HW.findProduct = (id) => HW.ALL_PRODUCTS.find((p) => p.id === id);
  HW.findCat = (id) => HW.ALL_CATS.find((c) => c.id === id);
  build();
})();
