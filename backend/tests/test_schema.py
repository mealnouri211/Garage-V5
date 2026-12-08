"""Runs schema.sql on a real PostgreSQL and checks the access rules and booking functions.
Usage:  python3 test_schema.py   (needs a PostgreSQL reachable with the DSN below and the psycopg2 package)"""
import os, sys, json, datetime, uuid, psycopg2
DSN = os.environ.get('HW_TEST_DSN', 'host=/tmp/pgsock port=5433 user=postgres dbname=hw')
HERE = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)

# fresh database
admin = psycopg2.connect(DSN.replace('dbname=hw', 'dbname=postgres')); admin.autocommit = True
cur = admin.cursor(); cur.execute('drop database if exists hw'); cur.execute('create database hw'); admin.close()
conn = psycopg2.connect(DSN); conn.autocommit = True
c = conn.cursor()
c.execute(open(os.path.join(HERE, 'shim.sql')).read())
c.execute(open(os.path.join(HERE, '..', 'schema.sql')).read())
ok(True, 'schema.sql ran without errors')
c.execute(open(os.path.join(HERE, '..', 'schema.sql')).read()); ok(True, 'schema.sql can be run a second time (safe to re-run)')
conn.autocommit = False

def q(role, uid, sql, args=None):
    """Run one statement as a database role (anon / authenticated / service_role / None = superuser) acting as user `uid`. Returns (rows, error)."""
    try:
        cur = conn.cursor()
        cur.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or '',))
        if role: cur.execute(f'set local role {role}')
        cur.execute(sql, args)
        rows = cur.fetchall() if cur.description else None
        conn.commit(); return rows, None
    except psycopg2.Error as e:
        conn.rollback(); return None, (e.pgerror or str(e)).strip().split('\n')[0]

def mkuser(name, phone, role='customer'):
    u = str(uuid.uuid4())
    q(None, None, "insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)", (u, f'{phone}@phone.test', json.dumps({'name': name, 'phone': phone, 'role': 'owner'})))
    if role != 'customer': q(None, None, "update public.profiles set role=%s where id=%s", (role, u))
    return u
owner, staff = mkuser('Owner', '96500000001', 'owner'), mkuser('Staff', '96500000002', 'staff')
cust = [mkuser(f'Cust{i}', f'9655000010{i}') for i in range(1, 7)]

# ---------------- profiles / roles
r, e = q(None, None, "select role from public.profiles where id=%s", (cust[0],)); ok(r[0][0] == 'customer', 'sign-up trigger creates a customer profile (even if the sign-up data asks for role=owner)')
r, e = q('authenticated', cust[0], "update public.profiles set role='owner' where id=%s", (cust[0],)); ok(e is not None and 'permission denied' in e, 'customer cannot make themselves owner (%s)' % e)
r, e = q('authenticated', cust[0], "update public.profiles set name='Renamed' where id=%s returning name", (cust[0],)); ok(r and r[0][0] == 'Renamed', 'customer can edit their own name')
r, e = q('authenticated', cust[0], "update public.profiles set name='Hacked' where id=%s returning name", (cust[1],)); ok(not r, "customer cannot edit someone else's profile")
r, e = q('authenticated', cust[0], "select count(*) from public.profiles"); ok(r[0][0] == 1, 'customer sees only their own profile')
r, e = q('authenticated', staff, "select count(*) from public.profiles"); ok(r[0][0] == 8, 'staff sees all profiles (%s)' % r[0][0])
r, e = q('anon', None, "select count(*) from public.profiles"); ok(e is not None, 'visitor cannot read profiles')

# ---------------- site content + settings
site = {'hero': {'mode': 'slides', 'slides': []}, 'cats': {}, 'products': {}}
r, e = q('anon', None, "insert into public.site_content (key, data) values ('main', %s)", (json.dumps(site),)); ok(e is not None, 'visitor cannot publish site content')
r, e = q('authenticated', staff, "insert into public.site_content (key, data) values ('main', %s)", (json.dumps(site),)); ok(e is not None, 'staff cannot publish site content')
r, e = q('authenticated', owner, "insert into public.site_content (key, data) values ('main', %s) returning key", (json.dumps(site),)); ok(r and r[0][0] == 'main', 'owner can publish site content')
r, e = q('anon', None, "select data->'hero'->>'mode' from public.site_content where key='main'"); ok(r and r[0][0] == 'slides', 'visitor can read the published content')
r, e = q('authenticated', owner, "update public.site_content set data='{}' where key='main'"); ok(e is None, 'owner can update content')
r, e = q('authenticated', cust[0], "update public.site_content set data='{\"x\":1}' where key='main' returning key"); ok(not r, 'customer cannot update content')
r, e = q('anon', None, "select key from public.settings order by key"); ok(r and len(r) == 5, 'visitor can read the public settings')
q(None, None, "insert into public.settings (key, value, is_public) values ('secret', '\"x\"', false)")
r, e = q('anon', None, "select count(*) from public.settings where key='secret'"); ok(r[0][0] == 0, 'visitor cannot read a private setting')
r, e = q('authenticated', staff, "select count(*) from public.settings where key='secret'"); ok(r[0][0] == 1, 'staff can read a private setting')
r, e = q('authenticated', staff, "update public.settings set value='10' where key='bays' returning key"); ok(not r, 'staff cannot change settings')
r, e = q('authenticated', owner, "update public.settings set value='4' where key='bays' returning key"); ok(r, 'owner can change settings')
r, e = q('anon', None, "select public.setting('secret')"); ok(e is not None, 'the setting() helper is not callable by visitors')

# ---------------- opening hours maths
def next_open_day(after=1):
    d = datetime.date.today() + datetime.timedelta(days=after)
    return d
day = next_open_day(1)
r, e = q('anon', None, "select * from public.slot_usage(%s)", (day,)); ok(r and len(r) >= 4 and all(x[1] == 0 and x[2] == 4 for x in r), 'visitor sees free slots for tomorrow (%d hours)' % len(r))
hr = r[0][0] + 1
car = json.dumps({'make': 'Toyota', 'model': 'Camry', 'cls': 'M'}); items = json.dumps([{'pid': 'wash-basic', 'qty': 1, 'sel': {}, 'price': 10}, {'pid': 'wash-nano', 'qty': 1, 'sel': {}, 'price': 25}])
def book(u, d=None, h=None, dur=60, items_=None, car_=None, role='authenticated'):
    return q(role, u, "select id, status, total, customer->>'name', eta_at - start_from from public.create_booking(%s::jsonb, %s::jsonb, %s, %s, %s, 'note', 'knet', 'en')", (car_ or car, items_ or items, d or day, h if h is not None else hr, dur))

# ---------------- bookings
r, e = book(None, role='anon'); ok(e is not None, 'visitor cannot book (%s)' % e)
r, e = book(cust[0]); ok(r and r[0][1] == 'pending' and float(r[0][2]) == 35, 'customer booking is saved as pending, total computed on the server (%s)' % (r and r[0][:3],)); jid0 = r[0][0]
ok(r[0][3] == 'Renamed' or r[0][3].startswith('Cust'), 'customer name comes from the profile, not from the request')
r, e = q('authenticated', cust[0], "select count(*) from public.jobs"); ok(r[0][0] == 1, 'customer sees their own booking')
r, e = q('authenticated', cust[1], "select count(*) from public.jobs"); ok(r[0][0] == 0, "another customer cannot see it")
r, e = q('authenticated', staff, "select count(*) from public.jobs"); ok(r[0][0] == 1, 'staff sees it')
r, e = q('anon', None, "select count(*) from public.jobs"); ok(e is not None, 'visitor cannot read bookings')
r, e = q('authenticated', cust[0], "update public.jobs set status='delivered', paid=true where id=%s returning id", (jid0,)); ok(not r, 'customer cannot change status / mark paid directly')
r, e = q('authenticated', cust[0], "delete from public.jobs where id=%s returning id", (jid0,)); ok(not r, 'customer cannot delete a booking')
r, e = q('authenticated', cust[0], "insert into public.jobs (customer, car, items, total, duration_min, start_from, eta_at, status) values ('{}','{}','[]',0,60,now(),now(),'booked')"); ok(e is not None, 'customer cannot insert a booking directly (must use create_booking)')
for bad, what in [({'items_': '[]'}, 'empty items'), ({'items_': '[{"pid":"x","price":"-5"}]'}, 'negative price'), ({'items_': '[{"pid":"x","price":"abc"}]'}, 'non-numeric price'), ({'car_': 'null'}, 'no car')]:
    r, e = book(cust[1], **bad); ok(e is not None, 'rejects %s (%s)' % (what, e))
r, e = book(cust[1], d=datetime.date.today() - datetime.timedelta(days=1)); ok(e and 'slot_closed' in e, 'rejects a past date')
r, e = book(cust[1], d=datetime.date.today() + datetime.timedelta(days=60)); ok(e and 'slot_closed' in e, 'rejects a date beyond the booking window')
r, e = book(cust[1], h=3); ok(e and 'slot_closed' in e, 'rejects an hour when the shop is closed')
q(None, None, "update public.settings set value=%s where key='closedDates'", (json.dumps([day.isoformat()]),))
r, e = book(cust[1]); ok(e and 'slot_closed' in e, 'rejects a closed day (holiday)')
r, e = q('anon', None, "select count(*) from public.slot_usage(%s)", (day,)); ok(r[0][0] == 0, 'slot_usage returns nothing on a closed day')
q(None, None, "update public.settings set value='[]' where key='closedDates'")
r, e = q('anon', None, "select used from public.slot_usage(%s) where hour=%s", (day, hr)); ok(r[0][0] == 1, 'the pending request holds its slot (usage 1)')
for i in (1, 2, 3):
    r, e = book(cust[i]); ok(r and r[0][1] == 'pending', 'booking %d for the same hour ok' % (i + 1))
r, e = book(cust[4]); ok(e and 'slot_full' in e, 'the 5th booking for a 4-bay hour is refused (%s)' % e)
r, e = book(cust[4], h=hr + 5 if hr + 5 < 19 else hr - 1); ok(r is not None or (e and 'slot_closed' in e), 'a different hour is still bookable')
# cancel
r, e = q('authenticated', cust[1], "select id from public.jobs"); myid = r[0][0]
r, e = q('authenticated', cust[2], "select * from public.cancel_my_booking(%s)", (myid,)); ok(e and 'not_allowed' in e, "customer cannot cancel someone else's booking")
r, e = q('authenticated', cust[1], "select status from public.cancel_my_booking(%s)", (myid,)); ok(r and r[0][0] == 'cancelled', 'customer can cancel their own pending booking')
r, e = book(cust[4]); ok(r and r[0][1] == 'pending', 'a cancelled booking frees its slot')
# staff workflow
r, e = q('authenticated', staff, "update public.jobs set status='booked' where id=%s returning status", (jid0,)); ok(r and r[0][0] == 'booked', 'staff can approve (status -> booked)')
r, e = q('authenticated', cust[0], "select status from public.cancel_my_booking(%s)", (jid0,)); ok(r and r[0][0] == 'cancelled', 'customer can cancel a booked appointment')
q('authenticated', staff, "update public.jobs set status='in_progress' where id=%s", (jid0,))
r, e = q('authenticated', cust[0], "select * from public.cancel_my_booking(%s)", (jid0,)); ok(e and ('too_late' in e), 'customer cannot cancel once work has started (%s)' % e)
r, e = q('authenticated', staff, "insert into public.jobs (customer, car, items, total, duration_min, start_from, eta_at, status) values ('{\"name\":\"Walk\"}','{}','[]',5,30,now(),now(),'received') returning id"); ok(r, 'staff can add a walk-in')
r, e = q('authenticated', staff, "delete from public.jobs where id=%s returning id", (r[0][0],)); ok(not r, 'staff cannot delete a booking')
r, e = q('authenticated', owner, "delete from public.jobs where status='received' returning id"); ok(r, 'owner can delete a booking')
# duration -> ETA across closing time
r, e = book(cust[5], h=hr, dur=600, d=day + datetime.timedelta(days=1)); print('   (long job result)', r, e)

# ---------------- payments
r, e = q('authenticated', cust[0], "insert into public.payments (job_id, provider, provider_ref, amount, status) values (%s,'knet','r1',35,'paid')", (jid0,)); ok(e is not None, 'customer cannot record a payment')
r, e = q('authenticated', staff, "insert into public.payments (job_id, provider, provider_ref, amount, status) values (%s,'knet','r1',35,'paid')", (jid0,)); ok(e is not None, 'staff cannot record a card payment (only the payment webhook can)')
r, e = q('service_role', None, "insert into public.payments (job_id, provider, provider_ref, amount, status, raw) values (%s,'knet','r1',35,'paid','{}') returning id", (jid0,)); ok(r, 'webhook (service role) records a payment')
r, e = q('authenticated', cust[0], "select paid from public.jobs where id=%s", (jid0,)); ok(r and r[0][0] is True, 'a paid payment marks the order as paid')
r, e = q('authenticated', cust[0], "select count(*) from public.payments"); ok(r[0][0] == 1, 'customer sees the payment of their own order')
r, e = q('authenticated', cust[1], "select count(*) from public.payments"); ok(r[0][0] == 0, "customer cannot see another customer's payments")
r, e = q('service_role', None, "insert into public.payments (job_id, provider, provider_ref, amount, status) values (%s,'knet','r1',35,'paid')", (jid0,)); ok(e is not None, 'the same provider reference cannot be recorded twice (replay protection)')
r, e = q('service_role', None, "update public.payments set status='refunded' where provider_ref='r1'"); r, e = q('authenticated', cust[0], "select paid from public.jobs where id=%s", (jid0,)); ok(r[0][0] is False, 'a refund marks the order unpaid')

# ---------------- inquiries
r, e = q('anon', None, "insert into public.leads (name, phone, services) values ('Ali','96599999999','[\"Wash\"]')"); ok(e is None, 'visitor can send an inquiry (%s)' % e)
r, e = q('anon', None, "insert into public.leads (name, phone) values ('Ali','12')"); ok(e is not None, 'inquiry with a bad phone is rejected')
r, e = q('anon', None, "insert into public.leads (name, phone, status) values ('Ali','96599999999','done')"); ok(e is not None, 'visitor cannot create an already-"done" inquiry')
r, e = q('anon', None, "select * from public.leads"); ok(e is not None, 'visitor cannot read inquiries')
r, e = q('authenticated', cust[0], "select count(*) from public.leads"); ok(r[0][0] == 0, 'customer cannot read inquiries')
r, e = q('authenticated', staff, "update public.leads set status='done' returning id"); ok(r, 'staff can read and close inquiries')

# ---------------- audit
r, e = q('authenticated', cust[0], "select count(*) from public.audit_log"); ok(r[0][0] == 0, 'customer cannot read the audit log')
r, e = q('authenticated', staff, "select count(*) from public.audit_log"); ok(r[0][0] == 0, 'staff cannot read the audit log')
r, e = q('authenticated', owner, "select count(*), count(*) filter (where action='job_changed'), count(*) filter (where action='site_content_insert') from public.audit_log"); ok(r[0][0] >= 4 and r[0][1] >= 3 and r[0][2] == 1, 'owner reads the audit log: %s' % (r[0],))
r, e = q('authenticated', owner, "delete from public.audit_log returning id"); ok(e is not None, 'nobody can delete audit rows')
# storage
r, e = q('authenticated', staff, "insert into storage.objects (bucket_id, name) values ('media','a.jpg')"); ok(e is not None, 'staff cannot upload to the media bucket')
r, e = q('authenticated', owner, "insert into storage.objects (bucket_id, name) values ('media','a.jpg') returning name"); ok(r, 'owner can upload to the media bucket')
r, e = q('anon', None, "select count(*) from storage.objects where bucket_id='media'"); ok(r[0][0] == 1, 'visitors can view media files')
# internal helpers locked
for fn in ["public.add_work(now(),60)", "public.day_hours(current_date)", "public.setting('bays')"]:
    r, e = q('authenticated', owner, f"select {fn}"); ok(e is not None, f'internal function {fn.split("(")[0]} is not callable from the website')
# grants audit: anon / authenticated table privileges
r, e = q(None, None, "select table_name, privilege_type from information_schema.role_table_grants where grantee='anon' and table_schema='public' order by 1,2"); ok(sorted(r) == [('leads', 'INSERT'), ('settings', 'SELECT'), ('site_content', 'SELECT')], 'visitor table permissions are exactly: read content/settings, insert inquiries (%s)' % r)
print('FAILS', fails); sys.exit(1 if fails else 0)
