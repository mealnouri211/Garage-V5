/* Owner back office, V4 additions: Home page (hero picture / slideshow / video), Products & categories (add, edit, remove, pictures), Publish.
   admin.js loads these tabs from HW.adminTabs. Everything is saved through HW.content (js/content.js). */
(() => {
  'use strict';
  const HW = window.HW;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (k) => HW.t(k);
  const ctx = () => HW.adminCtx;
  const MAX_IMG = 20 * 1024 * 1024, MAX_VIDEO = 80 * 1024 * 1024;
  const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (ex) { HW.toast(T(ex && ex.code === 'storage_full' ? 'cx_err_full' : 'cx_err_generic')); return undefined; } };

  /* ---------- small shared pieces ---------- */
  const pickFiles = (accept, multiple = false) => new Promise((res) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.style.display = 'none';
    i.onchange = () => { res([...i.files]); i.remove(); }; document.body.appendChild(i);
    i.addEventListener('cancel', () => { res([]); i.remove(); }); i.click();
  });
  /* Read a picture from the owner's device → shrink → store → return the reference ('idb:…'), or null with a message. */
  async function storeImage(file) {
    if (!/^image\/(jpeg|png|webp|gif|svg\+xml)$/.test(file.type)) { HW.toast(T('cx_err_type')); return null; }
    if (file.size > MAX_IMG) { HW.toast(T('cx_err_size')); return null; }
    const ref = await HW.media.put(await HW.media.image(file), file.name);
    if (HW.media.temporary) HW.toast(T('cx_warn_temp'));
    return ref;
  }
  const imgBox = (ref, cls = '') => { const u = HW.media.url(ref); return `<span class="thumb ${cls}">${u ? `<img src="${esc(u)}" alt="">` : '<img class="thumb__logo" src="assets/logo-transparent.png" alt="">'}</span>`; };

  /* A modal that stays on screen while the page behind repaints. Returns { body, close }. */
  function modal(title) {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="modal__panel modal__panel--wide cxmodal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button type="button" class="modal__x" aria-label="${T('close')}">×</button><h3>${esc(title)}</h3><div class="cxbody"></div></div>`;
    document.body.appendChild(m); document.body.classList.add('modal-open');
    const close = () => { m.remove(); if (!document.querySelector('.modal')) document.body.classList.remove('modal-open'); HW.content.gc(); };
    m.addEventListener('mousedown', (e) => { m._down = e.target === m; });
    m.addEventListener('click', (e) => { if ((e.target === m && m._down) || e.target.closest('.modal__x')) close(); });
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return { m, body: m.querySelector('.cxbody'), close };
  }
  /* The picture field used by the product and category dialogs. `state.img` holds the reference. */
  function imageField(body, state, hint) {
    const draw = () => {
      body.querySelector('.imgpick__prev').innerHTML = imgBox(state.img, 'thumb--lg');
      body.querySelector('[data-x=rm-img]').hidden = !state.img;
    };
    body.querySelector('.imgpick').innerHTML = `<div class="imgpick__prev"></div><div class="imgpick__side"><div class="btn-row"><button type="button" class="btn btn--ghost" data-x="up-img">${T('cx_upload')}</button><button type="button" class="btn btn--ghost" data-x="rm-img">${T('cx_remove_img')}</button></div><small class="muted">${esc(hint)}</small></div>`;
    body.querySelector('[data-x=up-img]').onclick = guard(async () => {
      const [f] = await pickFiles('image/*'); if (!f) return;
      const ref = await storeImage(f); if (ref) { state.img = ref; draw(); }
    });
    body.querySelector('[data-x=rm-img]').onclick = () => { state.img = ''; draw(); };
    draw();
  }

  /* ======================================================================= */
  /* Products & categories                                                    */
  /* ======================================================================= */
  const C = { sub: 'products', q: '', cat: '' };
  const catName = (id) => { const c = HW.findCat(id); return c ? HW.L(c.name) : id; };
  const slugId = (txt, fallback) => `${HW.content.slug(txt) || fallback}-${Math.random().toString(36).slice(2, 6)}`;

  function catalogHtml() {
    const L = HW.content.local();
    const q = C.q.trim().toLowerCase();
    const list = HW.ALL_PRODUCTS.filter((p) => !p.deleted && (!C.cat || p.cat === C.cat) && (!q || `${p.name.en} ${p.name.ar} ${p.id}`.toLowerCase().includes(q)));
    const gone = HW.ALL_PRODUCTS.filter((p) => p.deleted), goneCats = HW.ALL_CATS.filter((c) => c.deleted);
    const chip = (p) => `${p.custom ? `<span class="pill pill--ok">${T('cx_new')}</span>` : ''}${(L.products || {})[p.id] ? `<span class="pill pill--warn">${T('cx_edited')}</span>` : ''}`;
    const subs = `<div class="tabs2 tabs2--sub"><button class="${C.sub === 'products' ? 'active' : ''}" data-act="cx-sub" data-v="products">${T('cx_products')} <em class="dotn dotn--soft">${HW.ALL_PRODUCTS.filter((p) => !p.deleted).length}</em></button><button class="${C.sub === 'cats' ? 'active' : ''}" data-act="cx-sub" data-v="cats">${T('cx_cats')} <em class="dotn dotn--soft">${HW.CATS.length}</em></button></div>`;
    if (C.sub === 'cats') {
      return `<div class="toolbar sched__bar">${subs}<button class="btn btn--gold" data-act="cx-add-cat">${T('cx_add_cat')}</button></div>
        <div class="cxcats">${HW.CATS.map((c) => { const n = HW.ALL_PRODUCTS.filter((p) => !p.deleted && p.cat === c.id).length;
          return `<article class="panel cxcat">${imgBox(c.img, 'thumb--cat')}<div class="cxcat__t"><b>${esc(HW.L(c.name))}</b><small class="muted">${esc(c.name[HW.lang === 'ar' ? 'en' : 'ar'])}</small>
            <span class="muted small">${T(c.type)} · ${n} ${T('cx_items')} ${c.custom ? `<span class="pill pill--ok">${T('cx_new')}</span>` : ''}${(L.cats || {})[c.id] ? `<span class="pill pill--warn">${T('cx_edited')}</span>` : ''}</span></div>
            <div class="cxcat__a"><button class="chipbtn" data-act="cx-edit-cat" data-id="${esc(c.id)}">${T('cx_edit')}</button><button class="chipbtn danger" data-act="cx-del-cat" data-id="${esc(c.id)}">${T('cx_delete')}</button></div></article>`; }).join('')}</div>
        ${goneCats.length ? `<details class="cxgone"><summary>${T('cx_deleted')} (${goneCats.length})</summary><ul>${goneCats.map((c) => `<li><span>${esc(HW.L(c.name))}</span><button class="chipbtn" data-act="cx-restore-cat" data-id="${esc(c.id)}">${T('cx_restore')}</button></li>`).join('')}</ul></details>` : ''}`;
    }
    return `<div class="toolbar sched__bar">${subs}<div class="btn-row"><button class="btn btn--ghost" data-act="cx-save-rows">${T('save')}</button><button class="btn btn--gold" data-act="cx-add-product">${T('cx_add_product')}</button></div></div>
      <div class="toolbar"><input type="search" id="cxQ" placeholder="${T('a_search_svc')}" value="${esc(C.q)}"><select id="cxCat"><option value="">${T('all_cats')}</option>${HW.CATS.map((c) => `<option value="${esc(c.id)}" ${C.cat === c.id ? 'selected' : ''}>${esc(HW.L(c.name))}</option>`).join('')}</select></div>
      <p class="muted small">${T('cx_rows_p')}</p>
      <div class="tablewrap tablewrap--tall"><table class="otable ptable cxtable"><thead><tr><th></th><th>${T('cx_name')}</th><th>${T('cx_visible')}</th><th>${T('a_price_s')}</th><th>${T('a_old_price')}</th><th>${T('a_minutes')}</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr data-pid="${esc(p.id)}"><td>${imgBox(p.img)}</td>
        <td><b>${esc(HW.L(p.name))}</b> ${chip(p)}<br><small class="muted">${esc(catName(p.cat))}</small></td>
        <td><input type="checkbox" class="cx-vis" ${p.hidden ? '' : 'checked'} aria-label="${T('cx_visible')}"></td>
        <td><input type="number" step="0.5" min="0" class="cx-base" value="${p.base}" dir="ltr"></td>
        <td><input type="number" step="0.5" min="0" class="cx-was" value="${p.was || ''}" dir="ltr"></td>
        <td>${p.type === 'service' ? `<input type="number" step="5" min="5" class="cx-dur" placeholder="${HW.durationFor({ ...p, dur: undefined }, null)}" value="${typeof p.dur === 'number' ? p.dur : ''}" dir="ltr">` : '–'}</td>
        <td><div class="cxrow__a"><button class="chipbtn" data-act="cx-edit-product" data-id="${esc(p.id)}">${T('cx_edit')}</button><button class="chipbtn danger" data-act="cx-del-product" data-id="${esc(p.id)}">${T('cx_delete')}</button></div></td></tr>`).join('')}
      </tbody></table>${list.length ? '' : `<p class="muted center" style="padding:1.4rem">${T('cx_empty')}</p>`}</div>
      ${gone.length ? `<details class="cxgone"><summary>${T('cx_deleted')} (${gone.length})</summary><ul>${gone.map((p) => `<li><span>${esc(HW.L(p.name))} <small class="muted">${esc(catName(p.cat))}</small></span><button class="chipbtn" data-act="cx-restore-product" data-id="${esc(p.id)}">${T('cx_restore')}</button></li>`).join('')}</ul></details>` : ''}`;
  }

  /* Inline edits in the table (price, old price, minutes, visible) – only fields that really changed are stored. */
  const saveRows = guard(async () => {
    let n = 0;
    HW.$$('tr[data-pid]').forEach((tr) => {
      const id = tr.dataset.pid, p = HW.findProduct(id); if (!p) return;
      const patch = {}, b = num(tr.querySelector('.cx-base').value), w = tr.querySelector('.cx-was').value, d = tr.querySelector('.cx-dur');
      if (Number.isFinite(b) && b >= 0 && b !== p.base) patch.base = b;
      const wn = w === '' ? 0 : num(w); if (Number.isFinite(wn) && wn >= 0 && wn !== (p.was || 0)) patch.was = wn;
      const dn = d && d.value !== '' ? num(d.value) : 0; if (d && Number.isFinite(dn) && dn >= 0 && dn !== (p.dur || 0)) patch.dur = dn;
      const hid = !tr.querySelector('.cx-vis').checked; if (hid !== p.hidden) patch.hidden = hid;
      if (Object.keys(patch).length) { HW.content.setItem('products', id, patch); n++; }
    });
    HW.toast(T(n ? 'saved' : 'cx_nochange')); ctx().paint();
  });

  /* ----- product dialog ----- */
  function productDialog(id) {
    const cur = id ? HW.findProduct(id) : null;
    if (!HW.CATS.length) { HW.toast(T('cx_need_cat')); return; }
    const P = cur ? JSON.parse(JSON.stringify({ cat: cur.cat, name: cur.name, desc: cur.desc, base: cur.base, was: cur.was || '', dur: cur.dur, img: cur.img || '', hidden: cur.hidden, featured: cur.featured, includes: cur.includes, notes: cur.notes, groups: cur.groups }))
      : { cat: C.cat || HW.CATS[0].id, name: { ar: '', en: '' }, desc: { ar: '', en: '' }, base: '', was: '', dur: undefined, img: '', hidden: false, featured: false, includes: { ar: [], en: [] }, notes: { ar: [], en: [] }, groups: [] };
    const { body, close } = modal(T(cur ? 'cx_edit_product' : 'cx_new_product'));
    const origOpt = {}; P.groups.forEach((g) => g.options.forEach((o) => { origOpt[`${g.id}|${o.id}`] = o; }));
    const isSvc = () => (HW.findCat(body.querySelector('#cxCatSel').value) || {}).type !== 'part';
    const optRow = (g, o) => `<div class="cxopt" data-oid="${esc(o.id)}"><input class="cxo-ar" value="${esc(o.label.ar)}" placeholder="${T('cx_opt_ar')}" dir="rtl"><input class="cxo-en" value="${esc(o.label.en)}" placeholder="${T('cx_opt_en')}" dir="ltr"><input class="cxo-d" type="number" step="0.5" value="${o.delta || 0}" dir="ltr" aria-label="${T('cx_delta')}" title="${T('cx_delta')}"><label class="cxo-b" title="${T('cx_needs_booking')}"><input type="checkbox" class="cxo-book" ${o.book ? 'checked' : ''}><span>${T('cx_needs_booking')}</span></label><button type="button" class="chipbtn danger" data-x="rm-opt" aria-label="${T('cx_delete')}">×</button></div>`;
    const groupBox = (g) => `<div class="cxgrp" data-gid="${esc(g.id)}"><div class="cxgrp__h"><input class="cxg-ar" value="${esc(g.label.ar)}" placeholder="${T('cx_grp_ar')}" dir="rtl"><input class="cxg-en" value="${esc(g.label.en)}" placeholder="${T('cx_grp_en')}" dir="ltr">
      <select class="cxg-type"><option value="radio" ${g.type === 'radio' ? 'selected' : ''}>${T('cx_choose_one')}</option><option value="check" ${g.type !== 'radio' ? 'selected' : ''}>${T('cx_choose_many')}</option></select>
      <label class="cxg-req"><input type="checkbox" class="cxg-r" ${g.required ? 'checked' : ''}> ${T('required')}</label><button type="button" class="chipbtn danger" data-x="rm-grp" aria-label="${T('cx_delete')}">×</button></div>
      <div class="cxopts">${g.options.map((o) => optRow(g, o)).join('')}</div><button type="button" class="chipbtn" data-x="add-opt">${T('cx_add_option')}</button></div>`;
    body.innerHTML = `
      <div class="cxform">
        <div class="field"><label>${T('cx_image')}</label><div class="imgpick"></div></div>
        <div class="grid2f"><div class="field"><label for="cxNameAr">${T('cx_name_ar')}</label><input id="cxNameAr" dir="rtl" value="${esc(P.name.ar)}"></div><div class="field"><label for="cxNameEn">${T('cx_name_en')}</label><input id="cxNameEn" dir="ltr" value="${esc(P.name.en)}"></div></div>
        <div class="grid2f"><div class="field"><label for="cxCatSel">${T('cx_cat')}</label><select id="cxCatSel">${HW.CATS.map((c) => `<option value="${esc(c.id)}" ${P.cat === c.id ? 'selected' : ''}>${esc(HW.L(c.name))} (${T(c.type)})</option>`).join('')}</select></div>
          <div class="field"><label for="cxBase">${T('cx_price')}</label><input id="cxBase" type="number" step="0.5" min="0" dir="ltr" value="${esc(P.base)}"><small class="muted">${T('cx_price_hint')}</small></div></div>
        <div class="grid2f"><div class="field"><label for="cxWas">${T('a_old_price')}</label><input id="cxWas" type="number" step="0.5" min="0" dir="ltr" value="${esc(P.was)}"></div>
          <div class="field" id="cxDurF"><label for="cxDur">${T('cx_dur')}</label><input id="cxDur" type="number" step="5" min="5" dir="ltr" value="${typeof P.dur === 'number' ? P.dur : ''}" placeholder="120"></div></div>
        <div class="grid2f"><div class="field"><label for="cxDescAr">${T('cx_desc_ar')}</label><textarea id="cxDescAr" rows="3" dir="rtl">${esc(P.desc.ar)}</textarea></div><div class="field"><label for="cxDescEn">${T('cx_desc_en')}</label><textarea id="cxDescEn" rows="3" dir="ltr">${esc(P.desc.en)}</textarea></div></div>
        <div class="grid2f"><div class="field"><label for="cxIncAr">${T('cx_inc_ar')}</label><textarea id="cxIncAr" rows="4" dir="rtl">${esc((P.includes.ar || []).join('\n'))}</textarea></div><div class="field"><label for="cxIncEn">${T('cx_inc_en')}</label><textarea id="cxIncEn" rows="4" dir="ltr">${esc((P.includes.en || []).join('\n'))}</textarea></div></div>
        <div class="grid2f"><div class="field"><label for="cxNotAr">${T('cx_notes_ar')}</label><textarea id="cxNotAr" rows="2" dir="rtl">${esc((P.notes.ar || []).join('\n'))}</textarea></div><div class="field"><label for="cxNotEn">${T('cx_notes_en')}</label><textarea id="cxNotEn" rows="2" dir="ltr">${esc((P.notes.en || []).join('\n'))}</textarea></div></div>
        <div class="field"><label>${T('cx_options')}</label><small class="muted">${T('cx_options_p')}</small><div id="cxGroups">${P.groups.map(groupBox).join('')}</div><button type="button" class="chipbtn" data-x="add-grp">${T('cx_add_group')}</button></div>
        <div class="cxchecks"><label><input type="checkbox" id="cxVis" ${P.hidden ? '' : 'checked'}> ${T('cx_visible')}</label><label><input type="checkbox" id="cxFeat" ${P.featured ? 'checked' : ''}> ${T('cx_featured')}</label></div>
        <div class="err" id="cxErr" role="alert"></div>
        <button type="button" class="btn btn--gold btn--block" id="cxGo">${T('save')}</button>
      </div>`;
    imageField(body, P, T('cx_img_hint'));
    const sync = () => { body.querySelector('#cxDurF').hidden = !isSvc(); body.querySelectorAll('.cxo-b').forEach((l) => { l.hidden = isSvc(); }); };
    sync(); body.querySelector('#cxCatSel').onchange = sync;
    body.onclick = (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      const k = x.dataset.x;
      if (k === 'rm-opt') x.closest('.cxopt').remove();
      else if (k === 'rm-grp') x.closest('.cxgrp').remove();
      else if (k === 'add-opt') { const g = x.closest('.cxgrp'); g.querySelector('.cxopts').insertAdjacentHTML('beforeend', optRow({}, { id: `o${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`, label: { ar: '', en: '' }, delta: 0 })); sync(); }
      else if (k === 'add-grp') { const g = { id: `g${Date.now().toString(36)}`, label: { ar: '', en: '' }, type: 'radio', required: false, options: [{ id: `o${Date.now().toString(36)}a`, label: { ar: '', en: '' }, delta: 0 }] }; body.querySelector('#cxGroups').insertAdjacentHTML('beforeend', groupBox(g)); sync(); }
    };
    body.querySelector('#cxGo').onclick = guard(async () => {
      const v = (s) => body.querySelector(s).value, er = body.querySelector('#cxErr'); er.textContent = '';
      const name = { ar: v('#cxNameAr').trim(), en: v('#cxNameEn').trim() };
      if (!name.ar && !name.en) { er.textContent = T('cx_err_name'); return; }
      if (!name.ar) name.ar = name.en; if (!name.en) name.en = name.ar;
      const base = num(v('#cxBase')); if (v('#cxBase').trim() === '' || !Number.isFinite(base) || base < 0) { er.textContent = T('cx_err_price'); return; }
      const wasN = v('#cxWas').trim() === '' ? 0 : num(v('#cxWas')); if (!Number.isFinite(wasN) || wasN < 0) { er.textContent = T('cx_err_price'); return; }
      const dur = v('#cxDur').trim() === '' ? 0 : num(v('#cxDur'));
      const desc = { ar: v('#cxDescAr').trim(), en: v('#cxDescEn').trim() }; if (!desc.ar) desc.ar = desc.en; if (!desc.en) desc.en = desc.ar;
      const groups = [];
      for (const gb of body.querySelectorAll('.cxgrp')) {
        const options = [...gb.querySelectorAll('.cxopt')].map((ob) => ({ ...(origOpt[`${gb.dataset.gid}|${ob.dataset.oid}`] || {}), id: ob.dataset.oid, label: { ar: ob.querySelector('.cxo-ar').value.trim(), en: ob.querySelector('.cxo-en').value.trim() }, delta: num(ob.querySelector('.cxo-d').value) || 0, ...(isSvc() ? {} : { book: ob.querySelector('.cxo-book').checked }) }))
          .filter((o) => o.label.ar || o.label.en).map((o) => ({ ...o, label: { ar: o.label.ar || o.label.en, en: o.label.en || o.label.ar } }));
        const label = { ar: gb.querySelector('.cxg-ar').value.trim(), en: gb.querySelector('.cxg-en').value.trim() };
        if (!options.length) continue;
        if (!label.ar && !label.en) { er.textContent = T('cx_err_grp'); return; }
        groups.push({ id: gb.dataset.gid, label: { ar: label.ar || label.en, en: label.en || label.ar }, type: gb.querySelector('.cxg-type').value, required: gb.querySelector('.cxg-r').checked, options });
      }
      const fields = {
        cat: v('#cxCatSel'), name, desc, base, was: wasN, dur, img: P.img, hidden: !body.querySelector('#cxVis').checked, featured: body.querySelector('#cxFeat').checked,
        includes: { ar: lines(v('#cxIncAr')), en: lines(v('#cxIncEn')) }, notes: { ar: lines(v('#cxNotAr')), en: lines(v('#cxNotEn')) }, groups
      };
      const pid = cur ? cur.id : slugId(name.en || name.ar, 'item');
      HW.content.putItem('products', pid, { ...((HW.content.local().products || {})[pid] || {}), ...fields });
      close(); HW.toast(T('saved')); ctx().paint();
    });
    setTimeout(() => body.querySelector('#cxNameAr').focus(), 30);
  }

  /* ----- category dialog ----- */
  function categoryDialog(id) {
    const cur = id ? HW.findCat(id) : null;
    const S = cur ? { img: cur.img || '', type: cur.type, sens: HW.sensOf(cur.id), name: cur.name } : { img: '', type: 'service', sens: 1, name: { ar: '', en: '' } };
    const { body, close } = modal(T(cur ? 'cx_edit_cat' : 'cx_new_cat'));
    body.innerHTML = `<div class="cxform">
      <div class="field"><label>${T('cx_image')}</label><div class="imgpick"></div></div>
      <div class="grid2f"><div class="field"><label for="ccAr">${T('cx_name_ar')}</label><input id="ccAr" dir="rtl" value="${esc(S.name.ar)}"></div><div class="field"><label for="ccEn">${T('cx_name_en')}</label><input id="ccEn" dir="ltr" value="${esc(S.name.en)}"></div></div>
      <div class="grid2f"><div class="field"><label for="ccType">${T('cx_type')}</label><select id="ccType"><option value="service" ${S.type === 'service' ? 'selected' : ''}>${T('service')}</option><option value="part" ${S.type === 'part' ? 'selected' : ''}>${T('part')}</option></select><small class="muted">${T('cx_type_p')}</small></div>
        <div class="field" id="ccSensF"><label for="ccSens">${T('cx_sens')}</label><select id="ccSens"><option value="0" ${S.sens === 0 ? 'selected' : ''}>${T('cx_sens0')}</option><option value="0.5" ${S.sens === 0.5 ? 'selected' : ''}>${T('cx_sens5')}</option><option value="1" ${S.sens === 1 ? 'selected' : ''}>${T('cx_sens1')}</option></select></div></div>
      <div class="err" id="ccErr" role="alert"></div><button type="button" class="btn btn--gold btn--block" id="ccGo">${T('save')}</button></div>`;
    imageField(body, S, T('cx_img_hint_cat'));
    const sync = () => { body.querySelector('#ccSensF').hidden = body.querySelector('#ccType').value === 'part'; };
    sync(); body.querySelector('#ccType').onchange = sync;
    body.querySelector('#ccGo').onclick = guard(async () => {
      const name = { ar: body.querySelector('#ccAr').value.trim(), en: body.querySelector('#ccEn').value.trim() };
      if (!name.ar && !name.en) { body.querySelector('#ccErr').textContent = T('cx_err_name'); return; }
      if (!name.ar) name.ar = name.en; if (!name.en) name.en = name.ar;
      const type = body.querySelector('#ccType').value, sens = type === 'part' ? 0 : Number(body.querySelector('#ccSens').value);
      const cid = cur ? cur.id : slugId(name.en || name.ar, 'cat');
      HW.content.putItem('cats', cid, { ...((HW.content.local().cats || {})[cid] || {}), name, img: S.img, type, sens });
      close(); HW.toast(T('saved')); ctx().paint();
    });
    setTimeout(() => body.querySelector('#ccAr').focus(), 30);
  }

  /* ======================================================================= */
  /* Home page: hero picture / slideshow / video                              */
  /* ======================================================================= */
  const hero = () => { const h = HW.getHero(); return { mode: h.mode, interval: h.interval, slides: h.slides.map((s) => ({ src: s.src, cap: { ar: '', en: '', ...(s.cap || {}) } })), video: { ...h.video } }; };
  const saveHero = (h) => { HW.content.setHero(h); };

  function homeHtml() {
    const h = hero();
    const mode = (k, icon, label, p) => `<button type="button" class="hx-mode ${h.mode === k ? 'active' : ''}" data-act="hx-mode" data-v="${k}" aria-pressed="${h.mode === k}"><span class="hx-mode__i">${icon}</span><b>${T(label)}</b><small class="muted">${T(p)}</small></button>`;
    const I = { logo: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/></svg>', slides: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 4 3 3-2 4 3"/></svg>', video: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg>' };
    const vref = h.video.src, vinfo = vref ? HW.parseVideo(vref) : null;
    return `<div class="cxhome">
      <section class="panel"><h3>${T('hx_mode')}</h3><p class="muted small">${T('hx_fallback_note')}</p>
        <div class="hx-modes">${mode('logo', I.logo, 'hx_m_logo', 'hx_m_logo_p')}${mode('slides', I.slides, 'hx_m_slides', 'hx_m_slides_p')}${mode('video', I.video, 'hx_m_video', 'hx_m_video_p')}</div></section>
      <div class="cxhome__cols">
        <section class="panel"><h3>${T('hx_preview')}</h3><div class="hero hx-prev"><div class="hero__logo" id="hxPrev"></div></div><p class="muted small">${T('hx_preview_p')}</p></section>
        <div>
          <section class="panel"><h3>${T('hx_slides')}</h3><p class="muted small">${T('hx_slides_p')}</p>
            <div class="btn-row"><button class="btn btn--gold" data-act="hx-add-slides">${T('hx_add_slides')}</button>
            <label class="hx-int">${T('hx_interval')} <select id="hxInt">${[3, 4, 5, 7, 10].map((n) => `<option value="${n}" ${Number(h.interval) === n ? 'selected' : ''}>${n} ${T('hx_sec')}</option>`).join('')}</select></label></div>
            <div class="hx-slides">${h.slides.length ? h.slides.map((s, i) => `<div class="hx-slide" data-i="${i}">${imgBox(s.src, 'thumb--slide')}
              <div class="hx-slide__f"><input class="hx-cap-ar" value="${esc(s.cap.ar)}" placeholder="${T('hx_cap_ar')}" dir="rtl" maxlength="80"><input class="hx-cap-en" value="${esc(s.cap.en)}" placeholder="${T('hx_cap_en')}" dir="ltr" maxlength="80"></div>
              <div class="hx-slide__a"><button class="chipbtn" data-act="hx-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${T('hx_up')}">↑</button><button class="chipbtn" data-act="hx-down" data-i="${i}" ${i === h.slides.length - 1 ? 'disabled' : ''} aria-label="${T('hx_down')}">↓</button><button class="chipbtn danger" data-act="hx-rm-slide" data-i="${i}" aria-label="${T('cx_delete')}">×</button></div></div>`).join('') : `<p class="muted">${T('hx_no_slides')}</p>`}</div></section>
          <section class="panel"><h3>${T('hx_video')}</h3><p class="muted small">${T('hx_video_p')}</p>
            <div class="btn-row"><button class="btn btn--gold" data-act="hx-up-video">${T('hx_upload_video')}</button>${vref ? `<button class="btn btn--ghost danger" data-act="hx-rm-video">${T('hx_remove_video')}</button>` : ''}</div>
            <div class="field" style="margin-top:1rem"><label for="hxUrl">${T('hx_video_url')}</label><div class="sgroup"><input id="hxUrl" dir="ltr" placeholder="https://" value="${vref && !HW.media.isLocal(vref) ? esc(vref) : ''}"><button class="btn btn--ghost" data-act="hx-use-url">${T('hx_use_url')}</button></div></div>
            <p class="small ${vinfo ? 'ok' : 'muted'}">${vinfo ? `✓ ${HW.media.isLocal(vref) ? T('hx_video_up') : esc(vref)}` : T('hx_video_none')}</p></section>
        </div>
      </div></div>`;
  }
  const homeAfter = () => { const el = HW.$('#hxPrev'); if (el) HW.mountHero(el, HW.getHero(), { preview: true }); };

  const homeAct = guard(async (kind, a) => {
    const h = hero(), P = ctx().paint;
    switch (kind) {
      case 'hx-mode': h.mode = a.dataset.v; saveHero(h); P(); return true;
      case 'hx-add-slides': {
        const files = await pickFiles('image/*', true); let added = 0;
        for (const f of files) { const ref = await storeImage(f); if (ref) { h.slides.push({ src: ref, cap: { ar: '', en: '' } }); h.mode = 'slides'; saveHero(h); added++; } }
        if (added) { HW.toast(T('saved')); P(); } return true;
      }
      case 'hx-up': case 'hx-down': {
        const i = Number(a.dataset.i), j = kind === 'hx-up' ? i - 1 : i + 1; if (j < 0 || j >= h.slides.length) return true;
        [h.slides[i], h.slides[j]] = [h.slides[j], h.slides[i]]; saveHero(h); P(); return true;
      }
      case 'hx-rm-slide': h.slides.splice(Number(a.dataset.i), 1); saveHero(h); P(); return true;
      case 'hx-up-video': {
        const [f] = await pickFiles('video/mp4,video/webm,video/quicktime,video/ogg'); if (!f) return true;
        if (!/^video\//.test(f.type)) { HW.toast(T('cx_err_type')); return true; }
        if (f.size > MAX_VIDEO) { HW.toast(T('hx_video_big')); return true; }
        HW.toast(T('hx_uploading'));
        h.video = { src: await HW.media.put(f, f.name) }; h.mode = 'video'; saveHero(h); HW.toast(T('saved')); P(); return true;
      }
      case 'hx-use-url': {
        const url = HW.$('#hxUrl').value.trim();
        if (!url || !/^https?:\/\//i.test(url) || !HW.parseVideo(url)) { HW.toast(T('hx_video_bad')); return true; }
        h.video = { src: url }; h.mode = 'video'; saveHero(h); HW.toast(T('saved')); P(); return true;
      }
      case 'hx-rm-video': h.video = { src: '' }; if (h.mode === 'video') h.mode = 'logo'; saveHero(h); P(); return true;
      default: return false;
    }
  });
  /* captions and the interval are saved quietly (no repaint, so a click on a button next to them is not lost) */
  const homeChange = guard((e) => {
    const t = e.target;
    if (t.id === 'hxInt') { const h = hero(); h.interval = Number(t.value); saveHero(h); homeAfter(); return true; }
    const row = t.closest('.hx-slide');
    if (row && (t.classList.contains('hx-cap-ar') || t.classList.contains('hx-cap-en'))) {
      const h = hero(), s = h.slides[Number(row.dataset.i)]; if (!s) return true;
      s.cap = { ar: row.querySelector('.hx-cap-ar').value.trim(), en: row.querySelector('.hx-cap-en').value.trim() }; saveHero(h); homeAfter(); return true;
    }
    return false;
  });

  /* ======================================================================= */
  /* Publish                                                                  */
  /* ======================================================================= */
  const pub = () => window.HW_PUBLISHED || null;
  function publishHtml() {
    const n = HW.content.draftCount(), p = pub(), when = p && p.publishedAt ? new Date(p.publishedAt).toLocaleString(HW.lang === 'ar' ? 'ar-KW-u-nu-latn-ca-gregory' : 'en-GB') : null;
    return `<div class="cxpub">
      <section class="panel"><h3>${T('px_status')}</h3>
        <div class="kpis kpis--sm"><div class="kpi ${n ? 'warn' : 'ok'}"><b>${n}</b><small>${T('px_draft')}</small></div><div class="kpi"><b>${when ? esc(when) : '–'}</b><small>${T('px_last')}${when ? '' : ` · ${T('px_never')}`}</small></div></div>
        <p class="muted">${T('px_why')}</p>
        <div class="btn-row"><button class="btn btn--gold" data-act="px-download">${T('px_download')}</button><button class="btn btn--ghost danger" data-act="px-discard" ${n ? '' : 'disabled'}>${T('px_discard')}</button></div>
        <p class="small" id="pxMsg" role="status"></p></section>
      <section class="panel"><h3>${T('px_how')}</h3>
        <ol class="cxsteps"><li>${T('px_s1')}</li><li>${T('px_s2')}</li><li>${T('px_s3')}</li><li>${T('px_s4')}</li></ol>
        <p class="muted small">${T('px_note')}</p><p class="muted small" id="pxStore"></p></section></div>`;
  }
  const publishAfter = async () => {
    const el = HW.$('#pxStore'); if (!el || !navigator.storage || !navigator.storage.estimate) return;
    try { const e = await navigator.storage.estimate(); if (HW.$('#pxStore')) HW.$('#pxStore').textContent = `${T('px_storage')}: ${(e.usage / 1048576).toFixed(1)} MB`; } catch { /* not available */ }
  };
  const publishAct = guard(async (kind) => {
    if (kind === 'px-download') {
      const msg = HW.$('#pxMsg'); if (msg) msg.textContent = T('px_building');
      const { blob, files } = await HW.content.buildPackage();
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'heroworks-publish.zip'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (HW.$('#pxMsg')) HW.$('#pxMsg').textContent = `${T('px_done')} (${files.length})`;
      return true;
    }
    if (kind === 'px-discard') { if (confirm(T('px_discard_confirm'))) { await HW.content.reset(); HW.toast(T('saved')); ctx().paint(); } return true; }
    return false;
  });

  /* ======================================================================= */
  /* Registration with admin.js                                               */
  /* ======================================================================= */
  const catalogAct = guard(async (kind, a) => {
    const id = a.dataset.id, P = ctx().paint;
    switch (kind) {
      case 'cx-sub': C.sub = a.dataset.v; P(); return true;
      case 'cx-save-rows': await saveRows(); return true;
      case 'cx-add-product': productDialog(null); return true;
      case 'cx-edit-product': productDialog(id); return true;
      case 'cx-del-product': if (confirm(T('cx_delete_confirm'))) { HW.content.removeItem('products', id); HW.toast(T('saved')); P(); } return true;
      case 'cx-restore-product': HW.content.restoreItem('products', id); P(); return true;
      case 'cx-add-cat': categoryDialog(null); return true;
      case 'cx-edit-cat': categoryDialog(id); return true;
      case 'cx-del-cat': { const n = HW.ALL_PRODUCTS.filter((p) => !p.deleted && p.cat === id).length; if (confirm(T('cx_delete_cat_confirm').replace('{n}', n))) { HW.content.removeItem('cats', id); HW.toast(T('saved')); P(); } return true; }
      case 'cx-restore-cat': HW.content.restoreItem('cats', id); P(); return true;
      default: return false;
    }
  });

  HW.adminTabs = [
    { key: 'catalog', label: 'a_t_catalog', title: 'a_t_catalog', html: catalogHtml, act: catalogAct,
      input(e) { if (e.target.id === 'cxQ') { C.q = e.target.value; ctx().paint(); return true; } return false; },
      change(e) { if (e.target.id === 'cxCat') { C.cat = e.target.value; ctx().paint(); return true; } return false; }, keep: ['cxQ'] },
    { key: 'home', label: 'a_t_home', title: 'a_t_home', html: homeHtml, act: homeAct, change: homeChange, after: homeAfter },
    { key: 'publish', label: 'a_t_publish', title: 'a_t_publish', html: publishHtml, act: publishAct, after: publishAfter }
  ];
})();
