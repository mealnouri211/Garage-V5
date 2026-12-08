/* receipt.html: shows one receipt on paper (A4 or 80 mm thermal) with Print / Save as PDF.
   ?no=HW-2026-0001&copy=customer|owner. The owner copy is only shown to a signed-in owner; a customer can open only their own receipt. */
(() => {
  'use strict';
  const HW = window.HW, T = (k) => HW.t(k);
  const q = new URLSearchParams(location.search), no = q.get('no');
  let copy = q.get('copy') === 'owner' ? 'owner' : 'customer', r = null;
  const fmtKey = 'hw_rc_format';
  let fmt = (() => { try { return localStorage.getItem(fmtKey) === 'thermal' ? 'thermal' : 'a4'; } catch { return 'a4'; } })();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function pageSize() {
    let st = document.getElementById('rcPageSize');
    if (!st) { st = document.createElement('style'); st.id = 'rcPageSize'; document.head.appendChild(st); }
    st.textContent = fmt === 'thermal' ? '@page{size:80mm auto;margin:3mm}' : '@page{size:A4;margin:12mm}';
  }
  function paint() {
    const root = document.getElementById('rcRoot');
    document.documentElement.dataset.theme = 'light';
    if (!r) {
      root.innerHTML = `<div class="rcmsg"><p>${T('rc_not_found')}</p><a class="btn btn--gold" href="${HW.user ? 'account.html' : 'login.html?next=' + encodeURIComponent('receipt.html' + location.search)}">${T(HW.user ? 'nav_track' : 'sign_in')}</a></div>`;
      return;
    }
    if (copy === 'owner' && !HW.api.ownerOk()) copy = 'customer';
    const owner = HW.api.ownerOk(), staff = HW.api.staffOk();
    const wa = staff ? `https://wa.me/${r.customer.phone}?text=${encodeURIComponent(T('rc_wa_msg').replace('{n}', r.customer.name).replace('{no}', r.no).replace('{t}', HW.receipts.money(r.total)))}` : '';
    document.title = `${r.no} · ${r.customer.name}`;
    root.innerHTML = `<div class="rcbar">
        <div class="grp"><button class="btn btn--ghost" data-act="back">${T('rc_back')}</button>
          ${owner ? `<button class="btn ${copy === 'customer' ? 'btn--gold' : 'btn--ghost'}" data-copy="customer">${T('rc_copy_customer')}</button><button class="btn ${copy === 'owner' ? 'btn--gold' : 'btn--ghost'}" data-copy="owner">${T('rc_copy_owner')}</button>` : ''}</div>
        <div class="grp"><button class="btn ${fmt === 'a4' ? 'btn--gold' : 'btn--ghost'}" data-fmt="a4">${T('rc_fmt_a4')}</button><button class="btn ${fmt === 'thermal' ? 'btn--gold' : 'btn--ghost'}" data-fmt="thermal">${T('rc_fmt_80')}</button>
          <button class="lang-btn" data-act="lang">${HW.lang === 'ar' ? 'EN' : 'عربي'}</button>
          ${wa ? `<a class="btn btn--ghost" target="_blank" rel="noopener" href="${esc(wa)}">${T('rc_whatsapp')}</a>` : ''}
          <button class="btn btn--gold" data-act="print">${T('rc_print')}</button></div></div>
      <div class="paper paper--${fmt}">${HW.receipts.receiptHtml(r, copy)}</div>`;
    pageSize();
  }
  async function render() {
    r = no ? await HW.api.getReceipt(no) : null;
    paint();
  }
  document.addEventListener('click', (e) => {
    const t = e.target;
    const c = t.closest('[data-copy]'); if (c) { copy = c.dataset.copy; paint(); return; }
    const f = t.closest('[data-fmt]'); if (f) { fmt = f.dataset.fmt; try { localStorage.setItem(fmtKey, fmt); } catch { /* optional */ } paint(); return; }
    const a = t.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'print') window.print();
    else if (a.dataset.act === 'lang') HW.toggleLang();
    else if (a.dataset.act === 'back') { if (history.length > 1) history.back(); else location.href = HW.api.staffOk() ? 'admin.html' : 'account.html'; }
  });
  HW.bootBare(render);
})();
