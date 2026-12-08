/* Receipts: the printable customer / owner receipt, the "take payment" and "void" dialogs, and the sales report (screen + one CSV file).
   The records themselves live in js/store.js (HW.api.issueReceipt / voidReceipt / listReceipts / getReceipt). Used by receipt.html, the owner back office and the workshop board. */
(() => {
  'use strict';
  const HW = window.HW;
  const T = (k) => HW.t(k);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PAY = ['knet', 'apple', 'deema', 'taly', 'cash'];
  const mName = (m) => T('rc_m_' + (PAY.includes(m) ? m : 'cash'));
  const p2 = (n) => String(n).padStart(2, '0');
  const kd = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toFixed(3);
  const money = (n) => `${kd(n)} ${T('kd')}`;
  const fDate = (d) => { d = new Date(d); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const fTime = (d) => { d = new Date(d); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const loc = () => (HW.lang === 'ar' ? 'ar-KW-u-nu-latn-ca-gregory' : 'en-GB');
  const pick = (o) => (o ? (o[HW.lang] || o.en || o.ar || '') : '');
  /* 965 9999 0001 – with spaces so a spreadsheet keeps it as text instead of turning it into a number */
  const phoneTxt = (p) => { p = String(p || ''); return p.length === 11 && p.startsWith('965') ? `965 ${p.slice(3, 7)} ${p.slice(7)}` : p; };
  const url = (no, copy = 'customer') => `receipt.html?no=${encodeURIComponent(no)}&copy=${copy}`;

  /* ======================================================================= */
  /* The receipt itself                                                       */
  /* ======================================================================= */
  function biz() {
    const b = HW.CONFIG.business || {}, ar = HW.lang === 'ar';
    return {
      name: (ar ? b.nameAr || b.nameEn : b.nameEn || b.nameAr) || 'HeroWorks', address: (ar ? b.addressAr || b.addressEn : b.addressEn || b.addressAr) || '',
      phone: b.phone || '', licence: b.licence || '', note: (ar ? b.noteAr || b.noteEn : b.noteEn || b.noteAr) || ''
    };
  }
  /* copy = 'customer' | 'owner'. Returns the HTML of one receipt (paper only, no buttons). */
  function receiptHtml(r, copy = 'customer') {
    const b = biz(), owner = copy === 'owner', ar = HW.lang === 'ar';
    const rows = r.lines.map((l) => `<tr><td><b>${esc(pick(l))}</b>${l.extra ? ` <em class="rc__tag">${T('rc_extra')}</em>` : ''}${pick(l.opts) ? `<small>${esc(pick(l.opts))}</small>` : ''}${l.qty > 1 ? `<small dir="ltr">${l.qty} × ${kd(l.amount / l.qty)}</small>` : ''}</td><td class="num">${l.qty}</td><td class="num">${kd(l.amount)}</td></tr>`).join('');
    const by = r.issuedBy === 'owner' ? T('rc_by_owner') : T('rc_by_staff');
    return `<article class="rc rc--${copy} ${r.void ? 'is-void' : ''}" dir="${ar ? 'rtl' : 'ltr'}" lang="${HW.lang}" data-no="${esc(r.no)}" data-void="${esc(T('rc_void'))}">
      ${owner ? `<div class="rc__ownerbar">${T('rc_copy_owner')} · ${T('rc_owner_only')}</div>` : ''}
      <header class="rc__head">
        <img class="rc__logo" src="assets/logo-light.png" alt="" width="64" height="64">
        <div class="rc__biz"><h1>${esc(b.name)}</h1>${b.address ? `<p>${esc(b.address)}</p>` : ''}${b.phone ? `<p dir="ltr">${esc(b.phone)}</p>` : ''}${b.licence ? `<p>${T('rc_licence')}: <span dir="ltr">${esc(b.licence)}</span></p>` : ''}</div>
        <div class="rc__title"><b>${T('rc_receipt')}</b><span>${owner ? T('rc_copy_owner') : T('rc_copy_customer')}</span></div>
      </header>
      <section class="rc__meta">
        <div><small>${T('rc_no')}</small><b dir="ltr">${esc(r.no)}</b></div>
        <div><small>${T('rc_date')}</small><b dir="ltr">${fDate(r.issuedAt)} ${fTime(r.issuedAt)}</b></div>
        <div><small>${T('rc_order')}</small><b dir="ltr">${esc(r.jobId)}</b></div>
      </section>
      <section class="rc__party">
        <div><small>${T('rc_customer')}</small><b>${esc(r.customer.name)}</b><span dir="ltr">${esc(phoneTxt(r.customer.phone))}</span></div>
        <div><small>${T('rc_car')}</small><b>${esc(pick(r.car))}</b></div>
      </section>
      <table class="rc__lines"><thead><tr><th>${T('rc_desc')}</th><th class="num">${T('rc_qty')}</th><th class="num">${T('rc_amount')} (${T('kd')})</th></tr></thead><tbody>${rows}</tbody></table>
      <section class="rc__sums">
        ${r.discount > 0 ? `<div><span>${T('rc_subtotal')}</span><span dir="ltr">${kd(r.subtotal)}</span></div><div><span>${T('rc_discount')}</span><span dir="ltr">− ${kd(r.discount)}</span></div>` : ''}
        <div class="rc__total"><span>${T('rc_total')}</span><b dir="ltr">${kd(r.total)} ${T('kd')}</b></div>
      </section>
      <section class="rc__pay"><div><small>${T('rc_method')}</small><b>${mName(r.method)}</b></div><div><small>${T('rc_paid_on')}</small><b dir="ltr">${fDate(r.issuedAt)}</b></div><div class="rc__stamp ${r.void ? 'rc__stamp--void' : ''}" aria-hidden="true">${r.void ? T('rc_void') : T('rc_paid')}</div></section>
      ${r.note ? `<p class="rc__note"><b>${T('rc_note')}:</b> ${esc(r.note)}</p>` : ''}
      ${r.void ? `<p class="rc__voidnote"><b>${T('rc_void')}</b> · ${T('rc_voided_on')} <span dir="ltr">${fDate(r.void.at)}</span>${r.void.reason ? ` · ${T('rc_void_reason')}: ${esc(r.void.reason)}` : ''}</p>` : ''}
      ${owner ? `<section class="rc__owner">
        <div><small>${T('rc_issued_by')}</small><b>${by}</b></div>
        <div><small>${T('rc_ordered')}</small><b dir="ltr">${fDate(r.orderedAt)} ${fTime(r.orderedAt)}</b></div>
        ${r.deliveredAt ? `<div><small>${T('rc_delivered')}</small><b dir="ltr">${fDate(r.deliveredAt)} ${fTime(r.deliveredAt)}</b></div>` : ''}
        ${r.internalNote ? `<div class="rc__wide"><small>${T('rc_internal')}</small><b>${esc(r.internalNote)}</b></div>` : ''}</section>` : ''}
      <footer class="rc__foot">
        ${b.note && !owner ? `<p class="rc__thanks">${esc(b.note)}</p>` : ''}
        <div class="rc__sign"><span>${owner ? T('rc_sig_customer') : T('rc_sig_owner')}</span></div>
      </footer>
    </article>`;
  }

  /* ======================================================================= */
  /* Small dialogs: take payment, void                                         */
  /* ======================================================================= */
  function modal(title) {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="modal__panel rcdlg" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button type="button" class="modal__x" aria-label="${T('close')}">×</button><h3>${esc(title)}</h3><div class="rcdlg__body"></div></div>`;
    document.body.appendChild(m); document.body.classList.add('modal-open');
    const close = () => { m.remove(); if (!document.querySelector('.modal')) document.body.classList.remove('modal-open'); };
    m.addEventListener('mousedown', (e) => { m._down = e.target === m; });
    m.addEventListener('click', (e) => { if ((e.target === m && m._down) || e.target.closest('.modal__x')) close(); });
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return { body: m.querySelector('.rcdlg__body'), close };
  }
  const errText = (ex) => T('err_' + ((ex && ex.code) || 'generic'));
  const linkRow = (r) => `<div class="btn-row"><a class="btn btn--gold" target="_blank" rel="opener" href="${url(r.no, 'customer')}">${T('rc_open_customer')}</a>${HW.api.ownerOk() ? `<a class="btn btn--ghost" target="_blank" rel="opener" href="${url(r.no, 'owner')}">${T('rc_open_owner')}</a>` : ''}</div>`;

  /* The lines of an order as they will appear on the receipt (items + approved extras). */
  function orderLines(j) {
    const nm = (id) => { const p = HW.findProduct(id); return p ? HW.L(p.name) : id; };
    const out = j.items.map((i) => ({ t: nm(i.pid) + (i.qty > 1 ? ` × ${i.qty}` : ''), a: Number(i.price) || 0 }));
    (j.approvals || []).filter((a) => a.status === 'approved').forEach((a) => out.push({ t: a.title, a: Number(a.price) || 0 }));
    return out;
  }
  function payDialog(j, done) {
    const { body, close } = modal(T('rc_dialog_title'));
    const lines = orderLines(j), subtotal = lines.reduce((t, l) => t + l.a, 0);
    body.innerHTML = `<p class="muted small"><b dir="ltr">${esc(j.id)}</b> · ${esc(j.customer.name)} · ${esc(HW.carName(j.car, HW.lang))}</p>
      <ul class="qlist">${lines.map((l) => `<li><span>${esc(l.t)}</span><span>${money(l.a)}</span></li>`).join('')}</ul>
      <div class="field"><label for="rcM">${T('rc_method')}</label><select id="rcM">${PAY.map((m) => `<option value="${m}" ${j.payment === m ? 'selected' : ''}>${mName(m)}</option>`).join('')}</select></div>
      <div class="field"><label for="rcD">${T('rc_discount_lbl')}</label><input id="rcD" type="number" min="0" step="0.5" value="0" dir="ltr" inputmode="decimal"></div>
      <div class="field"><label for="rcN">${T('rc_note_lbl')}</label><input id="rcN" maxlength="200"></div>
      <div class="grand sum"><span>${T('rc_collect')}</span><b id="rcT" dir="ltr">${money(subtotal)}</b></div>
      <p class="err" id="rcE" role="alert"></p>
      <div class="btn-row"><button type="button" class="btn btn--gold" id="rcGo">${T('rc_issue_btn')}</button></div>`;
    const disc = () => Math.min(subtotal, Math.max(0, Number(String(body.querySelector('#rcD').value).replace(',', '.')) || 0));
    body.querySelector('#rcD').oninput = () => { body.querySelector('#rcT').textContent = money(subtotal - disc()); };
    body.querySelector('#rcGo').onclick = async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try {
        const r = await HW.api.issueReceipt(j.id, { method: body.querySelector('#rcM').value, discount: disc(), note: body.querySelector('#rcN').value.trim() });
        body.innerHTML = `<p class="rcdlg__ok"><b>${T('rc_issued_ok')}</b> · <span dir="ltr">${esc(r.no)}</span> · ${money(r.total)}</p>${linkRow(r)}<div class="btn-row"><button type="button" class="btn btn--ghost" id="rcDone">${T('rc_done')}</button></div>`;
        body.querySelector('#rcDone').onclick = close;
        if (done) done(r);
      } catch (ex) { btn.disabled = false; body.querySelector('#rcE').textContent = errText(ex); }
    };
    body.querySelector('#rcD').focus();
  }
  function voidDialog(r, done) {
    const { body, close } = modal(T('rc_void_title'));
    body.innerHTML = `<p class="muted"><b dir="ltr">${esc(r.no)}</b> · ${esc(r.customer.name)} · ${money(r.total)}</p><p class="muted small">${T('rc_void_p')}</p>
      <div class="field"><label for="rcR">${T('rc_void_reason_lbl')}</label><input id="rcR" maxlength="200"></div><p class="err" id="rcE" role="alert"></p>
      <div class="btn-row"><button type="button" class="btn btn--gold danger-solid" id="rcGo">${T('rc_void_confirm')}</button></div>`;
    body.querySelector('#rcGo').onclick = async (e) => {
      const reason = body.querySelector('#rcR').value.trim();
      if (!reason) { body.querySelector('#rcE').textContent = T('rc_void_need'); return; }
      e.currentTarget.disabled = true;
      try { await HW.api.voidReceipt(r.no, reason); close(); if (done) done(); } catch (ex) { e.currentTarget.disabled = false; body.querySelector('#rcE').textContent = errText(ex); }
    };
    body.querySelector('#rcR').focus();
  }

  /* ======================================================================= */
  /* Sales report: daily / weekly / monthly / yearly                           */
  /* ======================================================================= */
  const PERIODS = ['daily', 'weekly', 'monthly', 'yearly'];
  /* The week starts on Sunday. `anchor` is any day inside the period. */
  function bounds(period, anchor) {
    const a = new Date(anchor); a.setHours(0, 0, 0, 0);
    if (period === 'daily') return { from: a, to: addDays(a, 1) };
    if (period === 'weekly') { const f = addDays(a, -a.getDay()); return { from: f, to: addDays(f, 7) }; }
    if (period === 'monthly') return { from: new Date(a.getFullYear(), a.getMonth(), 1), to: new Date(a.getFullYear(), a.getMonth() + 1, 1) };
    return { from: new Date(a.getFullYear(), 0, 1), to: new Date(a.getFullYear() + 1, 0, 1) };
  }
  function shift(period, anchor, dir) {
    const a = new Date(anchor);
    if (period === 'daily') return addDays(a, dir);
    if (period === 'weekly') return addDays(a, 7 * dir);
    if (period === 'monthly') return new Date(a.getFullYear(), a.getMonth() + dir, 1);
    return new Date(a.getFullYear() + dir, 0, 1);
  }
  function label(period, anchor) {
    const { from, to } = bounds(period, anchor), last = addDays(to, -1);
    if (period === 'daily') return `${from.toLocaleDateString(loc(), { weekday: 'long' })} ${fDate(from)}`;
    if (period === 'weekly') return `${fDate(from)} – ${fDate(last)}`;
    if (period === 'monthly') return from.toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
    return String(from.getFullYear());
  }
  const sum = (a, f) => Math.round(a.reduce((s, x) => s + f(x), 0) * 1000) / 1000;

  function buildReport(receipts, period, anchor) {
    const { from, to } = bounds(period, anchor);
    const inR = (r) => { const t = new Date(r.issuedAt); return t >= from && t < to; };
    const list = receipts.filter(inR).sort((a, b) => new Date(a.issuedAt) - new Date(b.issuedAt));
    const ok = list.filter((r) => !r.void), voided = list.filter((r) => r.void);
    const total = sum(ok, (r) => r.total);
    const methods = PAY.map((m) => { const x = ok.filter((r) => r.method === m); return { key: m, n: x.length, total: sum(x, (r) => r.total) }; }).filter((x) => x.n);
    /* weekly / monthly: one line per day. yearly: one line per month. daily: none. */
    let buckets = [];
    if (period === 'weekly' || period === 'monthly') {
      for (let d = new Date(from); d < to; d = addDays(d, 1)) { const k = dayKey(d), x = ok.filter((r) => dayKey(r.issuedAt) === k); buckets.push({ key: k, label: `${d.toLocaleDateString(loc(), { weekday: 'short' })} ${fDate(d)}`, n: x.length, total: sum(x, (r) => r.total) }); }
    } else if (period === 'yearly') {
      for (let m = 0; m < 12; m++) { const x = ok.filter((r) => new Date(r.issuedAt).getMonth() === m); buckets.push({ key: String(m + 1), label: new Date(from.getFullYear(), m, 1).toLocaleDateString(loc(), { month: 'long' }), n: x.length, total: sum(x, (r) => r.total) }); }
    }
    const byPhone = new Map();
    ok.forEach((r) => { const k = r.customer.phone || r.customer.name; if (!byPhone.has(k)) byPhone.set(k, { name: r.customer.name, phone: r.customer.phone, receipts: [] }); const c = byPhone.get(k); c.receipts.push(r); c.name = r.customer.name; });
    const customers = [...byPhone.values()].map((c) => ({ ...c, n: c.receipts.length, total: sum(c.receipts, (r) => r.total) }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), HW.lang === 'ar' ? 'ar' : 'en', { sensitivity: 'base' }));
    return {
      period, anchor: new Date(anchor), from, to, last: addDays(to, -1), label: label(period, anchor), receipts: ok, voided, count: ok.length, total,
      gross: sum(ok, (r) => r.subtotal), discounts: sum(ok, (r) => r.discount), avg: ok.length ? total / ok.length : 0, methods, buckets, customers
    };
  }

  /* One CSV: summary, breakdown, then every customer with their receipts and a total after each customer, then the grand total. */
  const svcText = (r) => r.lines.map((l) => pick(l) + (l.qty > 1 ? ` x${l.qty}` : '')).join(' + ');
  function reportRows(rep) {
    const A = kd, W = 11, pad = (row) => row.concat(Array(Math.max(0, W - row.length)).fill(''));
    const rows = [];
    const add = (...r) => rows.push(pad(r));
    const blank = () => rows.push(Array(W).fill(''));
    const biz0 = biz();
    add(`${biz0.name} – ${T('rc_r_title')}`); blank();
    add(T('rc_r_period'), T('rc_p_' + rep.period)); add(T('rc_r_from'), fDate(rep.from)); add(T('rc_r_to'), fDate(rep.last)); add(T('rc_r_generated'), `${fDate(new Date())} ${fTime(new Date())}`); blank();
    add(T('rc_r_summary').toUpperCase());
    add(T('rc_count'), rep.count); add(T('rc_r_gross') + ` (${T('kd')})`, A(rep.gross)); add(T('rc_discounts') + ` (${T('kd')})`, A(rep.discounts));
    add(T('rc_total_sales') + ` (${T('kd')})`, A(rep.total)); add(T('rc_avg') + ` (${T('kd')})`, A(rep.avg)); add(T('rc_voided_n'), rep.voided.length); blank();
    add(T('rc_by_method').toUpperCase()); add(T('rc_method'), T('rc_count'), `${T('rc_total')} (${T('kd')})`);
    rep.methods.forEach((m) => add(mName(m.key), m.n, A(m.total))); blank();
    if (rep.buckets.length) {
      add((rep.period === 'yearly' ? T('rc_by_month') : T('rc_by_day')).toUpperCase()); add(T('rc_date'), T('rc_count'), `${T('rc_total')} (${T('kd')})`);
      rep.buckets.forEach((b) => add(b.label, b.n, A(b.total))); blank();
    }
    add(T('rc_r_cust_section').toUpperCase());
    add(T('rc_customer'), T('rc_phone'), T('rc_no'), T('rc_date'), T('rc_time'), T('rc_car'), T('rc_services'), T('rc_method'), `${T('rc_subtotal')} (${T('kd')})`, `${T('rc_discount')} (${T('kd')})`, `${T('rc_total')} (${T('kd')})`);
    rep.customers.forEach((c) => {
      c.receipts.forEach((r) => add(c.name, phoneTxt(c.phone), r.no, fDate(r.issuedAt), fTime(r.issuedAt), pick(r.car), svcText(r), mName(r.method), A(r.subtotal), A(r.discount), A(r.total)));
      add(`${T('rc_r_cust_total')}: ${c.name}`, '', `${c.n} ${T('rc_r_receipts_word')}`, '', '', '', '', '', A(sum(c.receipts, (r) => r.subtotal)), A(sum(c.receipts, (r) => r.discount)), A(c.total));
      blank();
    });
    add(T('rc_r_grand'), '', `${rep.count} ${T('rc_r_receipts_word')}`, '', '', '', '', '', A(rep.gross), A(rep.discounts), A(rep.total));
    if (rep.voided.length) {
      blank(); add(T('rc_r_voided').toUpperCase()); add(T('rc_customer'), T('rc_phone'), T('rc_no'), T('rc_date'), T('rc_time'), '', '', T('rc_r_reason'), '', '', `${T('rc_total')} (${T('kd')})`);
      rep.voided.forEach((r) => add(r.customer.name, phoneTxt(r.customer.phone), r.no, fDate(r.issuedAt), fTime(r.issuedAt), '', '', r.void.reason, '', '', A(r.total)));
    }
    return rows;
  }
  /* Text that a spreadsheet could read as a formula is shown as plain text instead. */
  const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const toCsv = (rows) => '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  function reportFile(rep) {
    const key = { daily: dayKey(rep.from), weekly: dayKey(rep.from), monthly: `${rep.from.getFullYear()}-${p2(rep.from.getMonth() + 1)}`, yearly: String(rep.from.getFullYear()) }[rep.period];
    return `heroworks-sales-${rep.period}-${key}.csv`;
  }
  function downloadReport(rep) {
    const blob = new Blob([toCsv(reportRows(rep))], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = reportFile(rep); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return reportFile(rep);
  }

  HW.receipts = { PERIODS, receiptHtml, payDialog, voidDialog, url, bounds, shift, label, buildReport, reportRows, toCsv, reportFile, downloadReport, mName, kd, money, fDate, fTime, phoneTxt, modal };
})();
