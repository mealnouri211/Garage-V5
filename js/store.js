/* HW.api – the single place the app talks to "the backend".
   DRAFT 2 PILOT: this version keeps everything in this browser's localStorage so the whole workflow can be tried
   without a server (open staff.html on one tab/phone and the customer pages on another – they sync on the same device/browser).
   Every function is async and returns plain data, so a real backend (Supabase, Firebase, your own server)
   can replace this file without touching the pages. See README-v2.md → "Going live".

   SECURITY NOTE: with localStorage nothing here is truly private. Accounts, passwords (hashed) and the staff PIN
   are stored on the device itself. This is for trying the workflow, NOT for real customer data. */
(() => {
  'use strict';
  const HW = window.HW;
  const K = { users: 'hw3_users', session: 'hw3_session', jobs: 'hw3_jobs', leads: 'hw3_leads', seq: 'hw3_seq', seeded: 'hw3_seeded', staff: 'hw3_staff', owner: 'hw3_owner', ownerSess: 'hw3_ownersess', receipts: 'hw3_receipts' };
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const write = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { const err = new Error('storage_full'); err.code = 'storage_full'; throw err; }
    emit();
  };
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(); } catch { /* ignore */ } });
  window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith('hw3_')) emit(); });
  const fail = (code) => { const e = new Error(code); e.code = code; return e; };
  const nowIso = () => new Date().toISOString();
  const uid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const nextId = (prefix, start) => { const s = read(K.seq, {}); s[prefix] = (s[prefix] || start) + 1; write(K.seq, s); return `${prefix}-${s[prefix]}`; };

  /* ---------- phone + password helpers ---------- */
  /* 8 digits = Kuwait number. Other lengths are kept as typed (digits only). */
  const normPhone = (raw) => {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 8) d = '965' + d;
    return d;
  };
  async function hashPw(pw, salt) {
    const data = new TextEncoder().encode(salt + ':' + pw);
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', data);
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; for (const b of data) h = ((h * 33) ^ b) >>> 0; // fallback when crypto is unavailable (demo only)
    return 'x' + h.toString(16);
  }
  const publicUser = (u) => u && ({ id: u.id, name: u.name, phone: u.phone, cars: u.cars || [], createdAt: u.createdAt });

  /* ---------- accounts ---------- */
  async function register({ name, phone, password }) {
    phone = normPhone(phone); name = String(name || '').trim();
    if (!name || phone.length < 8) throw fail('bad_details');
    if (String(password || '').length < 6) throw fail('weak_password');
    const users = read(K.users, []);
    if (users.some((u) => u.phone === phone)) throw fail('phone_exists');
    const salt = uid('s');
    const u = { id: uid('u'), name, phone, salt, hash: await hashPw(password, salt), cars: [], createdAt: nowIso() };
    users.push(u); write(K.users, users); write(K.session, u.id);
    return publicUser(u);
  }
  async function login({ phone, password }) {
    phone = normPhone(phone);
    const u = read(K.users, []).find((x) => x.phone === phone);
    if (!u || u.hash !== await hashPw(password || '', u.salt)) throw fail('bad_login');
    write(K.session, u.id);
    return publicUser(u);
  }
  async function logout() { localStorage.removeItem(K.session); emit(); }
  async function me() { const id = read(K.session, null); return publicUser(read(K.users, []).find((u) => u.id === id)) || null; }
  async function saveCar(car) {
    const id = read(K.session, null); const users = read(K.users, []); const u = users.find((x) => x.id === id);
    if (!u) throw fail('not_logged_in');
    u.cars = (u.cars || []).filter((c) => c.id !== car.id); u.cars.unshift(car); u.cars = u.cars.slice(0, 8);
    write(K.users, users); return publicUser(u);
  }
  async function removeCar(carId) {
    const id = read(K.session, null); const users = read(K.users, []); const u = users.find((x) => x.id === id);
    if (!u) throw fail('not_logged_in');
    u.cars = (u.cars || []).filter((c) => c.id !== carId); write(K.users, users); return publicUser(u);
  }

  /* ---------- staff (demo PIN) ---------- */
  /* The owner counts as staff too: signing in to the owner back office also opens the workshop board (staff.html). */
  const ownerOk = () => sessionStorage.getItem(K.ownerSess) === '1';
  const staffOk = () => sessionStorage.getItem(K.staff) === '1' || ownerOk();
  const needOwner = () => { if (!ownerOk()) throw fail('owner_only'); };
  /* Owner account: username + password (hashed). Starts as owner / owner1234 until the owner changes it in Settings. DEMO-LEVEL SECURITY ONLY. */
  async function ensureOwner() {
    let o = read(K.owner, null);
    if (!o) { const salt = uid('o'); o = { user: 'owner', salt, hash: await hashPw('owner1234', salt), isDefault: true }; write(K.owner, o); }
    return o;
  }
  async function ownerLogin({ user, password }) {
    const o = await ensureOwner();
    if (String(user || '').trim().toLowerCase() !== o.user.toLowerCase() || o.hash !== await hashPw(password || '', o.salt)) throw fail('bad_login_owner');
    sessionStorage.setItem(K.ownerSess, '1'); emit(); return { user: o.user, isDefault: !!o.isDefault };
  }
  async function ownerLogout() { sessionStorage.removeItem(K.ownerSess); sessionStorage.removeItem(K.staff); emit(); }
  async function ownerInfo() { needOwner(); const o = await ensureOwner(); return { user: o.user, isDefault: !!o.isDefault }; }
  async function changeOwner({ user, password }) {
    needOwner(); user = String(user || '').trim();
    if (user.length < 3 || !/[^\d\s+()-]/.test(user)) throw fail('bad_user_owner');
    if (String(password || '').length < 8) throw fail('weak_password_owner');
    const salt = uid('o'); write(K.owner, { user, salt, hash: await hashPw(password, salt), isDefault: false }); return { user, isDefault: false };
  }
  async function listUsers() { needOwner(); return read(K.users, []).map(publicUser); }
  async function staffLogin(pin) { if (String(pin) !== String(HW.CONFIG.staffPin)) throw fail('bad_pin'); sessionStorage.setItem(K.staff, '1'); emit(); return true; }
  async function staffLogout() { sessionStorage.removeItem(K.staff); sessionStorage.removeItem(K.ownerSess); emit(); }
  const needStaff = () => { if (!staffOk()) throw fail('staff_only'); };

  /* ---------- jobs ---------- */
  const ACTIVE = ['booked', 'received', 'in_progress', 'qc'];
  const OPEN = ['pending', ...ACTIVE]; // a waiting request also holds its time slot until the owner answers
  const STAGES = ['pending', 'booked', 'received', 'in_progress', 'qc', 'ready', 'delivered'];
  const allJobs = () => read(K.jobs, []);
  const mine = (j, u) => u && (j.userId === u.id || j.customer.phone === u.phone);

  /* Which hours of a day are full? Returns { hour: jobsUsingABay }. A job uses a bay from its appointment until its ready-by time. */
  function usage(dateStr) {
    const out = {};
    HW.sched.slotHours(dateStr).forEach((h) => {
      const at = new Date(`${dateStr}T${String(h).padStart(2, '0')}:00:00`).getTime();
      out[h] = allJobs().filter((j) => OPEN.includes(j.status) && new Date(j.startFrom).getTime() <= at && at < new Date(j.etaAt).getTime()).length;
    });
    return out;
  }
  async function slots(dateStr) { return { usage: usage(dateStr), bays: HW.CONFIG.bays }; }

  async function createJob(d, { walkIn = false } = {}) {
    const u = await me();
    if (walkIn) needStaff(); else if (!u) throw fail('not_logged_in');
    if (!d.items || !d.items.length) throw fail('empty');
    const car = d.car; if (!car) throw fail('no_car');
    const dur = d.durationMin > 0 ? Math.round(d.durationMin) : HW.cartDuration(d.items, car);
    let appt = null;
    if (d.appointment && d.appointment.date) {
      appt = new Date(`${d.appointment.date}T${d.appointment.time || '09:00'}:00`);
      if (!walkIn) {
        const hour = appt.getHours(); const used = usage(d.appointment.date)[hour];
        if (used === undefined || used >= HW.CONFIG.bays) throw fail('slot_full');
      }
    }
    const start = appt || new Date();
    const job = {
      id: nextId('J', 1000), userId: walkIn ? null : u.id,
      customer: { name: walkIn ? d.customer.name : u.name, phone: walkIn ? normPhone(d.customer.phone) : u.phone },
      car, items: d.items.map((it) => ({ pid: it.pid, qty: it.qty, sel: it.sel || {}, price: it.price })),
      total: d.items.reduce((s, it) => s + it.price, 0), durationMin: dur,
      appointment: appt ? { date: d.appointment.date, time: d.appointment.time } : null,
      startFrom: start.toISOString(), status: walkIn ? (appt ? 'booked' : 'received') : 'pending',
      createdAt: nowIso(), receivedAt: walkIn && !appt ? nowIso() : null, startedAt: null,
      etaAt: HW.sched.addWork(start, dur).toISOString(), readyAt: null, deliveredAt: null,
      bay: null,
      notes: d.notes || '', payment: d.payment || 'cash', paid: false, paidAt: null, internalNote: '', lang: d.lang || 'ar', updates: [], approvals: []
    };
    job.updates.push({ id: uid('n'), at: nowIso(), kind: 'status', status: job.status });
    const jobs = allJobs(); jobs.unshift(job); write(K.jobs, jobs);
    if (!walkIn && d.saveCar) { try { await saveCar(car); } catch { /* ignore */ } }
    return job;
  }
  async function listJobs({ all = false } = {}) {
    if (all) { needStaff(); return allJobs(); }
    const u = await me(); if (!u) return [];
    return allJobs().filter((j) => mine(j, u));
  }
  async function getJob(id) {
    const j = allJobs().find((x) => x.id === id); if (!j) return null;
    if (staffOk()) return j;
    const u = await me(); return mine(j, u) ? j : null;
  }
  function mutate(id, fn, { staffOnly = true } = {}) {
    if (staffOnly) needStaff();
    const jobs = allJobs(); const j = jobs.find((x) => x.id === id); if (!j) throw fail('not_found');
    fn(j); write(K.jobs, jobs); return j;
  }
  const remainingMin = (j) => Math.max(0, j.durationMin - (j.startedAt ? HW.sched.workBetween(j.startedAt, new Date()) : 0));

  async function setStatus(id, status) {
    return mutate(id, (j) => {
      const now = new Date();
      if (j.status !== status) j.updates.push({ id: uid('n'), at: now.toISOString(), kind: 'status', status });
      j.status = status;
      if (status === 'booked') { j.receivedAt = null; j.startedAt = null; }
      if (status === 'received') { j.receivedAt = j.receivedAt || now.toISOString(); j.startedAt = null; j.etaAt = HW.sched.addWork(now, j.durationMin).toISOString(); }
      if (status === 'in_progress') { if (!j.startedAt) { j.startedAt = now.toISOString(); j.etaAt = HW.sched.addWork(now, j.durationMin).toISOString(); } j.receivedAt = j.receivedAt || now.toISOString(); }
      if (status === 'qc') j.etaAt = HW.sched.addWork(now, 20).toISOString();
      if (status === 'ready') { j.readyAt = now.toISOString(); j.etaAt = now.toISOString(); }
      if (status === 'delivered') { j.deliveredAt = now.toISOString(); }
      if (status !== 'delivered') j.deliveredAt = null;
    });
  }
  async function adjustEta(id, deltaMin) {
    return mutate(id, (j) => {
      j.etaAt = HW.sched.addWork(new Date(j.etaAt) > new Date() ? j.etaAt : new Date(), 0).toISOString();
      const base = new Date(j.etaAt);
      j.etaAt = (deltaMin >= 0 ? HW.sched.addWork(base, deltaMin) : subWork(base, -deltaMin)).toISOString();
      j.updates.push({ id: uid('n'), at: nowIso(), kind: 'eta', text: String(deltaMin) });
    });
  }
  /* Walk backwards through working hours. */
  function subWork(from, minutes) {
    const { dayAt, startHour } = HW.sched, end = HW.CONFIG.workHours.end;
    let t = new Date(from), left = minutes;
    for (let i = 0; i < 800; i++) {
      const open = dayAt(t, startHour(t)), close = dayAt(t, end);
      if (t > close) t = close;
      if (t <= open) { t = dayAt(new Date(t.getTime() - 86400000), end); continue; }
      const avail = (t - open) / 60000;
      if (left <= avail) return new Date(t.getTime() - left * 60000);
      left -= avail; t = dayAt(new Date(open.getTime() - 86400000), end);
    }
    return t;
  }
  /* ---------- receipts ----------
     A receipt is a permanent record: it keeps its own copy of the names, prices and customer details as they were when the customer paid,
     so later price or catalog changes never alter it. A receipt is never deleted: a wrong one is VOIDED (kept, marked, not counted) and a new one is issued. */
  const money3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
  const allReceipts = () => read(K.receipts, []);
  const activeReceipt = (jobId, list = allReceipts()) => list.find((r) => r.jobId === jobId && !r.void) || null;
  function receiptNo(date) {
    const y = date.getFullYear(), seq = read(K.seq, {}), key = 'R' + y;
    seq[key] = (seq[key] || 0) + 1; write(K.seq, seq);
    return { no: `HW-${y}-${String(seq[key]).padStart(4, '0')}`, year: y, seq: seq[key] };
  }
  function receiptLines(j) {
    const nm = (id) => { const p = HW.findProduct(id); return p ? { ar: p.name.ar, en: p.name.en } : { ar: id, en: id }; };
    const opts = (it) => { try { const o = HW.selectedOptions(HW.findProduct(it.pid), it.sel) || []; return { ar: o.map((x) => x.o.label.ar).join(' · '), en: o.map((x) => x.o.label.en).join(' · ') }; } catch { return { ar: '', en: '' }; } };
    const lines = j.items.map((it) => ({ ...nm(it.pid), opts: opts(it), qty: it.qty || 1, amount: money3(it.price) }));
    (j.approvals || []).filter((a) => a.status === 'approved').forEach((a) => lines.push({ ar: a.title, en: a.title, opts: { ar: '', en: '' }, qty: 1, amount: money3(a.price), extra: true }));
    return lines;
  }
  /* Builds and stores the receipt and marks the order paid. Called with the job list already loaded, so it can be reused when many are created at once. */
  function writeReceipt(jobs, j, { method, discount = 0, note = '', at = null, by = null }) {
    const when = at ? new Date(at) : new Date();
    const lines = receiptLines(j), subtotal = money3(lines.reduce((t, l) => t + l.amount, 0));
    const disc = Math.min(subtotal, Math.max(0, money3(discount)));
    const m = ['knet', 'apple', 'deema', 'taly', 'cash'].includes(method) ? method : (j.payment || 'cash');
    const n = receiptNo(when);
    const r = {
      ...n, jobId: j.id, userId: j.userId || null, issuedAt: when.toISOString(), issuedBy: by || (ownerOk() ? 'owner' : 'staff'), method: m,
      customer: { name: j.customer.name, phone: j.customer.phone }, car: { ar: HW.carName(j.car, 'ar'), en: HW.carName(j.car, 'en') },
      lines, subtotal, discount: disc, total: money3(subtotal - disc), note: String(note || '').slice(0, 200), internalNote: j.internalNote || '',
      orderedAt: j.createdAt, deliveredAt: j.deliveredAt || null, bay: j.bay || null, void: null
    };
    const list = allReceipts(); list.push(r); write(K.receipts, list);
    j.paid = true; j.paidAt = r.issuedAt; j.payment = m;
    return r;
  }
  async function issueReceipt(jobId, opts = {}) {
    needStaff();
    const jobs = allJobs(), j = jobs.find((x) => x.id === jobId); if (!j) throw fail('not_found');
    if (activeReceipt(jobId)) throw fail('already_receipted');
    if (j.status === 'cancelled') throw fail('cancelled_job');
    const r = writeReceipt(jobs, j, opts); write(K.jobs, jobs); return r;
  }
  async function voidReceipt(no, reason) {
    needOwner();
    const list = allReceipts(), r = list.find((x) => x.no === no); if (!r) throw fail('not_found');
    if (r.void) throw fail('already_void');
    r.void = { at: nowIso(), reason: String(reason || '').trim().slice(0, 200), by: 'owner' }; write(K.receipts, list);
    const jobs = allJobs(), j = jobs.find((x) => x.id === r.jobId);
    if (j && !activeReceipt(j.id, list)) { j.paid = false; j.paidAt = null; write(K.jobs, jobs); }
    return r;
  }
  async function listReceipts() { needStaff(); return allReceipts(); }
  /* A customer may read only their own receipt. */
  async function getReceipt(no) {
    const r = allReceipts().find((x) => x.no === no); if (!r) return null;
    if (staffOk()) return r;
    const u = await me(); return u && (r.userId === u.id || r.customer.phone === u.phone) ? r : null;
  }
  async function getJobReceipt(jobId) {
    const r = activeReceipt(jobId); if (!r) return null;
    if (staffOk()) return r;
    const u = await me(); return u && (r.userId === u.id || r.customer.phone === u.phone) ? r : null;
  }
  /* Orders that were already paid before receipts existed (older data, demo history) get a receipt dated when they were paid, oldest first. */
  function backfillReceipts() {
    const jobs = allJobs(), have = allReceipts();
    const todo = jobs.filter((j) => j.paid && j.status !== 'cancelled' && !activeReceipt(j.id, have)).sort((a, b) => new Date(a.paidAt || a.deliveredAt || a.createdAt) - new Date(b.paidAt || b.deliveredAt || b.createdAt));
    if (!todo.length) return 0;
    todo.forEach((j) => writeReceipt(jobs, j, { method: j.payment, at: j.paidAt || j.deliveredAt || j.createdAt, by: 'owner' }));
    write(K.jobs, jobs); return todo.length;
  }
  /* Kept for older callers: paying issues a receipt, un-paying voids it. */
  async function setPaid(id, paid, method, opts = {}) {
    if (paid) { const r = activeReceipt(id); if (!r) await issueReceipt(id, { method, ...opts }); }
    else { const r = activeReceipt(id); if (r) await voidReceipt(r.no, opts.reason || 'marked unpaid'); }
    return allJobs().find((x) => x.id === id);
  }
  async function setInternalNote(id, text) { return mutate(id, (j) => { j.internalNote = String(text || '').slice(0, 1000); }); }
  /* Owner/staff: move a booked appointment to another day or time. */
  async function rescheduleJob(id, { date, time, durationMin }) {
    return mutate(id, (j) => {
      if (j.status !== 'booked' && j.status !== 'pending') throw fail('too_late');
      const appt = new Date(`${date}T${time || '09:00'}:00`); if (isNaN(appt)) throw fail('bad_details');
      j.appointment = { date, time }; j.startFrom = appt.toISOString();
      if (durationMin > 0) j.durationMin = Math.round(durationMin);
      j.etaAt = HW.sched.addWork(appt, j.durationMin).toISOString();
      j.updates.push({ id: uid('n'), at: nowIso(), kind: 'eta' });
    });
  }
  /* Owner/staff: answer a waiting request. Approving can also move it to another time. */
  async function approveJob(id, { date, time } = {}) {
    return mutate(id, (j) => {
      if (j.status !== 'pending') throw fail('too_late');
      if (date) {
        const appt = new Date(`${date}T${time || '09:00'}:00`); if (isNaN(appt)) throw fail('bad_details');
        j.appointment = { date, time }; j.startFrom = appt.toISOString(); j.etaAt = HW.sched.addWork(appt, j.durationMin).toISOString();
      }
      j.status = 'booked'; j.updates.push({ id: uid('n'), at: nowIso(), kind: 'status', status: 'booked' });
    });
  }
  async function declineJob(id, reason) {
    return mutate(id, (j) => {
      if (j.status !== 'pending') throw fail('too_late');
      j.status = 'cancelled'; j.updates.push({ id: uid('n'), at: nowIso(), kind: 'status', status: 'cancelled' });
      if (reason && String(reason).trim()) j.updates.push({ id: uid('n'), at: nowIso(), kind: 'note', text: String(reason).trim().slice(0, 300) });
    });
  }
  /* Owner/staff: change anything about a booking that has not started or finished. Time and length only move while it is pending or booked. */
  async function updateJob(id, d) {
    return mutate(id, (j) => {
      if (j.status === 'delivered' || j.status === 'cancelled') throw fail('too_late');
      if (!d.items || !d.items.length) throw fail('empty');
      if (!d.customer || !String(d.customer.name || '').trim() || normPhone(d.customer.phone).length < 8) throw fail('bad_details');
      j.customer = { name: String(d.customer.name).trim(), phone: normPhone(d.customer.phone) };
      if (d.car) j.car = d.car;
      j.items = d.items.map((it) => ({ pid: it.pid, qty: it.qty || 1, sel: it.sel || {}, price: Number(it.price) || 0 }));
      j.total = j.items.reduce((s, it) => s + it.price, 0);
      j.notes = d.notes || ''; if (d.payment) j.payment = d.payment;
      if (j.status === 'pending' || j.status === 'booked') {
        j.durationMin = d.durationMin > 0 ? Math.round(d.durationMin) : HW.cartDuration(j.items, j.car);
        if (d.appointment && d.appointment.date) {
          const appt = new Date(`${d.appointment.date}T${d.appointment.time || '09:00'}:00`); if (isNaN(appt)) throw fail('bad_details');
          if (!j.appointment || j.appointment.date !== d.appointment.date || j.appointment.time !== d.appointment.time) j.updates.push({ id: uid('n'), at: nowIso(), kind: 'eta' });
          j.appointment = { date: d.appointment.date, time: d.appointment.time }; j.startFrom = appt.toISOString();
        }
        j.etaAt = HW.sched.addWork(new Date(j.startFrom), j.durationMin).toISOString();
      }
    });
  }
  /* Owner only: remove a booking completely (cancel keeps it on record, this does not). */
  async function deleteJob(id) { needOwner(); write(K.jobs, allJobs().filter((j) => j.id !== id)); emit(); return true; }
  async function assignBay(id, bay) { return mutate(id, (j) => { j.bay = bay ? Number(bay) : null; }); }
  async function addUpdate(id, { text, photo }) {
    return mutate(id, (j) => { j.updates.push({ id: uid('n'), at: nowIso(), kind: photo ? 'photo' : 'note', text: text || '', photo: photo || null }); });
  }
  async function requestApproval(id, { title, price, extraMin }) {
    return mutate(id, (j) => {
      j.approvals.push({ id: uid('a'), title, price: Number(price) || 0, extraMin: Number(extraMin) || 0, status: 'pending', createdAt: nowIso(), decidedAt: null });
      j.updates.push({ id: uid('n'), at: nowIso(), kind: 'approval', text: title });
    });
  }
  /* Customers (or staff on the phone with the customer) answer an approval request. */
  async function decideApproval(jobId, approvalId, approved) {
    const u = await me();
    return mutate(jobId, (j) => {
      if (!staffOk() && !mine(j, u)) throw fail('not_allowed');
      const a = j.approvals.find((x) => x.id === approvalId); if (!a || a.status !== 'pending') throw fail('already_decided');
      a.status = approved ? 'approved' : 'declined'; a.decidedAt = nowIso();
      if (approved) {
        j.total += a.price; j.durationMin += a.extraMin;
        if (a.extraMin) j.etaAt = HW.sched.addWork(new Date(j.etaAt) > new Date() ? j.etaAt : new Date(), a.extraMin).toISOString();
      }
      j.updates.push({ id: uid('n'), at: nowIso(), kind: 'approval_done', text: `${a.title}|${approved ? 'approved' : 'declined'}` });
    }, { staffOnly: false });
  }
  async function cancelJob(id) {
    const u = await me();
    return mutate(id, (j) => {
      if (!staffOk() && !mine(j, u)) throw fail('not_allowed');
      if (!['booked', 'pending'].includes(j.status) && !staffOk()) throw fail('too_late');
      j.status = 'cancelled'; j.updates.push({ id: uid('n'), at: nowIso(), kind: 'status', status: 'cancelled' });
    }, { staffOnly: false });
  }

  /* ---------- leads (from the chat assistant) ---------- */
  async function addLead(l) {
    const leads = read(K.leads, []);
    const lead = { id: nextId('L', 0), createdAt: nowIso(), status: 'new', ...l };
    leads.unshift(lead); write(K.leads, leads); return lead;
  }
  async function listLeads() { needStaff(); return read(K.leads, []); }
  async function setLeadStatus(id, status) { needStaff(); const l = read(K.leads, []); const x = l.find((y) => y.id === id); if (x) x.status = status; write(K.leads, l); }

  /* ---------- progress, as the customer sees it ---------- */
  function jobProgress(j, now = new Date()) {
    const st = j.status; let pct = 0, left = 0;
    if (st === 'cancelled') return { pct: 0, left: 0, eta: null, st };
    if (st === 'pending') { pct = 2; left = j.durationMin; }
    else if (st === 'booked') { pct = 5; left = j.durationMin; }
    else if (st === 'received') { pct = 15; left = j.durationMin; }
    else if (st === 'in_progress') {
      const total = Math.max(1, HW.sched.workBetween(j.startedAt, j.etaAt)), done = HW.sched.workBetween(j.startedAt, now);
      pct = 15 + 65 * Math.min(1, done / total); left = Math.max(0, HW.sched.workBetween(now, j.etaAt));
    } else if (st === 'qc') { pct = 90; left = Math.max(0, HW.sched.workBetween(now, j.etaAt)); }
    else { pct = 100; }
    return { pct: Math.round(pct), left, eta: (st === 'ready' || st === 'delivered') ? null : new Date(j.etaAt), st };
  }

  /* ---------- demo data ---------- */
  function prevOpen(d) { // the last moment the garage was open, so demo jobs look right even at night
    const now = new Date(d);
    if (Math.abs(HW.sched.nextOpen(now) - now) < 1000) return now;
    const close = HW.sched.dayAt(now, HW.CONFIG.workHours.end);
    return now >= close ? close : HW.sched.dayAt(new Date(now.getTime() - 86400000), HW.CONFIG.workHours.end);
  }
  async function seedDemo(force = false) {
    if (!force && (!HW.CONFIG.demoMode || localStorage.getItem(K.seeded))) return false;
    ['users', 'session', 'jobs', 'leads', 'seq', 'receipts'].forEach((k) => localStorage.removeItem(K[k]));
    const demoUser = { id: 'u-demo', name: 'Demo Customer', phone: '96599990001', salt: 'demo', cars: [], createdAt: nowIso() };
    demoUser.hash = await hashPw('demo1234', 'demo');
    demoUser.cars = [HW.makeCar('toyota', 'Camry', 2022), HW.makeCar('toyota', 'Land Cruiser', 2023)];
    write(K.users, [demoUser]);
    const car = (mk, md, y) => HW.makeCar(mk, md, y);
    const svc = (ids, c) => ids.map((pid) => { const p = HW.findProduct(pid); return { pid, qty: 1, sel: {}, price: HW.priceFor(p, c) }; });
    const MIN = 60000, now = new Date(), anchor = prevOpen(now);
    const mkJob = (o) => {
      const items = svc(o.ids, o.car); const dur = HW.cartDuration(items, o.car);
      const j = {
        id: nextId('J', 1000), userId: o.user || null, customer: o.customer, car: o.car, items, total: items.reduce((s, i) => s + i.price, 0), durationMin: dur,
        appointment: null, startFrom: now.toISOString(), status: o.status, createdAt: new Date(now - 86400000).toISOString(), receivedAt: null, startedAt: null,
        etaAt: now.toISOString(), readyAt: null, deliveredAt: null, bay: o.bay || null, notes: '', payment: 'cash', updates: [], approvals: []
      };
      let appt;
      if (o.apptOffsetDays !== undefined) { appt = new Date(now.getTime() + o.apptOffsetDays * 86400000); appt.setHours(o.apptHour, 0, 0, 0); } else { appt = new Date(anchor.getTime() - (o.doneMin || 0) * MIN); }
      const d = `${appt.getFullYear()}-${String(appt.getMonth() + 1).padStart(2, '0')}-${String(appt.getDate()).padStart(2, '0')}`;
      j.appointment = { date: d, time: `${String(appt.getHours()).padStart(2, '0')}:00` };
      j.startFrom = appt.toISOString();
      if (o.status === 'booked' || o.status === 'pending') j.etaAt = HW.sched.addWork(appt, dur).toISOString();
      if (o.status === 'received') { j.receivedAt = new Date(anchor - 20 * MIN).toISOString(); j.etaAt = HW.sched.addWork(now, dur).toISOString(); }
      if (o.status === 'in_progress') {
        j.receivedAt = new Date(anchor - (o.doneMin + 30) * MIN).toISOString(); j.startedAt = subWork(anchor, o.doneMin).toISOString();
        j.etaAt = HW.sched.addWork(now, Math.max(15, dur - o.doneMin)).toISOString();
      }
      if (o.status === 'qc') { j.receivedAt = new Date(anchor - 200 * MIN).toISOString(); j.startedAt = subWork(anchor, 150).toISOString(); j.etaAt = HW.sched.addWork(now, 15).toISOString(); }
      if (o.status === 'ready') { j.receivedAt = new Date(now - 300 * MIN).toISOString(); j.readyAt = new Date(now - 25 * MIN).toISOString(); j.etaAt = j.readyAt; }
      if (o.status === 'delivered') {
        const base = new Date(now.getTime() - o.daysAgo * 86400000); base.setHours(10, 0, 0, 0);
        j.createdAt = new Date(base.getTime() - 86400000).toISOString(); j.startFrom = base.toISOString();
        j.appointment = { date: `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`, time: '10:00' };
        j.receivedAt = base.toISOString(); j.startedAt = new Date(base.getTime() + 20 * MIN).toISOString();
        j.readyAt = new Date(base.getTime() + (dur + 60) * MIN).toISOString(); j.deliveredAt = new Date(base.getTime() + (dur + 100) * MIN).toISOString(); j.etaAt = j.readyAt;
        j.paid = true; j.paidAt = j.deliveredAt; j.payment = o.pay || 'knet';
      }
      const t0 = new Date(j.createdAt).getTime();
      j.updates.push({ id: uid('n'), at: new Date(t0).toISOString(), kind: 'status', status: o.status === 'pending' ? 'pending' : 'booked' });
      if (j.receivedAt) j.updates.push({ id: uid('n'), at: j.receivedAt, kind: 'status', status: 'received' });
      if (j.startedAt) j.updates.push({ id: uid('n'), at: j.startedAt, kind: 'status', status: 'in_progress' });
      (o.extra || []).forEach((e) => j.updates.push({ id: uid('n'), at: new Date(now - e.ago * MIN).toISOString(), ...e.u }));
      if (o.status === 'delivered') ['received', 'in_progress', 'qc', 'ready', 'delivered'].forEach((s) => j.updates.push({ id: uid('n'), at: j.deliveredAt, kind: 'status', status: s }));
      if (['qc', 'ready'].includes(o.status)) j.updates.push({ id: uid('n'), at: new Date(now - 40 * MIN).toISOString(), kind: 'status', status: 'qc' });
      if (o.status === 'ready') j.updates.push({ id: uid('n'), at: j.readyAt, kind: 'status', status: 'ready' });
      (o.approvals || []).forEach((a) => j.approvals.push({ id: uid('a'), createdAt: nowIso(), decidedAt: null, status: 'pending', ...a }));
      return j;
    };
    const jobs = [
      mkJob({ user: 'u-demo', customer: { name: 'Demo Customer', phone: '96599990001' }, car: car('toyota', 'Camry', 2022), ids: ['wash-detail', 'polish-hero'], status: 'in_progress', doneMin: 150, bay: 2,
        extra: [{ ago: 45, u: { kind: 'photo', text: 'Washing and decontamination done. Starting the polish.', photo: 'assets/categories/wash.jpg' } }],
        approvals: [{ title: 'Headlight restoration (both sides)', price: 18, extraMin: 45 }] }),
      mkJob({ user: 'u-demo', customer: { name: 'Demo Customer', phone: '96599990001' }, car: car('toyota', 'Land Cruiser', 2023), ids: ['ppf-front', 'glass-global'], status: 'booked', apptOffsetDays: 1, apptHour: 10 }),
      mkJob({ customer: { name: 'Fahad', phone: '96599990002' }, car: car('bmw', 'M3', 2021), ids: ['thermal-a'], status: 'qc', bay: 1 }),
      mkJob({ customer: { name: 'Mariam', phone: '96599990003' }, car: car('mercedes', 'G-Class', 2022), ids: ['ppf-half', 'wheels-protect'], status: 'in_progress', doneMin: 90, bay: 3,
        extra: [{ ago: 20, u: { kind: 'note', text: 'Film is being cut and fitted to the bumper.' } }] }),
      mkJob({ customer: { name: 'Yousef', phone: '96599990004' }, car: car('mazda', 'CX-5', 2020), ids: ['oil-jp', 'mech-check'], status: 'received', bay: 4 }),
      mkJob({ customer: { name: 'Noura', phone: '96599990005' }, car: car('nissan', 'Patrol', 2021), ids: ['wash-nano'], status: 'ready' }),
      /* history, so the owner's reports have something to show */
      mkJob({ user: 'u-demo', customer: { name: 'Demo Customer', phone: '96599990001' }, car: car('toyota', 'Camry', 2022), ids: ['wash-basic'], status: 'delivered', daysAgo: 12, pay: 'cash' }),
      mkJob({ customer: { name: 'Salem', phone: '96599990007' }, car: car('ford', 'Explorer', 2019), ids: ['thermal-b'], status: 'delivered', daysAgo: 160, pay: 'knet' }),
      mkJob({ customer: { name: 'Hessa', phone: '96599990008' }, car: car('lexus', 'RX', 2022), ids: ['wash-detail'], status: 'delivered', daysAgo: 95, pay: 'cash' }),
      mkJob({ customer: { name: 'Jassim', phone: '96599990010' }, car: car('nissan', 'Patrol', 2021), ids: ['oil-jp'], status: 'delivered', daysAgo: 61, pay: 'knet' }),
      mkJob({ customer: { name: 'Demo Customer', phone: '96599990001' }, user: 'u-demo', car: car('toyota', 'Camry', 2022), ids: ['wash-nano'], status: 'delivered', daysAgo: 38, pay: 'apple' }),
      mkJob({ customer: { name: 'Fahad', phone: '96599990002' }, car: car('bmw', 'M3', 2021), ids: ['wheels-protect', 'wash-detail'], status: 'delivered', daysAgo: 24, pay: 'knet' }),
      mkJob({ customer: { name: 'Salem', phone: '96599990007' }, car: car('ford', 'Explorer', 2019), ids: ['thermal-b'], status: 'delivered', daysAgo: 9, pay: 'knet' }),
      mkJob({ customer: { name: 'Hessa', phone: '96599990008' }, car: car('lexus', 'RX', 2022), ids: ['ppf-front', 'wash-detail'], status: 'delivered', daysAgo: 7, pay: 'deema' }),
      mkJob({ customer: { name: 'Fahad', phone: '96599990002' }, car: car('bmw', 'M3', 2021), ids: ['polish-hero'], status: 'delivered', daysAgo: 6, pay: 'apple' }),
      mkJob({ customer: { name: 'Bader', phone: '96599990009' }, car: car('kia', 'Sportage', 2021), ids: ['wash-nano', 'wheels-protect'], status: 'delivered', daysAgo: 4, pay: 'taly' }),
      mkJob({ customer: { name: 'Mariam', phone: '96599990003' }, car: car('mercedes', 'G-Class', 2022), ids: ['polish-hero', 'glass-global'], status: 'delivered', daysAgo: 3, pay: 'knet' }),
      mkJob({ customer: { name: 'Jassim', phone: '96599990010' }, car: car('nissan', 'Patrol', 2021), ids: ['oil-jp', 'mech-check'], status: 'delivered', daysAgo: 2, pay: 'cash' }),
      mkJob({ customer: { name: 'Dana', phone: '96599990011' }, car: car('hyundai', 'Elantra', 2020), ids: ['wash-detail'], status: 'delivered', daysAgo: 1, pay: 'knet' })
    ];
    write(K.jobs, jobs);
    const leads = [{ id: nextId('L', 0), createdAt: new Date(now - 30 * MIN).toISOString(), status: 'new', name: 'Abdullah', phone: '96599990006', carText: 'Hyundai Sonata 2019', car: car('hyundai', 'Sonata', 2019), services: ['Wheel Protection – Weighter'], when: 'This week', notes: 'Wants it done before the weekend.', lang: 'en' }];
    write(K.leads, leads);
    addMockRequests(); backfillReceipts(); localStorage.setItem(K.seeded, '1'); emit();
    return true;
  }
  /* Demo only: six customer requests waiting for the owner's approval, spread over the coming days. Added once per browser (flag hw3_mockreq). */
  function addMockRequests() {
    localStorage.setItem('hw3_mockreq', '1');
    const car = (mk, md, y) => HW.makeCar(mk, md, y);
    const svc = (ids, c) => ids.map((pid) => { const p = HW.findProduct(pid); return { pid, qty: 1, sel: {}, price: HW.priceFor(p, c) }; });
    const rows = [
      ['Khaled', '96550010001', car('toyota', 'Corolla', 2020), ['wash-detail'], 'knet', 'أفضّل الفترة الصباحية'],
      ['Sara', '96550010002', car('lexus', 'RX', 2022), ['polish-hero', 'wash-nano'], 'apple', ''],
      ['Yaqoub', '96550010003', car('nissan', 'Patrol', 2021), ['ppf-front'], 'deema', 'Please call before the appointment'],
      ['Dana', '96550010004', car('kia', 'Sportage', 2021), ['oil-jp', 'mech-check'], 'cash', ''],
      ['Meshal', '96550010005', car('bmw', 'M3', 2021), ['thermal-a'], 'taly', 'Need it done in one day'],
      ['Hanan', '96550010006', car('mazda', 'CX-5', 2020), ['glass-global', 'wheels-protect'], 'knet', '']
    ];
    const jobs = allJobs(), now = Date.now(); let day = 1, n = 0;
    rows.forEach((r, i) => {
      let hrs = [];
      while (!hrs.length && day < 40) { const d = new Date(now + day * 86400000); r.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; hrs = HW.sched.slotHours(r.date); if (!hrs.length) day++; }
      const h = hrs[(i * 2) % hrs.length], appt = new Date(`${r.date}T${String(h).padStart(2, '0')}:00:00`);
      const items = svc(r[3], r[2]), dur = HW.cartDuration(items, r[2]), created = new Date(now - (i + 1) * 41 * 60000).toISOString();
      jobs.unshift({
        id: nextId('J', 1000), userId: null, customer: { name: r[0], phone: r[1] }, car: r[2], items, total: items.reduce((s, it) => s + it.price, 0), durationMin: dur,
        appointment: { date: r.date, time: `${String(h).padStart(2, '0')}:00` }, startFrom: appt.toISOString(), status: 'pending', createdAt: created, receivedAt: null, startedAt: null,
        etaAt: HW.sched.addWork(appt, dur).toISOString(), readyAt: null, deliveredAt: null, bay: null,
        notes: r[5], payment: r[4], paid: false, paidAt: null, internalNote: '', lang: 'ar', updates: [{ id: uid('n'), at: created, kind: 'status', status: 'pending' }], approvals: []
      });
      n++; if (i % 2) day++;
    });
    write(K.jobs, jobs); return n;
  }
  async function resetDemo() { needOwner(); localStorage.removeItem(K.seeded); localStorage.removeItem('hw3_mult'); localStorage.removeItem('hw3_prices'); await seedDemo(true); return true; }
  async function wipeAll() { needOwner(); ['users', 'session', 'jobs', 'leads', 'seq', 'receipts'].forEach((k) => localStorage.removeItem(K[k])); localStorage.setItem(K.seeded, '1'); emit(); }

  const SEED_READY = (HW.CONFIG.demoMode ? Promise.resolve().then(() => seedDemo()).then(() => { if (!localStorage.getItem('hw3_mockreq') && localStorage.getItem(K.seeded)) { addMockRequests(); emit(); } }) : Promise.resolve()).then(() => { backfillReceipts(); });

  HW.STAGES = STAGES; HW.ACTIVE = ACTIVE; HW.OPEN = OPEN;
  HW.jobProgress = jobProgress;
  HW.api = {
    ready: SEED_READY, normPhone, onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    register, login, logout, me, saveCar, removeCar,
    staffOk, staffLogin, staffLogout, ownerOk, ownerLogin, ownerLogout, ownerInfo, changeOwner, listUsers, setPaid, issueReceipt, voidReceipt, listReceipts, getReceipt, getJobReceipt, setInternalNote, rescheduleJob, deleteJob, approveJob, declineJob, updateJob,
    slots, createJob, listJobs, getJob, setStatus, adjustEta, assignBay, addUpdate, requestApproval, decideApproval, cancelJob,
    addLead, listLeads, setLeadStatus, seedDemo, resetDemo, wipeAll, remainingMin
  };
})();
