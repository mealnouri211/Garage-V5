import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import datetime, json
BASE=os.environ.get('HW_BASE','http://localhost:8765/')
errs=[]
def ok(c,m):
    print(('PASS ' if c else 'FAIL ')+m)
    if not c: errs.append(m)
D=lambda n:(datetime.date.today()+datetime.timedelta(days=n)).isoformat()
d1,d2,d3=D(1),D(2),D(3)
def jobs(pg): return json.loads(pg.evaluate("localStorage.getItem('hw3_jobs')"))
FREE="""async ([d,skip])=>{const r=await HW.api.slots(d);const hs=Object.keys(r.usage).map(Number).filter(h=>r.usage[h]<r.bays);return String(hs[skip||0]).padStart(2,'0')+':00'}"""
def owner_login(pg):
    pg.goto(BASE+'login.html?out=1'); pg.wait_for_selector('#aPhone'); pg.evaluate("sessionStorage.clear()")
    pg.fill('#aPhone','owner'); pg.fill('#aPw','owner1234'); pg.click('#authForm button[type=submit]'); pg.wait_for_url('**/admin.html'); pg.wait_for_selector('.acct-head')
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':1280,'height':900}, locale='en-US'); ctx.add_init_script("if(!localStorage.getItem('hw_lang'))localStorage.setItem('hw_lang','\"en\"')")
    pg=ctx.new_page(); logs=[]
    pg.on('console', lambda m: logs.append(m.text) if m.type=='error' else None); pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    # ---- customer makes a booking -> pending
    pg.goto(BASE+'login.html'); pg.click('#fillDemo'); pg.click('#authForm button[type=submit]'); pg.wait_for_url('**/account.html')
    T1=pg.evaluate(FREE,[d1,0]); T2=pg.evaluate(FREE,[d2,0]); T3=pg.evaluate(FREE,[d1,1])
    jid=pg.evaluate("""async ([d,t])=>{const j=await HW.api.createJob({items:[{pid:'wash-basic',qty:1,sel:{},price:5}],car:HW.makeCar('toyota','Camry',2022),appointment:{date:d,time:t},notes:'please be gentle',payment:'cash',lang:'en'});return j.id}""", [d1,T1])
    j=[x for x in jobs(pg) if x['id']==jid][0]; ok(j['status']=='pending','customer booking is saved as pending')
    pg.goto(BASE+f'job.html?id={jid}&new=1'); pg.wait_for_selector('.job-head'); t=pg.inner_text('body')
    ok('Awaiting confirmation' in t and 'booking request was sent' in t,'customer sees awaiting-confirmation + request-sent banner')
    ok(pg.locator('#cancelBtn').count()==1,'customer can withdraw a pending request')
    usage=pg.evaluate("async ([d,t])=>(await HW.api.slots(d)).usage[Number(t.slice(0,2))]", [d1,T1]); ok(usage>=1,'pending request holds its time slot (usage %s)'%usage)
    pg.goto(BASE+'account.html'); pg.wait_for_selector('.jobcard'); ok('Awaiting confirmation' in pg.inner_text('#accountRoot'),'account list shows the pending request')
    # a second request to decline later
    jid2=pg.evaluate("""async ([d,t])=>{const j=await HW.api.createJob({items:[{pid:'wash-nano',qty:1,sel:{},price:8}],car:HW.makeCar('toyota','Land Cruiser',2023),appointment:{date:d,time:t},notes:'',payment:'knet',lang:'en'});return j.id}""", [d2,T2])
    # ---- owner
    owner_login(pg)
    ok(pg.locator('#site-header').count()==0 and pg.locator('.footer').count()==0 and pg.locator('.fab').count()==0,'admin.html has no site header / footer / whatsapp')
    ok(pg.locator('.lang-btn').count()==1 and pg.locator('[data-act=a-theme]').count()==1 and pg.locator('#langBtn').count()==0,'exactly one language button and one theme button')
    ok('a_' not in pg.inner_text('body') and 'tab_' not in pg.inner_text('body'),'no raw translation keys visible')
    pg.click('[data-tab=schedule]'); pg.wait_for_selector('.sched__bar')
    ok(pg.locator('.tabs2 [data-tab=schedule] .dotn').count()==1,'schedule tab shows pending badge')
    pg.wait_for_selector('.req'); ok(pg.locator('[data-sub=appts].active').count()==1 and pg.locator('[data-sub=requests]').count()==0,'requests are inside the Appointments tab')
    n=pg.locator('.req').count(); ok(n==8,'requests list shows 6 mock + 2 new = %d'%n)
    ok(pg.locator('.req', has_text='please be gentle').count()==1,'request shows customer notes')
    # approve first with moved time
    card=pg.locator('.req', has_text=jid); pg.wait_for_function("document.querySelector('[data-rtime]').options.length>0")
    card.locator('[data-rdate]').fill(d3); card.locator('[data-rdate]').dispatch_event('change'); pg.wait_for_function("(id)=>{const s=document.querySelector(`[data-rtime='${id}']`);return s&&s.options.length>0&&!s.disabled}", arg=jid)
    pg.select_option(f"[data-rtime='{jid}']", index=1)
    card.locator('[data-act=approve]').click(); pg.wait_for_timeout(700)
    j=[x for x in jobs(pg) if x['id']==jid][0]; ok(j['status']=='booked' and j['appointment']['date']==d3,'approve -> booked at the changed date (%s %s)'%(j['status'],j['appointment']))
    ok(pg.locator('.req', has_text=jid).count()==0,'approved request leaves the requests list')
    pg.locator('.req', has_text=jid2).locator('[data-act=decline]').click(); pg.wait_for_timeout(700)
    ok([x for x in jobs(pg) if x['id']==jid2][0]['status']=='cancelled','decline -> cancelled')
    # ---- add / edit / delete appointment
    pg.click('[data-sub=walkin]'); pg.wait_for_selector('#walkinHost .pk'); ok(pg.locator('.modal').count()==0,'walk-in tab shows the car picker inline')
    pg.click('#walkinHost .pk[data-make=toyota]'); pg.click('#walkinHost .pk[data-model="Camry"]')
    if pg.locator('#walkinHost [data-done]').count(): pg.click('#walkinHost [data-done]')
    pg.wait_for_selector('#apName'); pg.fill('#apName','Edit Me'); pg.fill('#apPhone','55512345'); pg.check('.aprow >> nth=0 >> input[type=checkbox]')
    pg.fill('#apDate',d1); pg.dispatch_event('#apDate','change'); pg.wait_for_function("document.querySelector('#apTime').options.length>0 && !document.querySelector('#apTime').disabled")
    pg.click('#apGo'); pg.wait_for_selector('.sched__row'); row=pg.locator('.sched__row', has_text='Edit Me'); ok(row.count()==1,'appointment added (booked directly)')
    ok([x for x in jobs(pg) if x['customer']['name']=='Edit Me'][0]['status']=='booked','owner-added appointment is booked, not pending')
    row.locator('[data-act=edit-appt]').click(); pg.wait_for_selector('#apName'); ok(pg.input_value('#apName')=='Edit Me' and pg.locator('.aprow input[type=checkbox]:checked').count()==1,'edit dialog is pre-filled')
    pg.fill('#apName','Edited Name'); pg.check('.aprow >> nth=1 >> input[type=checkbox]'); pg.fill('#apDate',d2); pg.dispatch_event('#apDate','change')
    pg.wait_for_function("document.querySelector('#apTime').options.length>0 && !document.querySelector('#apTime').disabled"); pg.select_option('#apTime', index=2)
    pg.click('#apGo'); pg.wait_for_selector('.modal', state='detached'); pg.wait_for_timeout(400)
    e=[x for x in jobs(pg) if x['customer']['name']=='Edited Name']; ok(len(e)==1 and len(e[0]['items'])==2 and e[0]['appointment']['date']==d2,'edit saved: name, services, date')
    ok(abs(e[0]['total']-sum(i['price'] for i in e[0]['items']))<1e-6,'total recomputed')
    pg.locator('.sched__row', has_text='Edited Name').locator('[data-act=del-appt]').click(); pg.wait_for_timeout(600)
    ok(not [x for x in jobs(pg) if x['customer']['name']=='Edited Name'],'delete from the row works')
    # edit from drawer
    pg.locator('.sched__row').first.click(); pg.wait_for_selector('.drawer'); ok(pg.locator('.drawer [data-act=edit-appt]').count()==1,'drawer has Edit button')
    pg.click('.drawer [data-close].modal__x'); 
    # ---- settings: approval off
    pg.click('[data-tab=settings]'); ok(pg.locator('#sApprove').count()==0,'settings no longer has the approval switch')
    pg.goto(BASE+'login.html?out=1'); pg.wait_for_selector('#fillDemo'); pg.click('#fillDemo'); pg.click('#authForm button[type=submit]'); pg.wait_for_url('**/account.html')
    jid3=pg.evaluate("""async ([d,t])=>{const j=await HW.api.createJob({items:[{pid:'wash-basic',qty:1,sel:{},price:5}],car:HW.makeCar('toyota','Camry',2022),appointment:{date:d,time:t},notes:'',payment:'cash',lang:'en'});return j.id}""", [d1,T3])
    ok([x for x in jobs(pg) if x['id']==jid3][0]['status']=='pending','every customer booking needs approval')
    # ---- guard: customer cannot approve
    pg.evaluate('sessionStorage.clear()'); r=pg.evaluate("""async (id)=>{try{await HW.api.approveJob(id,{});return 'allowed'}catch(e){return e.code||'err'}}""", jid3); ok(r!='allowed','customer cannot use approve')
    print('console errors:',logs)
    ctx.close()
    c2=b.new_context(viewport={'width':390,'height':844}, locale='ar-KW'); m=c2.new_page(); l2=[]; m.on('pageerror', lambda e: l2.append(str(e)))
    m.goto(BASE+'login.html'); m.fill('#aPhone','owner'); m.fill('#aPw','owner1234'); m.click('#authForm button[type=submit]'); m.wait_for_url('**/admin.html'); m.wait_for_selector('.acct-head')
    m.click('[data-tab=schedule]'); m.wait_for_selector('.req'); m.wait_for_timeout(500)
    ok(not m.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth"),'admin mobile AR requests no overflow'); m.screenshot(path='/tmp/shots/m_req_ar.png')
    m.click('[data-sub=appts]'); m.wait_for_timeout(400); m.screenshot(path='/tmp/shots/m_sched_ar2.png', full_page=False)
    print('mobile errors',l2); b.close()
print('FAILS',errs)
