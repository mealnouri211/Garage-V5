/* Owner back office: "Sales & receipts" tab. Receipts register for a day / week / month / year, totals, and the one sales-report CSV.
   Registered through HW.adminTabs (see js/admin.js). Receipts are issued from an order (Orders > order > Payment) or from the workshop board. */
(() => {
  'use strict';
  const HW = window.HW, RC = HW.receipts;
  const T = (k) => HW.t(k);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ctx = () => HW.adminCtx;
  const R = { period: 'monthly', anchor: new Date(), q: '' };
  const dateVal = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const tile = (value, label) => `<div class="kpi"><b>${value}</b><small>${label}</small></div>`;
  const bars = (rows) => {
    const max = Math.max(0.001, ...rows.map((r) => r.v));
    return `<ul class="hbars hbars--scroll">${rows.map((r) => `<li title="${esc(r.label)}: ${RC.money(r.v)}"><span class="hbars__l">${esc(r.label)}</span><span class="hbars__t"><i style="width:${r.v > 0 ? Math.max(2, (r.v / max) * 100) : 0}%"></i></span><span class="hbars__v">${RC.kd(r.v)}${r.n ? ` <small>· ${r.n}</small>` : ''}</span></li>`).join('')}</ul>`;
  };
  const report = () => RC.buildReport(ctx().S.receipts || [], R.period, R.anchor);

  function salesHtml() {
    const rep = report(), q = R.q.trim().toLowerCase(), ar = HW.lang === 'ar';
    const list = [...rep.receipts, ...rep.voided].sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt))
      .filter((r) => !q || `${r.no} ${r.customer.name} ${r.customer.phone} ${r.jobId}`.toLowerCase().includes(q));
    const row = (r) => `<tr class="${r.void ? 'is-void' : ''}"><td dir="ltr"><b>${esc(r.no)}</b></td><td dir="ltr">${RC.fDate(r.issuedAt)} ${RC.fTime(r.issuedAt)}</td><td>${esc(r.customer.name)}<br><small class="muted" dir="ltr">${esc(RC.phoneTxt(r.customer.phone))}</small></td>
      <td>${esc(HW.lang === 'ar' ? r.car.ar : r.car.en)}</td><td>${RC.mName(r.method)}</td><td class="num">${r.void ? `<span class="pill pill--warn">${T('rc_void')}</span> ` : ''}${RC.money(r.total)}${r.discount > 0 ? `<br><small class="muted">− ${RC.kd(r.discount)}</small>` : ''}</td>
      <td class="rcact"><a class="chipbtn" target="_blank" rel="opener" href="${RC.url(r.no, 'customer')}">${T('rc_copy_customer')}</a><a class="chipbtn" target="_blank" rel="opener" href="${RC.url(r.no, 'owner')}">${T('rc_copy_owner')}</a>${r.void ? '' : `<button class="chipbtn danger" data-act="rc-void" data-no="${esc(r.no)}">${T('rc_void_btn')}</button>`}</td></tr>`;
    return `
      <div class="toolbar rcbar2">
        <div class="chips range">${RC.PERIODS.map((p) => `<button class="chip ${R.period === p ? 'active' : ''}" data-act="rc-period" data-v="${p}">${T('rc_p_' + p)}</button>`).join('')}</div>
        <div class="rcnav"><button class="btn btn--ghost" data-act="rc-prev" aria-label="‹">${ar ? '›' : '‹'}</button><b class="rcnav__l">${esc(rep.label)}</b><button class="btn btn--ghost" data-act="rc-next" aria-label="›">${ar ? '‹' : '›'}</button>
          <button class="btn btn--ghost" data-act="rc-now">${T('rc_current')}</button><input type="date" id="rcDate" value="${dateVal(R.anchor)}" aria-label="${T('rc_date')}"></div>
      </div>
      <div class="kpis">${tile(RC.money(rep.total), T('rc_total_sales'))}${tile(rep.count, T('rc_count'))}${tile(RC.money(rep.avg), T('rc_avg'))}${tile(RC.money(rep.discounts), T('rc_discounts'))}</div>
      <div class="panel rcexport"><div><b>${T('rc_csv')}</b><p class="muted small">${T('rc_csv_hint')}</p></div><button class="btn btn--gold" data-act="rc-csv">${T('rc_csv')}</button></div>
      <div class="grid2f">
        ${rep.buckets.length ? `<section class="panel"><h3>${T(R.period === 'yearly' ? 'rc_by_month' : 'rc_by_day')}</h3>${bars(rep.buckets.map((b) => ({ label: b.label, v: b.total, n: b.n })))}</section>` : ''}
        <section class="panel"><h3>${T('rc_by_method')}</h3>${rep.methods.length ? bars(rep.methods.map((m) => ({ label: RC.mName(m.key), v: m.total, n: m.n }))) : `<p class="muted">${T('rc_empty')}</p>`}</section>
      </div>
      <h3 class="sched__h">${T('rc_register')} <span class="sched__n">${rep.count + rep.voided.length}</span></h3>
      <div class="toolbar"><input type="search" id="rcQ" placeholder="${T('rc_search')}" value="${esc(R.q)}"></div>
      <div class="tablewrap tablewrap--tall"><table class="otable rctable"><thead><tr><th>${T('rc_no')}</th><th>${T('rc_date')}</th><th>${T('rc_customer')}</th><th>${T('rc_car')}</th><th>${T('rc_method')}</th><th>${T('rc_total')}</th><th>${T('rc_actions')}</th></tr></thead><tbody>
        ${list.map(row).join('') || `<tr><td colspan="7" class="muted center">${T('rc_empty')}</td></tr>`}</tbody></table></div>`;
  }

  function salesAct(kind, a) {
    const P = ctx().paint;
    switch (kind) {
      case 'rc-period': R.period = a.dataset.v; P(); return true;
      case 'rc-prev': R.anchor = RC.shift(R.period, R.anchor, -1); P(); return true;
      case 'rc-next': R.anchor = RC.shift(R.period, R.anchor, 1); P(); return true;
      case 'rc-now': R.anchor = new Date(); P(); return true;
      case 'rc-csv': { const name = RC.downloadReport(report()); HW.toast(`${T('saved')} · ${name}`); return true; }
      default: return false;
    }
  }
  const salesInput = (e) => { if (e.target.id === 'rcQ') { R.q = e.target.value; ctx().paint(); return true; } return false; };
  const salesChange = (e) => { if (e.target.id === 'rcDate' && e.target.value) { R.anchor = new Date(`${e.target.value}T12:00:00`); ctx().paint(); return true; } return false; };

  HW.adminTabs.push({ key: 'sales', pos: 'orders', label: 'a_t_sales', title: 'a_t_sales', html: salesHtml, act: salesAct, input: salesInput, change: salesChange, keep: ['rcQ'] });
})();
