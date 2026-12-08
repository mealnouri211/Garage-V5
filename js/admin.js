/* Owner back office (admin.html): overview, bookings, schedule (pending requests, add / edit / move / cancel / delete), customers, inquiries, products & categories, home page (hero), publish, settings.
   There is no separate owner login page: the owner types the owner username + password into the normal sign-in form (login.js) and lands here.
   Anyone who opens this page without an owner session is sent to login.html. DEMO-LEVEL SECURITY: data lives in this browser. */
(() => {
  const HW = window.HW;
  /* If only some of the updated files were copied, say which one is old instead of showing an empty page. */
  const old = [];
  if (!HW.bootBare || !HW.toggleLang) old.push('js/common.js');
  if (!HW.api || !HW.api.approveJob || !HW.api.updateJob || !HW.api.issueReceipt) old.push('js/store.js');
  if (!HW.I18N || !HW.I18N.en.a_requests || !HW.I18N.en.a_t_catalog || !HW.I18N.en.rc_receipt) old.push('js/i18n-v2.js');
  if (!HW.content || !HW.media) old.push('js/content.js');
  if (!HW.adminTabs) old.push('js/admin-catalog.js');
  else if (!HW.adminTabs.some((x) => x.key === 'sales') || !HW.receipts) old.push('js/receipts.js and js/admin-sales.js');
  if (old.length) { document.body.innerHTML = '<div style="padding:2rem;font:16px/1.7 sans-serif;color:#eee;direction:ltr"><b>Some files are out of date. Replace these with the new versions, then reload (Ctrl+Shift+R):</b><br>' + old.join('<br>') + '</div>'; return; }
  const S = { tab: 'overview', range: '30', jobs: [], leads: [], users: [], receipts: [], owner: null, q: '', fStatus: '', fPaid: '', from: '', to: '', open: null, cust: null, seen: null, quiet: false, err: '', sub: 'appts' };
  let layer = null, ready = false;
  HW.adminCtx = { S, paint: () => paint(), refresh: async () => { await load(); paint(); } };
  const ALL_STATUS = [...HW.STAGES, 'cancelled'];
  const PAY = ['knet', 'apple', 'deema', 'taly', 'cash'];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const err = (ex) => HW.toast(HW.t('err_' + ((ex && ex.code) || 'generic')));
  const pname = (i) => { const p = HW.findProduct(i.pid); return p ? HW.L(p.name) : i.pid; };
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const live = (j) => j.status !== 'cancelled';
  const firm = (j) => live(j) && j.status !== 'pending'; // pending requests are not counted as business until approved
  const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const startOfDay = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const payName = (m) => HW.t('pay_' + (PAY.includes(m) ? m : 'cash') + '_v');
  const carTxt = (c) => esc(HW.carName(c, HW.lang));
  const stChip = (s) => `<span class="status status--${s}">${HW.t('st_' + s)}</span>`;
  const when = (d) => (d ? HW.fmtWhen(d) : '–');

  async function load() {
    S.jobs = await HW.api.listJobs({ all: true }); S.leads = await HW.api.listLeads(); S.users = await HW.api.listUsers(); S.owner = await HW.api.ownerInfo(); S.receipts = await HW.api.listReceipts();
  }

  /* ---------- receipts (js/receipts.js, js/admin-sales.js) ---------- */
  const rcOf = (j) => S.receipts.find((r) => r.jobId === j.id && !r.void) || null;
  const paidAmt = (j) => { const r = rcOf(j); return r ? r.total : j.total; };

  /* ---------- overview ---------- */
  const inRange = (j) => {
    if (S.range === 'all') return true;
    const from = S.range === 'today' ? startOfDay() : new Date(Date.now() - Number(S.range) * 86400000);
    return new Date(j.createdAt) >= from;
  };
  const tile = (value, label, cls = '') => `<div class="kpi ${cls}"><b>${value}</b><small>${label}</small></div>`;

  function barList(rows, fmt) { // single series, one hue: horizontal bars with the value written at the end
    const max = Math.max(1, ...rows.map((r) => r.v));
    return `<ul class="hbars">${rows.map((r) => `<li title="${esc(r.label)}: ${fmt(r.v)}"><span class="hbars__l">${esc(r.label)}</span><span class="hbars__t"><i style="width:${Math.max(2, (r.v / max) * 100)}%"></i></span><span class="hbars__v">${fmt(r.v)}</span></li>`).join('')}</ul>`;
  }

  function overviewHtml() {
    const rs = S.jobs.filter((j) => firm(j) && inRange(j));
    const booked = sum(rs, (j) => j.total), collected = sum(rs.filter((j) => j.paid), paidAmt);
    const outstanding = sum(S.jobs.filter((j) => ['ready', 'delivered'].includes(j.status) && !j.paid), (j) => j.total);
    const newLeads = S.leads.filter((l) => l.status === 'new').length;
    const attention = [];
    S.jobs.filter((j) => j.status === 'pending').forEach((j) => attention.push({ j, t: HW.t('a_att_request') }));
    S.jobs.filter((j) => j.status === 'ready' && !j.paid).forEach((j) => attention.push({ j, t: HW.t('a_att_ready_unpaid') }));
    S.jobs.filter((j) => j.status === 'delivered' && !j.paid).forEach((j) => attention.push({ j, t: HW.t('a_att_unpaid') }));
    S.jobs.filter((j) => j.approvals.some((a) => a.status === 'pending')).forEach((j) => attention.push({ j, t: HW.t('a_att_approval') }));
    S.jobs.filter((j) => j.status === 'in_progress' && new Date(j.etaAt) < new Date()).forEach((j) => attention.push({ j, t: HW.t('a_att_late') }));
    /* last 14 days */
    const days = Array.from({ length: 14 }, (_, i) => { const d = startOfDay(new Date(Date.now() - (13 - i) * 86400000)); return { d, n: S.jobs.filter((j) => firm(j) && dayKey(j.createdAt) === dayKey(d)).length }; });
    const dmax = Math.max(1, ...days.map((x) => x.n));
    /* top services + payment split */
    const counts = {}; rs.forEach((j) => j.items.forEach((i) => { counts[pname(i)] = (counts[pname(i)] || 0) + i.qty; }));
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, v]) => ({ label, v }));
    const pays = PAY.map((m) => ({ label: payName(m), v: sum(rs.filter((j) => j.payment === m), (j) => j.total) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const today = S.jobs.filter((j) => live(j) && dayKey(j.startFrom) === dayKey(new Date()) && HW.ACTIVE.includes(j.status)).sort((a, b) => new Date(a.startFrom) - new Date(b.startFrom));
    return `
      <div class="chips range">${[['today', 'a_r_today'], ['7', 'a_r_7'], ['30', 'a_r_30'], ['all', 'a_r_all']].map(([k, l]) => `<button class="chip ${S.range === k ? 'active' : ''}" data-range="${k}">${HW.t(l)}</button>`).join('')}</div></div>
      <div class="kpis">
        ${tile(rs.length, HW.t('a_orders'))}${tile(HW.money(booked), HW.t('a_booked'))}${tile(HW.money(collected), HW.t('a_collected'), 'ok')}
        ${tile(HW.money(outstanding), HW.t('a_outstanding'), outstanding ? 'warn' : '')}${tile(newLeads, HW.t('stat_leads'), newLeads ? 'warn' : '')}
      </div>
      <div class="grid2">
        <section class="panel"><h3>${HW.t('a_attention')}</h3>
          ${attention.length ? `<ul class="att">${attention.map((a) => `<li data-open="${a.j.id}"><b dir="ltr">${a.j.id}</b> ${esc(a.j.customer.name)} · ${carTxt(a.j.car)}<span class="muted">${a.t}</span></li>`).join('')}</ul>` : `<p class="muted">${HW.t('a_all_good')}</p>`}
          ${newLeads ? `<button class="linklike" data-tab="leads">${newLeads} ${HW.t('stat_leads')} ›</button>` : ''}
        </section>
        <section class="panel"><h3>${HW.t('a_today')}</h3>
          ${today.length ? `<ul class="att">${today.map((j) => `<li data-open="${j.id}"><b>${HW.fmtTime(j.startFrom)}</b> ${carTxt(j.car)} · ${esc(j.customer.name)}${stChip(j.status)}</li>`).join('')}</ul>` : `<p class="muted">${HW.t('a_none_today')}</p>`}
        </section>
      </div>
      <section class="panel"><h3>${HW.t('a_per_day')}</h3>
        <div class="vbars" dir="ltr" role="img" aria-label="${HW.t('a_per_day')}">${days.map((x) => `<div class="vbars__c" title="${HW.fmtDay(x.d)}: ${x.n}"><span class="vbars__n">${x.n || ''}</span><i style="height:${x.n ? Math.max(4, (x.n / dmax) * 100) : 2}%"></i><small>${x.d.getDate()}</small></div>`).join('')}</div>
      </section>
      <div class="grid2">
        <section class="panel"><h3>${HW.t('a_top')}</h3>${top.length ? barList(top, (v) => v) : `<p class="muted">${HW.t('a_no_data')}</p>`}</section>
        <section class="panel"><h3>${HW.t('a_by_pay')}</h3>${pays.length ? barList(pays, (v) => HW.money(v)) : `<p class="muted">${HW.t('a_no_data')}</p>`}</section>
      </div>`;
  }

  /* ---------- orders ---------- */
  function filtered() {
    const q = S.q.trim().toLowerCase();
    return S.jobs.filter((j) => {
      if (S.fStatus && j.status !== S.fStatus) return false;
      if (S.fPaid === 'paid' && !j.paid) return false;
      if (S.fPaid === 'unpaid' && j.paid) return false;
      if (S.from && dayKey(j.createdAt) < S.from) return false;
      if (S.to && dayKey(j.createdAt) > S.to) return false;
      if (!q) return true;
      return `${j.id} ${j.customer.name} ${j.customer.phone} ${HW.carName(j.car, 'en')} ${HW.carName(j.car, 'ar')} ${j.items.map(pname).join(' ')}`.toLowerCase().includes(q);
    }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  function ordersHtml() {
    const list = filtered();
    return `
      <div class="toolbar">
        <input type="search" id="fQ" placeholder="${HW.t('a_search_orders')}" value="${esc(S.q)}">
        <select id="fStatus"><option value="">${HW.t('a_all_status')}</option>${ALL_STATUS.map((s) => `<option value="${s}" ${S.fStatus === s ? 'selected' : ''}>${HW.t('st_' + s)}</option>`).join('')}</select>
        <select id="fPaid"><option value="">${HW.t('a_all_pay')}</option><option value="paid" ${S.fPaid === 'paid' ? 'selected' : ''}>${HW.t('a_paid')}</option><option value="unpaid" ${S.fPaid === 'unpaid' ? 'selected' : ''}>${HW.t('a_unpaid')}</option></select>
        <label class="dt">${HW.t('a_from')}<input type="date" id="fFrom" value="${S.from}"></label><label class="dt">${HW.t('a_to')}<input type="date" id="fTo" value="${S.to}"></label>
      </div>
      <p class="muted small">${list.length} ${HW.t('a_orders')} · ${HW.money(sum(list.filter(firm), (j) => j.total))}</p>
      <div class="tablewrap tablewrap--tall"><table class="otable"><thead><tr><th>${HW.t('a_order')}</th><th>${HW.t('a_created')}</th><th>${HW.t('customer')}</th><th>${HW.t('your_car')}</th><th>${HW.t('service')}</th><th>${HW.t('appointment')}</th><th>${HW.t('status')}</th><th>${HW.t('payment')}</th><th>${HW.t('total')}</th></tr></thead><tbody>
        ${list.map((j) => `<tr data-open="${j.id}" tabindex="0"><td dir="ltr"><b>${j.id}</b></td><td>${HW.fmtDay(j.createdAt)}</td><td>${esc(j.customer.name)}<br><small class="muted" dir="ltr">+${j.customer.phone}</small></td><td>${carTxt(j.car)}</td><td class="otable__svc">${esc(j.items.map(pname).join(' · '))}</td><td>${when(j.startFrom)}</td><td>${stChip(j.status)}</td><td>${payName(j.payment)}<br><span class="pill ${j.paid ? 'pill--ok' : 'pill--warn'}">${HW.t(j.paid ? 'a_paid' : 'a_unpaid')}</span>${rcOf(j) ? `<br><small class="muted" dir="ltr">${esc(rcOf(j).no)}</small>` : ''}</td><td class="num">${HW.money(j.total)}</td></tr>`).join('') || `<tr><td colspan="9" class="muted center">${HW.t('a_no_data')}</td></tr>`}
      </tbody></table></div>`;
  }

  /* ---------- order drawer ---------- */
  function paySection(j) {
    const rc = rcOf(j), RCm = HW.receipts, old = S.receipts.filter((r) => r.jobId === j.id && r.void);
    const voided = old.length ? `<p class="small muted">${HW.t('rc_voided_n')}: ${old.map((r) => `<span dir="ltr">${esc(r.no)}</span>`).join('، ')}</p>` : '';
    if (rc) return `<p><span class="pill pill--ok">${HW.t('a_paid')}</span> <b dir="ltr">${esc(rc.no)}</b> · ${RCm.money(rc.total)} · ${RCm.mName(rc.method)} · <span dir="ltr">${RCm.fDate(rc.issuedAt)}</span></p>
      <div class="btn-row"><a class="btn btn--gold" target="_blank" rel="opener" href="${RCm.url(rc.no, 'customer')}">${HW.t('rc_open_customer')}</a><a class="btn btn--ghost" target="_blank" rel="opener" href="${RCm.url(rc.no, 'owner')}">${HW.t('rc_open_owner')}</a><button class="btn btn--ghost danger" data-act="rc-void" data-no="${esc(rc.no)}">${HW.t('rc_void_btn')}</button></div>${voided}`;
    return `<p><span class="pill pill--warn">${HW.t('a_unpaid')}</span> ${payName(j.payment)} · ${HW.t('rc_none_yet')}</p>
      ${j.status !== 'cancelled' ? `<div class="btn-row"><button class="btn btn--gold" data-act="rc-pay">${HW.t('rc_take_pay')}</button></div>` : ''}
      ${['deema', 'taly'].includes(j.payment) ? `<a class="linklike" target="_blank" rel="noopener" href="https://wa.me/${j.customer.phone}?text=${encodeURIComponent((j.lang === 'en' ? 'Your payment link for order ' : 'رابط الدفع لطلبك ') + j.id + ': ')}">${HW.t('a_send_link')}</a>` : ''}${voided}`;
  }
  function drawerHtml(j) {
    const pr = HW.jobProgress(j);
    return `<div class="drawer-back" data-close></div>
    <aside class="drawer" role="dialog" aria-label="${j.id}">
      <header><div><small class="muted" dir="ltr">${j.id}</small><h3>${carTxt(j.car)}</h3></div><div class="btn-row">${stChip(j.status)}<button class="modal__x static" data-close aria-label="${HW.t('close')}">×</button></div></header>
      <div class="drawer__body" data-job="${j.id}">
        <section><h4>${HW.t('customer')}</h4>
          <p><b>${esc(j.customer.name)}</b> · <a dir="ltr" href="tel:+${j.customer.phone}">+${j.customer.phone}</a></p>
          <div class="btn-row"><a class="btn btn--ghost" target="_blank" rel="noopener" href="https://wa.me/${j.customer.phone}">WhatsApp</a><a class="btn btn--ghost" href="tel:+${j.customer.phone}">${HW.t('call_us')}</a><button class="btn btn--ghost" data-act="cust" data-phone="${j.customer.phone}">${HW.t('a_customer_page')}</button></div>
          ${j.notes ? `<p class="muted"><b>${HW.t('f_notes')}:</b> ${esc(j.notes)}</p>` : ''}</section>
        <section><h4>${HW.t('service')}</h4>
          <ul class="qlist">${j.items.map((i) => `<li><span>${esc(pname(i))}${i.qty > 1 ? ' × ' + i.qty : ''}</span><span>${HW.money(i.price)}</span></li>`).join('')}</ul>
          ${j.approvals.map((a) => `<p class="small muted">${esc(a.title)} · ${HW.money(a.price)} · <b>${HW.t(a.status === 'pending' ? 'awaiting' : a.status)}</b></p>`).join('')}
          <div class="grand sum"><span>${HW.t('total')}</span><span>${HW.money(j.total)}</span></div></section>
        <section><h4>${HW.t('appointment')}</h4>
          <dl class="facts"><div><dt>${HW.t('appointment')}</dt><dd>${when(j.startFrom)}</dd></div><div><dt>${HW.t('ready_by')}</dt><dd>${pr.eta ? when(pr.eta) : '–'}</dd></div><div><dt>${HW.t('bay')}</dt><dd>${j.bay || '–'}</dd></div><div><dt>${HW.t('progress')}</dt><dd>${pr.pct}%</dd></div></dl>
          ${j.status === 'booked' || j.status === 'pending' ? `<div class="sgroup"><input type="date" id="dDate" min="${dayKey(new Date())}" max="${maxDate()}" value="${j.appointment ? j.appointment.date : dayKey(j.startFrom)}"><select id="dTime" data-cur="${j.appointment ? j.appointment.time : pad2(new Date(j.startFrom).getHours()) + ':00'}"></select><button class="btn btn--gold" data-act="resched">${HW.t('a_move')}</button></div>` : ''}
          <div class="sgroup"><select id="dStatus">${ALL_STATUS.map((s) => `<option value="${s}" ${j.status === s ? 'selected' : ''}>${HW.t('st_' + s)}</option>`).join('')}</select><button class="btn btn--gold" data-act="set-status">${HW.t('a_apply')}</button></div></section>
        <section><h4>${HW.t('payment')}</h4>${paySection(j)}</section>
        <section><h4>${HW.t('a_internal')}</h4><textarea id="dNote" rows="3" placeholder="${HW.t('a_internal_ph')}">${esc(j.internalNote || '')}</textarea><button class="btn btn--ghost" data-act="save-note">${HW.t('save')}</button></section>
        <section><h4>${HW.t('updates')}</h4><ul class="feed feed--sm">${[...j.updates].reverse().map((u) => `<li><time>${HW.fmtWhen(u.at)}</time><div>${u.kind === 'status' ? `${HW.t('feed_status')}: <b>${HW.t('st_' + u.status)}</b>` : esc(u.text || HW.t('feed_eta'))}</div></li>`).join('')}</ul></section>
        ${j.status === 'pending' ? `<div class="btn-row"><button class="btn btn--gold" data-act="approve-drawer">${HW.t('a_approve')}</button><button class="btn btn--ghost danger" data-act="decline-drawer">${HW.t('a_decline')}</button></div>` : ''}
        <div class="btn-row">${j.status !== 'cancelled' && j.status !== 'delivered' ? `<button class="btn btn--ghost" data-act="edit-appt" data-id="${j.id}">${HW.t('a_edit_appt')}</button>` : ''}<button class="btn btn--ghost" data-act="print">${HW.t('a_print')}</button><a class="btn btn--ghost" target="_blank" href="job.html?id=${j.id}">${HW.t('customer_view')}</a>${j.status !== 'cancelled' && j.status !== 'delivered' ? `<button class="btn btn--ghost danger" data-act="cancel-order">${HW.t('cancel_booking')}</button>` : ''}<button class="btn btn--ghost danger" data-act="delete-order">${HW.t('a_delete')}</button></div>
      </div>
    </aside>`;
  }

  function printSheet(j) {
    const el = HW.$('#printSheet'); const pr = HW.jobProgress(j);
    el.innerHTML = `<h1>HeroWorks</h1><p>${HW.CONTACT.phone}</p><hr><h2>${HW.t('a_order')} ${j.id}</h2>
      <p><b>${HW.t('customer')}:</b> ${esc(j.customer.name)} (+${j.customer.phone})</p><p><b>${HW.t('your_car')}:</b> ${carTxt(j.car)}</p>
      <p><b>${HW.t('appointment')}:</b> ${when(j.startFrom)} · <b>${HW.t('ready_by')}:</b> ${pr.eta ? when(pr.eta) : '–'}</p>
      <table>${j.items.map((i) => `<tr><td>${esc(pname(i))}${i.qty > 1 ? ' × ' + i.qty : ''}</td><td style="text-align:end">${HW.money(i.price)}</td></tr>`).join('')}<tr><th>${HW.t('total')}</th><th style="text-align:end">${HW.money(j.total)}</th></tr></table>
      <p><b>${HW.t('payment')}:</b> ${payName(j.payment)} – ${HW.t(j.paid ? 'a_paid' : 'a_unpaid')}</p>${j.notes ? `<p><b>${HW.t('f_notes')}:</b> ${esc(j.notes)}</p>` : ''}${j.internalNote ? `<p><b>${HW.t('a_internal')}:</b> ${esc(j.internalNote)}</p>` : ''}`;
    document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 500);
  }

  /* ---------- schedule ---------- */
  const pendingJobs = () => S.jobs.filter((j) => j.status === 'pending').sort((x, y) => new Date(x.startFrom) - new Date(y.startFrom));
  function requestsHtml() {
    const list = pendingJobs();
    if (!list.length) return `<p class="muted">${HW.t('a_no_requests')}</p>`;
    return `<div class="reqs">${list.map((j) => `<article class="panel req" data-req="${j.id}">
      <header><b dir="ltr">${j.id}</b><time class="muted">${HW.fmtWhen(j.createdAt)}</time><span class="pill pill--warn">${HW.t('st_pending')}</span></header>
      <p><b>${esc(j.customer.name)}</b> · <a dir="ltr" href="tel:+${j.customer.phone}">+${j.customer.phone}</a></p>
      <p>${carTxt(j.car)}</p><p class="muted">${esc(j.items.map(pname).join(' · '))}</p>
      <p><b>${HW.money(j.total)}</b> · ${payName(j.payment)}</p>${j.notes ? `<p class="muted">${esc(j.notes)}</p>` : ''}
      <div class="field"><label>${HW.t('a_requested_for')}</label>
        <div class="sgroup"><input type="date" data-rdate="${j.id}" min="${dayKey(new Date())}" max="${maxDate()}" value="${j.appointment ? j.appointment.date : dayKey(j.startFrom)}"><select data-rtime="${j.id}" data-cur="${j.appointment ? j.appointment.time : pad2(new Date(j.startFrom).getHours()) + ':00'}"></select></div></div>
      <div class="btn-row"><button class="btn btn--gold" data-act="approve" data-id="${j.id}">${HW.t('a_approve')}</button><button class="btn btn--ghost danger" data-act="decline" data-id="${j.id}">${HW.t('a_decline')}</button>
        <button class="btn btn--ghost" data-act="edit-appt" data-id="${j.id}">${HW.t('a_edit')}</button><a class="btn btn--ghost" target="_blank" rel="noopener" href="https://wa.me/${j.customer.phone}">WhatsApp</a></div></article>`).join('')}</div>`;
  }
  function scheduleHtml() {
    const n = pendingJobs().length;
    const head = `<div class="toolbar sched__bar"><div class="tabs2 tabs2--sub"><button class="${S.sub === 'appts' ? 'active' : ''}" data-sub="appts">${HW.t('a_appts')}${n ? ` <em class="dotn">${n}</em>` : ''}</button><button class="${S.sub === 'walkin' ? 'active' : ''}" data-sub="walkin">${HW.t('a_walkin')}</button></div></div>`;
    if (S.sub === 'walkin') return head + `<p class="muted small">${HW.t('a_walkin_p')}</p><div id="walkinHost" class="walkin panel"></div>`;
    const days = Array.from({ length: 14 }, (_, i) => startOfDay(new Date(Date.now() + i * 86400000)));
    return head + (n ? `<h3 class="sched__h">${HW.t('a_requests')} <span class="sched__n">${n}</span></h3>${requestsHtml()}<h3 class="sched__h">${HW.t('a_appts')}</h3>` : '') + `<div class="sched">${days.map((d) => {
      const closed = HW.sched.isClosedDay(d), list = S.jobs.filter((j) => live(j) && dayKey(j.startFrom) === dayKey(d) && j.status !== 'delivered').sort((x, y) => new Date(x.startFrom) - new Date(y.startFrom));
      return `<section class="panel sched__day ${closed ? 'is-closed' : ''}"><h4><span>${HW.fmtDay(d)}</span> ${closed ? `<span class="pill pill--warn">${HW.t('a_closed')}</span>` : `<span class="sched__tools"><span class="sched__n">${list.length}</span><button class="mini" data-act="add-appt" data-date="${dayKey(d)}" aria-label="${HW.t('a_add_appt')}" title="${HW.t('a_add_appt')}">+</button></span>`}</h4>
        ${list.map((j) => `<div class="sched__row" data-open="${j.id}"><b>${HW.fmtTime(j.startFrom)}</b><span>${carTxt(j.car)}<small class="muted"> · ${esc(j.customer.name)} · ${esc(j.items.map(pname).join(' · '))}</small></span>${stChip(j.status)}
          <span class="sched__act"><button class="chipbtn" data-act="edit-appt" data-id="${j.id}">${HW.t('a_edit')}</button><button class="chipbtn danger" data-act="del-appt" data-id="${j.id}">${HW.t('a_del')}</button></span></div>`).join('') || (closed ? '' : `<p class="muted small">${HW.t('a_free_day')}</p>`)}</section>`;
    }).join('')}</div>`;
  }

  /* ---------- customers ---------- */
  function customers() {
    const m = new Map();
    const get = (phone, name) => { if (!m.has(phone)) m.set(phone, { phone, name, jobs: [], cars: new Map(), registered: false }); return m.get(phone); };
    S.users.forEach((u) => { const c = get(u.phone, u.name); c.registered = true; c.name = u.name; (u.cars || []).forEach((x) => c.cars.set(x.id, x)); });
    [...S.jobs].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).forEach((j) => { const c = get(j.customer.phone, j.customer.name); c.name = j.customer.name; c.jobs.push(j); c.cars.set(j.car.id, j.car); });
    return [...m.values()].map((c) => ({ ...c, spent: sum(c.jobs.filter(firm), (j) => j.total), last: c.jobs.length ? c.jobs[c.jobs.length - 1].createdAt : null })).sort((a, b) => b.spent - a.spent);
  }
  function customersHtml() {
    const q = S.q.trim().toLowerCase();
    const list = customers().filter((c) => !q || `${c.name} ${c.phone}`.toLowerCase().includes(q));
    return `<div class="toolbar"><input type="search" id="fQ" placeholder="${HW.t('a_search_cust')}" value="${esc(S.q)}"></div>
      <p class="muted small">${list.length} ${HW.t('a_customers')}</p>
      <div class="tablewrap tablewrap--tall"><table class="otable"><thead><tr><th>${HW.t('f_name')}</th><th>${HW.t('f_phone')}</th><th>${HW.t('a_orders')}</th><th>${HW.t('a_spent')}</th><th>${HW.t('a_last')}</th><th>${HW.t('my_cars')}</th></tr></thead><tbody>
      ${list.map((c) => `<tr data-cust="${c.phone}" tabindex="0"><td><b>${esc(c.name)}</b>${c.registered ? ` <span class="tag">${HW.t('a_account')}</span>` : ''}</td><td dir="ltr">+${c.phone}</td><td class="num">${c.jobs.length}</td><td class="num">${HW.money(c.spent)}</td><td>${c.last ? HW.fmtDay(c.last) : '–'}</td><td>${[...c.cars.values()].map((x) => esc(HW.carName(x, HW.lang))).join('، ')}</td></tr>
        ${S.cust === c.phone ? `<tr class="subrow"><td colspan="6"><div class="btn-row"><a class="btn btn--ghost" target="_blank" rel="noopener" href="https://wa.me/${c.phone}">WhatsApp</a><a class="btn btn--ghost" href="tel:+${c.phone}">${HW.t('call_us')}</a><button class="btn btn--gold" data-act="add-appt" data-name="${esc(c.name)}" data-phone="${c.phone}">+ ${HW.t('a_add_appt')}</button></div>${c.jobs.length ? `<ul class="att">${[...c.jobs].reverse().map((j) => `<li data-open="${j.id}"><b dir="ltr">${j.id}</b> ${HW.fmtDay(j.createdAt)} · ${carTxt(j.car)} · ${esc(j.items.map(pname).join(' · '))}${stChip(j.status)}<span class="num">${HW.money(j.total)}</span></li>`).join('')}</ul>` : `<p class="muted">${HW.t('a_no_orders')}</p>`}</td></tr>` : ''}`).join('')}
      </tbody></table></div>`;
  }

  /* ---------- requests (assistant leads) ---------- */
  function leadsHtml() {
    if (!S.leads.length) return `<p class="muted">${HW.t('no_leads')}</p>`;
    return `<div class="leads">${S.leads.map((l) => `<article class="panel lead ${l.status === 'new' ? 'new' : ''}" data-lead="${l.id}">
      <header><b dir="ltr">${l.id}</b><time class="muted">${HW.fmtWhen(l.createdAt)}</time>${l.status === 'new' ? `<span class="pill pill--warn">${HW.t('new')}</span>` : ''}</header>
      <p><b>${esc(l.name)}</b> · <a dir="ltr" href="tel:+${l.phone}">+${l.phone}</a></p><p>${esc(l.carText || '–')}${l.car ? ` <span class="tag">${l.car.cls}</span>` : ''}</p>
      <p class="muted">${(l.services || []).map(esc).join(' · ') || '–'}</p><p>${HW.t('when')}: <b>${esc(l.when || '–')}</b></p>${l.notes ? `<p class="muted">${esc(l.notes)}</p>` : ''}
      <div class="btn-row"><a class="btn btn--gold" target="_blank" rel="noopener" href="https://wa.me/${l.phone}?text=${encodeURIComponent(l.lang === 'en' ? `Hello ${l.name}, this is HeroWorks about your request.` : `مرحباً ${l.name}، معك هيرو ووركس بخصوص طلبك.`)}">WhatsApp</a><a class="btn btn--ghost" href="tel:+${l.phone}">${HW.t('call_us')}</a>
        <button class="btn btn--ghost" data-act="lead-done">${l.status === 'new' ? HW.t('mark_done') : HW.t('reopen')}</button></div></article>`).join('')}</div>`;
  }

  /* ---------- settings ---------- */
  function settingsHtml() {
    const C = HW.CONFIG, W = C.workHours;
    return `
      ${S.owner && S.owner.isDefault ? `<div class="banner banner--warn"><b>${HW.t('a_default_pw')}</b> ${HW.t('a_default_pw_p')}</div>` : ''}
      <div class="settings-cols">
      <section class="panel"><h3>${HW.t('a_hours')}</h3>
        <div class="mults"><div class="field"><label>${HW.t('a_open')}</label><input type="number" id="sStart" min="0" max="23" value="${W.start}" dir="ltr"></div><div class="field"><label>${HW.t('a_close')}</label><input type="number" id="sEnd" min="1" max="24" value="${W.end}" dir="ltr"></div><div class="field"><label>${HW.t('friday')} ${HW.t('a_open')}</label><input type="number" id="sFri" min="0" max="23" value="${W.fridayStart}" dir="ltr"></div>
        <div class="field"><label>${HW.t('bays')}</label><input type="number" id="sBays" min="1" max="20" value="${C.bays}" dir="ltr"></div><div class="field"><label>${HW.t('a_days_ahead')}</label><input type="number" id="sDays" min="1" max="120" value="${C.bookingDays}" dir="ltr"></div></div>
        <button class="btn btn--gold" data-act="save-hours">${HW.t('save')}</button></section>
      <section class="panel"><h3>${HW.t('a_closed_days')}</h3><p class="muted small">${HW.t('a_closed_p')}</p>
        <div class="sgroup"><input type="date" id="sClosed"><button class="btn btn--ghost" data-act="add-closed">${HW.t('a_add')}</button></div>
        <div class="chips">${(C.closedDates || []).slice().sort().map((d) => `<button class="chip" data-rm-closed="${d}" dir="ltr" title="${HW.t('remove')}">${d} ×</button>`).join('') || `<span class="muted small">–</span>`}</div></section>
      <section class="panel"><h3>${HW.t('a_about_t')}</h3><p class="muted small">${HW.t('a_about_p')}</p>
        <div class="field"><label>العربية</label><textarea id="sAboutAr" rows="5" dir="rtl">${esc(C.about.ar)}</textarea></div><div class="field"><label>English</label><textarea id="sAboutEn" rows="5" dir="ltr">${esc(C.about.en)}</textarea></div>
        <button class="btn btn--gold" data-act="save-about">${HW.t('save')}</button></section>
      <section class="panel"><h3>${HW.t('rc_set_t')}</h3><p class="muted small">${HW.t('rc_set_p')}</p>
        <div class="grid2f">${[['nameAr', 'rtl'], ['nameEn', 'ltr'], ['addressAr', 'rtl'], ['addressEn', 'ltr'], ['phone', 'ltr'], ['licence', 'ltr'], ['noteAr', 'rtl'], ['noteEn', 'ltr']].map(([k, d]) => `<div class="field"><label for="sB_${k}">${HW.t('rc_f_' + k)}</label><input id="sB_${k}" dir="${d}" maxlength="120" value="${esc((C.business || {})[k] || '')}"></div>`).join('')}</div>
        <button class="btn btn--gold" data-act="save-biz">${HW.t('save')}</button></section>
      <section class="panel"><h3>${HW.t('a_security')}</h3>
        <div class="field"><label>${HW.t('a_staff_pin')}</label><input id="sPin" dir="ltr" inputmode="numeric" value="${esc(C.staffPin)}"></div><button class="btn btn--ghost" data-act="save-pin">${HW.t('save')}</button>
        <hr class="sep"><p class="muted small">${HW.t('a_owner_login')}: <b dir="ltr">${esc(S.owner ? S.owner.user : '')}</b></p>
        <div class="field"><label>${HW.t('a_user')}</label><input id="sOwnUser" dir="ltr" autocapitalize="none" value="${esc(S.owner ? S.owner.user : '')}"></div>
        <div class="field"><label>${HW.t('a_new_pw')}</label><input id="sOwnPw" type="password" dir="ltr" autocomplete="new-password"><small class="muted">${HW.t('a_pw_hint')}</small></div>
        <button class="btn btn--gold" data-act="save-owner">${HW.t('save')}</button></section>
      <section class="panel"><h3>${HW.t('tools')}</h3>
        <p class="muted small">${HW.t('demo_tools_p')}</p>
        <div class="btn-row"><button class="btn btn--ghost" data-act="reset-demo">${HW.t('reset_demo')}</button><button class="btn btn--ghost danger" data-act="wipe">${HW.t('wipe')}</button></div></section>
      </div>`;
  }

  /* ---------- appointment: add (dialog) and move (drawer) ---------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  async function fillSlots(sel, date, current) {
    if (!sel) return;
    if (!date) { sel.innerHTML = `<option value="">${HW.t('pick_date_first')}</option>`; sel.disabled = true; return; }
    const hrs = HW.sched.slotHours(date);
    if (!hrs.length) { sel.innerHTML = `<option value="">${HW.t('closed_day')}</option>`; sel.disabled = true; return; }
    const r = await HW.api.slots(date), now = new Date(), today = dayKey(now) === date;
    sel.disabled = false;
    sel.innerHTML = hrs.map((h) => {
      const label = `${pad2(h)}:00`, used = r.usage[h] || 0, past = today && h <= now.getHours();
      return `<option value="${label}" ${past ? 'disabled' : ''} ${label === current ? 'selected' : ''}>${label} · ${used}/${r.bays}${used >= r.bays ? ' (' + HW.t('slot_full') + ')' : ''}</option>`;
    }).join('');
  }
  const maxDate = () => dayKey(new Date(Date.now() + HW.CONFIG.bookingDays * 86400000));

  /* One dialog for both adding and editing an appointment. Pass { edit: job } to edit. */
  function apptDialog(pre = {}, host = null) {
    const edit = pre.edit || null;
    const canTime = !edit || ['pending', 'booked'].includes(edit.status); // once work has started, only details and services change
    let body, close;
    if (host) { body = host; host.dataset.lang = HW.lang; close = () => { host.innerHTML = ''; delete host.dataset.lang; }; }
    else {
      const m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = `<div class="modal__panel modal__panel--wide"><button type="button" class="modal__x" aria-label="${HW.t('close')}">×</button><h3>${HW.t(edit ? 'a_edit_appt' : 'a_add_appt')}</h3><div id="apBody"></div></div>`;
      document.body.appendChild(m); document.body.classList.add('modal-open');
      close = () => { m.remove(); document.body.classList.remove('modal-open'); };
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('.modal__x')) close(); });
      body = m.querySelector('#apBody');
    }
    const q = (s) => body.querySelector(s);
    const A = { car: null, name: '', phone: '', date: '', time: '', pay: 'cash', notes: '', dur: '', ids: {}, ...pre };
    if (edit) {
      const auto = HW.cartDuration(edit.items, edit.car);
      Object.assign(A, { car: edit.car, name: edit.customer.name, phone: edit.customer.phone, pay: edit.payment || 'cash', notes: edit.notes || '', dur: edit.durationMin !== auto ? edit.durationMin : '',
        date: edit.appointment ? edit.appointment.date : dayKey(edit.startFrom), time: edit.appointment ? edit.appointment.time : `${pad2(new Date(edit.startFrom).getHours())}:00`, ids: {} });
      edit.items.forEach((i) => { A.ids[i.pid] = i.price; });
    }
    const grab = () => {
      if (!q('#apName')) return;
      A.name = q('#apName').value; A.phone = q('#apPhone').value; A.pay = q('#apPay').value; A.notes = q('#apNotes').value;
      if (q('#apDate')) { A.date = q('#apDate').value; A.time = q('#apTime').value; A.dur = q('#apDur').value; }
      A.ids = {}; body.querySelectorAll('.aprow').forEach((r) => { if (r.querySelector('input[type=checkbox]').checked) A.ids[r.dataset.id] = r.querySelector('.ap-price').value; });
    };
    const total = () => {
      let t = 0; body.querySelectorAll('.aprow').forEach((r) => { if (r.querySelector('input[type=checkbox]').checked) t += Number(r.querySelector('.ap-price').value) || 0; });
      q('#apTotal').textContent = HW.money(t);
    };
    const pickCar = () => { grab(); HW.mountCarPicker(body, { onPick: (car) => { A.car = car; A.ids = {}; form(); } }); };
    const form = () => {
      const svc = HW.PRODUCTS.filter((p) => HW.fit(p, A.car) !== 'no');
      const minDate = A.date && A.date < dayKey(new Date()) ? A.date : dayKey(new Date());
      body.innerHTML = `
        <p class="ap__car"><b>${carTxt(A.car)}</b> <button type="button" class="linklike" id="apCar">${HW.t('change')}</button></p>
        <div class="grid2f"><div class="field"><label for="apName">${HW.t('f_name')}</label><input id="apName" value="${esc(A.name)}" autocomplete="off"></div>
          <div class="field"><label for="apPhone">${HW.t('f_phone')}</label><input id="apPhone" type="tel" dir="ltr" inputmode="tel" value="${esc(A.phone)}" autocomplete="off"></div></div>
        <div class="field"><label for="apQ">${HW.t('a_svc_pick')}</label><input id="apQ" type="search" placeholder="${HW.t('a_search_svc')}">
          <div class="aplist" id="apList">${svc.map((p) => `<label class="aprow" data-id="${p.id}" data-q="${esc((p.name.ar + ' ' + p.name.en).toLowerCase())}"><input type="checkbox" ${p.id in A.ids ? 'checked' : ''}>
            <span class="aprow__n"><b>${esc(HW.L(p.name))}</b><small class="muted">${esc(HW.L(HW.findCat(p.cat).name))}</small></span>
            <input type="number" class="ap-price" step="0.5" min="0" dir="ltr" value="${p.id in A.ids ? esc(A.ids[p.id]) : HW.priceFor(p, A.car)}" aria-label="${HW.t('a_price_s')}"></label>`).join('')}</div></div>
        ${canTime ? `<div class="grid2f"><div class="field"><label for="apDate">${HW.t('choose_date')}</label><input id="apDate" type="date" min="${minDate}" max="${maxDate()}" value="${A.date}"></div>
          <div class="field"><label for="apTime">${HW.t('choose_time')}</label><select id="apTime"></select></div></div>
        <p class="muted small">${HW.t('a_overbook')}</p>` : ''}
        <div class="grid2f"><div class="field"><label for="apPay">${HW.t('payment')}</label><select id="apPay">${PAY.map((k) => `<option value="${k}" ${A.pay === k ? 'selected' : ''}>${payName(k)}</option>`).join('')}</select></div>
          ${canTime ? `<div class="field"><label for="apDur">${HW.t('a_duration')}</label><input id="apDur" type="number" min="15" step="15" dir="ltr" value="${esc(A.dur)}"></div>` : ''}</div>
        <div class="field"><label for="apNotes">${HW.t('f_notes')}</label><textarea id="apNotes" rows="2">${esc(A.notes)}</textarea></div>
        <div class="grand sum"><span>${HW.t('total')}</span><span id="apTotal"></span></div>
        <div class="err" id="apErr" role="alert"></div><button type="button" class="btn btn--gold btn--block" id="apGo">${HW.t(edit ? 'a_save_changes' : 'a_add_appt')}</button>`;
      total(); if (canTime) fillSlots(q('#apTime'), A.date, A.time);
      q('#apCar').onclick = pickCar;
      q('#apQ').oninput = (e) => { const t = e.target.value.trim().toLowerCase(); body.querySelectorAll('.aprow').forEach((r) => { r.hidden = !!t && !r.dataset.q.includes(t); }); };
      q('#apList').oninput = total;
      if (canTime) q('#apDate').onchange = (e) => fillSlots(q('#apTime'), e.target.value, '');
      q('#apGo').onclick = async () => {
        grab(); const er = q('#apErr'); er.textContent = '';
        const ids = Object.keys(A.ids);
        if (!A.name.trim() || A.phone.replace(/\D/g, '').length < 8) { er.textContent = HW.t('err_bad_details'); return; }
        if (!ids.length) { er.textContent = HW.t('a_pick_service'); return; }
        if (canTime && (!A.date || !A.time)) { er.textContent = HW.t('err_booking'); return; }
        const old = (pid) => (edit ? edit.items.find((i) => i.pid === pid) : null);
        const items = ids.map((id) => ({ pid: id, qty: old(id) ? old(id).qty : 1, sel: old(id) ? old(id).sel : {}, price: Number(A.ids[id]) || 0 }));
        if (edit) edit.items.forEach((i) => { if (!svc.some((p) => p.id === i.pid)) items.push(i); }); // keep services this car list no longer shows
        const data = { customer: { name: A.name.trim(), phone: A.phone }, car: A.car, items, appointment: canTime ? { date: A.date, time: A.time } : null, notes: A.notes, payment: A.pay, durationMin: Number(A.dur) || 0, lang: HW.lang };
        try {
          if (edit) await HW.api.updateJob(edit.id, data); else await HW.api.createJob(data, { walkIn: true });
          close(); S.seen = null; await load(); S.seen = new Set(S.jobs.map((j) => j.id)); if (!edit) { S.tab = 'schedule'; S.sub = 'appts'; } paint(); HW.toast(HW.t(edit ? 'a_appt_saved' : 'a_appt_added'));
        } catch (ex) { er.textContent = HW.t('err_' + (ex.code || 'generic')); }
      };
    };
    A.car ? form() : pickCar();
  }

  /* ---------- paint + events ---------- */
  const EXT = HW.adminTabs;                                  // catalog, home page, publish (js/admin-catalog.js)
  const TITLES = { overview: 'a_t_overview', orders: 'a_t_orders', schedule: 'a_t_schedule', customers: 'a_t_customers', leads: 'tab_leads', settings: 'a_t_settings', ...Object.fromEntries(EXT.map((x) => [x.key, x.title])) };
  const TABS = [['overview', 'a_t_overview'], ['orders', 'a_t_orders'], ['schedule', 'a_t_schedule'], ['customers', 'a_t_customers'], ['leads', 'tab_leads'], ['settings', 'a_t_settings']];
  EXT.forEach((x) => { const i = x.pos ? TABS.findIndex((t) => t[0] === x.pos) : -1; TABS.splice(i >= 0 ? i + 1 : TABS.length - 1, 0, [x.key, x.label]); });
  const extOf = (key) => EXT.find((x) => x.key === key);

  const SUN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  /* Tab strip: when the tabs do not fit, they scroll sideways with the mouse wheel, by dragging, with a finger, or with the visible bar. Fades at the ends show there is more. */
  function tabsEdges(el) {
    const max = el.scrollWidth - el.clientWidth, x = Math.abs(el.scrollLeft);
    el.parentElement.classList.toggle('tabsw--more-start', max > 2 && x > 2);
    el.parentElement.classList.toggle('tabsw--more-end', max > 2 && x < max - 2);
  }
  function tabsInit(root) {
    let drag = null, dragged = false;
    root.addEventListener('wheel', (e) => { const ts = e.target.closest && e.target.closest('.tabs2--scroll'); if (!ts || ts.scrollWidth <= ts.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; e.preventDefault(); ts.scrollLeft += (getComputedStyle(ts).direction === 'rtl' ? -1 : 1) * e.deltaY; }, { passive: false });
    root.addEventListener('scroll', (e) => { if (e.target.classList && e.target.classList.contains('tabs2--scroll')) tabsEdges(e.target); }, true);
    root.addEventListener('pointerdown', (e) => { const ts = e.target.closest && e.target.closest('.tabs2--scroll'); if (ts && e.pointerType === 'mouse' && e.button === 0 && ts.scrollWidth > ts.clientWidth) drag = { ts, x: e.clientX, left: ts.scrollLeft, moved: false }; });
    window.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 5) drag.moved = true; if (drag.moved) drag.ts.scrollLeft = drag.left - dx; });
    window.addEventListener('pointerup', () => { if (drag && drag.moved) { dragged = true; setTimeout(() => { dragged = false; }, 0); } drag = null; });
    root.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
    window.addEventListener('resize', () => { const ts = HW.$('.tabs2--scroll'); if (ts) tabsEdges(ts); });
  }

  function paintBar() {
    HW.$('#adminBar').innerHTML = `<div class="container container--wide adminbar__in">
      <a class="adminbar__brand" href="index.html" title="${HW.t('a_view_site')}"><img class="logo--dark" src="assets/logo.png" alt="" width="36" height="36"><img class="logo--light" src="assets/logo-light.png" alt="" width="36" height="36"><b>${HW.t('a_title')}</b>${HW.CONFIG.demoMode ? '<span class="demo-pill">DEMO</span>' : ''}<small class="build">V5.0 · build 2</small></a>
      <span class="adminbar__act"><button class="icon-btn" data-act="a-theme" aria-label="${HW.t('theme')}" title="${HW.t('theme')}">${SUN}</button>
      <button class="lang-btn" data-act="a-lang">${HW.lang === 'ar' ? 'EN' : 'عربي'}</button>
      <button class="btn btn--ghost" data-act="logout">${HW.t('logout')}</button></span></div>`;
  }

  function paint() {
    if (!layer) return;
    if (!HW.api.ownerOk()) { location.replace('login.html'); return; }
    paintBar();
    const root = HW.$('#adminRoot');
    const focusId = document.activeElement && document.activeElement.id, selStart = document.activeElement && document.activeElement.selectionStart;
    const newLeads = S.leads.filter((l) => l.status === 'new').length, unpaid = S.jobs.filter((j) => ['ready', 'delivered'].includes(j.status) && !j.paid).length;
    const pendingN = pendingJobs().length, j = S.open && S.jobs.find((x) => x.id === S.open);
    const oldTabs = HW.$('.tabs2--scroll'), tabsX = oldTabs ? oldTabs.scrollLeft : 0; // the tab strip must not jump back on every click
    const keep = S.tab === 'schedule' && S.sub === 'walkin' ? HW.$('#walkinHost') : null; // do not wipe a half-filled walk-in booking
    root.innerHTML = `
      <div class="acct-head"><div><h2>${HW.t(TITLES[S.tab])}</h2></div>
        <div class="btn-row"><a class="btn btn--ghost" href="staff.html">${HW.t('a_staff_board')}</a></div></div>
      ${S.owner && S.owner.isDefault && S.tab !== 'settings' ? `<div class="banner banner--warn"><b>${HW.t('a_default_pw')}</b> <button class="linklike" data-tab="settings">${HW.t('a_default_pw_p')}</button></div>` : ''}
      <div class="tabsw"><div class="tabs2 tabs2--scroll" role="tablist">${TABS.map(([k, l]) => `<button class="${S.tab === k ? 'active' : ''}" data-tab="${k}">${HW.t(l)}${k === 'leads' && newLeads ? ` <em class="dotn">${newLeads}</em>` : ''}${k === 'schedule' && pendingN ? ` <em class="dotn">${pendingN}</em>` : ''}${k === 'orders' && unpaid ? ` <em class="dotn">${unpaid}</em>` : ''}</button>`).join('')}</div></div>
      ${(extOf(S.tab) ? extOf(S.tab).html : { overview: overviewHtml, orders: ordersHtml, schedule: scheduleHtml, customers: customersHtml, leads: leadsHtml, settings: settingsHtml }[S.tab])()}
      ${j ? drawerHtml(j) : ''}`;
    { const nh = HW.$('#walkinHost'); if (nh) { if (keep && keep.dataset.lang === HW.lang && keep.children.length) nh.replaceWith(keep); else apptDialog({}, nh); } }
    HW.applyI18n();
    { const ts = HW.$('.tabs2--scroll'); if (ts) { ts.scrollLeft = tabsX; const ac = ts.querySelector('.active'); if (ac) { const r = ac.getBoundingClientRect(), q = ts.getBoundingClientRect(); if (r.left < q.left || r.right > q.right) ts.scrollLeft += (r.left + r.right) / 2 - (q.left + q.right) / 2; } tabsEdges(ts); } }
    { const x = extOf(S.tab); if (x && x.after) x.after(); }
    { const dt = HW.$('#dTime'); if (dt) fillSlots(dt, HW.$('#dDate').value, dt.dataset.cur); }
    HW.$$('[data-rtime]').forEach((sl) => fillSlots(sl, HW.$(`[data-rdate="${sl.dataset.rtime}"]`).value, sl.dataset.cur));
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); try { el.setSelectionRange(selStart, selStart); } catch { /* not a text field */ } } }
  }

  async function act(fn, ok) { try { await fn(); await load(); paint(); if (ok) HW.toast(HW.t(ok)); } catch (ex) { err(ex); } }
  const sel = (id) => HW.$(id);

  async function onClick(e) {
    const t = e.target;
    const tab = t.closest('[data-tab]'); if (tab) { S.tab = tab.dataset.tab; S.open = null; paint(); window.scrollTo(0, 0); return; }
    const sb = t.closest('[data-sub]'); if (sb) { S.sub = sb.dataset.sub; paint(); return; }
    const rg = t.closest('[data-range]'); if (rg) { S.range = rg.dataset.range; paint(); return; }
    if (t.closest('[data-close]')) { S.open = null; paint(); return; }
    const cu = t.closest('[data-cust]'); if (cu && !t.closest('a')) { S.cust = S.cust === cu.dataset.cust ? null : cu.dataset.cust; paint(); return; }
    const op = t.closest('[data-open]'); if (op && !t.closest('a,button')) { S.open = op.dataset.open; paint(); return; }
    const rc = t.closest('[data-rm-closed]'); if (rc) { HW.saveSettings({ closedDates: HW.CONFIG.closedDates.filter((d) => d !== rc.dataset.rmClosed) }); paint(); return; }
    const a = t.closest('[data-act]'); if (!a) return;
    const kind = a.dataset.act, id = S.open;
    switch (kind) {
      case 'logout': await HW.api.ownerLogout(); location.href = 'index.html'; break;
      case 'a-lang': HW.toggleLang(); break;
      case 'a-theme': HW.toggleTheme(); break;
      case 'add-appt': apptDialog({ date: a.dataset.date || '', name: a.dataset.name || '', phone: a.dataset.phone || '' }); break;
      case 'edit-appt': { const j = S.jobs.find((x) => x.id === (a.dataset.id || id)); if (j) apptDialog({ edit: j }); break; }
      case 'del-appt': if (confirm(HW.t('a_delete_confirm'))) { if (S.open === a.dataset.id) S.open = null; await act(() => HW.api.deleteJob(a.dataset.id), 'saved'); } break;
      case 'approve': case 'decline': case 'approve-drawer': case 'decline-drawer': {
        const jid = a.dataset.id || id, card = a.closest('[data-req]');
        if (kind.startsWith('decline')) { if (confirm(HW.t('a_decline_confirm'))) await act(() => HW.api.declineJob(jid), 'a_declined_ok'); break; }
        const date = card ? card.querySelector('[data-rdate]').value : (HW.$('#dDate') || {}).value, time = card ? card.querySelector('[data-rtime]').value : (HW.$('#dTime') || {}).value;
        if (!date || !time) { HW.toast(HW.t('err_booking')); break; }
        await act(() => HW.api.approveJob(jid, { date, time }), 'a_approve_ok'); break;
      }
      case 'resched': { const date = HW.$('#dDate').value, time = HW.$('#dTime').value; if (!date || !time) { HW.toast(HW.t('err_booking')); break; } await act(() => HW.api.rescheduleJob(id, { date, time }), 'a_moved'); break; }
      case 'delete-order': if (confirm(HW.t('a_delete_confirm'))) { S.open = null; await act(() => HW.api.deleteJob(id), 'saved'); } break;
      case 'cust': S.tab = 'customers'; S.cust = a.dataset.phone; S.open = null; paint(); break;
      case 'set-status': await act(() => HW.api.setStatus(id, sel('#dStatus').value)); break;
      case 'rc-pay': { const j = S.jobs.find((x) => x.id === id); if (j) HW.receipts.payDialog(j, () => HW.adminCtx.refresh()); break; }
      case 'rc-void': { const r = S.receipts.find((x) => x.no === a.dataset.no); if (r) HW.receipts.voidDialog(r, () => HW.adminCtx.refresh()); break; }
      case 'save-note': await act(() => HW.api.setInternalNote(id, sel('#dNote').value), 'saved'); break;
      case 'print': printSheet(S.jobs.find((x) => x.id === id)); break;
      case 'cancel-order': if (confirm(HW.t('cancel_confirm'))) await act(() => HW.api.cancelJob(id)); break;
      case 'lead-done': { const l = S.leads.find((x) => x.id === a.closest('[data-lead]').dataset.lead); await act(() => HW.api.setLeadStatus(l.id, l.status === 'new' ? 'done' : 'new')); break; }
      case 'save-hours': {
        const n = (i) => Number(sel(i).value);
        if (n('#sEnd') <= n('#sStart') || n('#sBays') < 1) { HW.toast(HW.t('err_bad_details')); break; }
        HW.saveSettings({ workHours: { start: n('#sStart'), end: n('#sEnd'), fridayStart: n('#sFri') }, bays: n('#sBays'), bookingDays: n('#sDays') }); HW.toast(HW.t('saved')); paint(); break;
      }
      case 'add-closed': { const v = sel('#sClosed').value; if (v && !HW.CONFIG.closedDates.includes(v)) HW.saveSettings({ closedDates: [...HW.CONFIG.closedDates, v] }); paint(); break; }
      case 'save-about': HW.saveSettings({ about: { ar: sel('#sAboutAr').value, en: sel('#sAboutEn').value } }); HW.toast(HW.t('saved')); break;
      case 'save-biz': { const b = {}; ['nameAr', 'nameEn', 'addressAr', 'addressEn', 'phone', 'licence', 'noteAr', 'noteEn'].forEach((k) => { b[k] = sel('#sB_' + k).value.trim(); }); HW.saveSettings({ business: b }); HW.toast(HW.t('saved')); break; }
      case 'save-pin': { const v = sel('#sPin').value.trim(); if (v.length < 4) { HW.toast(HW.t('err_bad_details')); break; } HW.saveSettings({ staffPin: v }); HW.toast(HW.t('saved')); break; }
      case 'save-owner': try { S.owner = await HW.api.changeOwner({ user: sel('#sOwnUser').value, password: sel('#sOwnPw').value }); HW.toast(HW.t('saved')); paint(); } catch (ex) { err(ex); } break;
      case 'reset-demo': if (confirm(HW.t('reset_confirm'))) { S.quiet = true; await act(() => HW.api.resetDemo(), 'saved'); setTimeout(() => { S.quiet = false; }, 1500); }; break;
      case 'wipe': if (confirm(HW.t('wipe_confirm'))) { S.quiet = true; await act(() => HW.api.wipeAll(), 'saved'); setTimeout(() => { S.quiet = false; }, 1500); }; break;
      default: { const x = extOf(S.tab); if (x && x.act) await x.act(kind, a); break; }
    }
  }

  function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.06; o.start(); o.stop(c.currentTime + 0.18); } catch { /* sound is optional */ } }

  /* ---------- page start ---------- */
  function setup() {
    layer = document.getElementById('adminLayer');
    const root = layer.querySelector('#adminRoot');
    layer.addEventListener('click', onClick);
    tabsInit(HW.$('#adminRoot'));
    root.oninput = (e) => {
      const id = e.target.id;
      if (id === 'fQ') { S.q = e.target.value; paint(); } else { const x = extOf(S.tab); if (x && x.input) x.input(e); }
    };
    root.onchange = (e) => {
      const id = e.target.id;
      if (id === 'fStatus') S.fStatus = e.target.value; else if (id === 'fPaid') S.fPaid = e.target.value; else if (id === 'fFrom') S.from = e.target.value; else if (id === 'fTo') S.to = e.target.value;
      else if (id === 'dDate') { fillSlots(HW.$('#dTime'), e.target.value, ''); return; }
      else if (e.target.dataset.rdate) { fillSlots(HW.$(`[data-rtime="${e.target.dataset.rdate}"]`), e.target.value, ''); return; } else { const x = extOf(S.tab); if (x && x.change) x.change(e); return; }
      paint();
    };
    layer.onkeydown = (e) => {
      if (e.key === 'Enter') { const r = e.target.closest('tr[data-open],tr[data-cust]'); if (r) r.click(); }
      if (e.key === 'Escape' && S.open) { S.open = null; paint(); }
    };
  }
  async function render() {
    if (!HW.api.ownerOk()) { location.replace('login.html'); return; }
    if (!layer) setup();
    if (!ready) { try { await load(); } catch (ex) { if (!HW.api.ownerOk()) { location.replace('login.html'); return; } throw ex; } ready = true; S.seen = new Set(S.jobs.map((j) => j.id)); }
    paint();
  }
  const isOpen = () => ready;
  HW.bootBare(render);

  HW.api.onChange(() => {
    if (!isOpen() || !HW.api.ownerOk()) return;
    const ae = document.activeElement;
    load().then(() => {
      const fresh = S.seen ? S.jobs.filter((j) => !S.seen.has(j.id) && Date.now() - new Date(j.createdAt) < 600000) : [];
      S.seen = new Set(S.jobs.map((j) => j.id));
      if (fresh.length && !S.quiet) { HW.toast(HW.t(fresh.some((j) => j.status === 'pending') ? 'a_new_request' : 'a_new_order')); beep(); document.title = '● ' + document.title.replace(/^● /, ''); }
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.id !== 'fQ' && ae.id !== 'cxQ') return; // do not disturb typing
      paint();
    }).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = document.title.replace(/^● /, ''); });
  setInterval(() => { const ae = document.activeElement; if (isOpen() && !document.hidden && HW.api.ownerOk() && !(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) && !S.open && !document.querySelector('.modal')) paint(); }, 60000);
})();
