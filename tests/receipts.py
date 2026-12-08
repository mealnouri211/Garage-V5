import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import json, csv, io, re, datetime as dt, os
BASE=os.environ.get('HW_BASE','http://localhost:8765/')
errs=[]
def ok(c,m):
    print(('PASS ' if c else 'FAIL ')+m)
    if not c: errs.append(m)
KW=dt.timezone(dt.timedelta(hours=3))
def loc(iso): return dt.datetime.fromisoformat(iso.replace('Z','+00:00')).astimezone(KW)
def owner_login(pg):
    pg.goto(BASE+'login.html?out=1'); pg.wait_for_selector('#aPhone'); pg.evaluate("sessionStorage.clear()")
    pg.fill('#aPhone','owner'); pg.fill('#aPw','owner1234'); pg.click('#authForm button[type=submit]'); pg.wait_for_url('**/admin.html'); pg.wait_for_selector('.acct-head')
def receipts(pg): return pg.evaluate("JSON.parse(localStorage.getItem('hw3_receipts')||'[]')")
def bounds(period, a):
    a=a.replace(hour=0,minute=0,second=0,microsecond=0)
    if period=='daily': return a, a+dt.timedelta(days=1)
    if period=='weekly':
        f=a-dt.timedelta(days=(a.weekday()+1)%7); return f, f+dt.timedelta(days=7)   # Sunday start
    if period=='monthly':
        f=a.replace(day=1); n=(f.replace(day=28)+dt.timedelta(days=4)).replace(day=1); return f,n
    return a.replace(month=1,day=1), a.replace(year=a.year+1,month=1,day=1)
def expect(rs, period, a):
    f,t=bounds(period,a)
    inr=[r for r in rs if f<=loc(r['issuedAt'])<t]
    return [r for r in inr if not r['void']], [r for r in inr if r['void']]
def read_csv(path):
    raw=open(path,'rb').read(); txt=raw.decode('utf-8')
    return raw[:3]==b'\xef\xbb\xbf', list(csv.reader(io.StringIO(txt.lstrip('﻿'))))
def parse(rows):
    """return dict: summary values, customers [(name, [receipt rows], totalrow)], grand, voided rows"""
    i=[k for k,r in enumerate(rows) if r and r[0].upper() in ('RECEIPTS BY CUSTOMER','الإيصالات حسب العميل')][0]
    out=[];cur=None;grand=None;void=[];mode='c'
    for r in rows[i+2:]:
        if not any(r): continue
        if re.match(r'^(GRAND TOTAL|الإجمالي العام)',r[0]): grand=r; mode='after'; continue
        if mode=='after':
            if re.match(r'^(VOIDED|إيصالات ملغاة)',r[0].upper() if r[0].isascii() else r[0]): mode='void'; continue
            continue
        if mode=='void':
            if r[0].startswith(('Customer','العميل')): continue
            void.append(r); continue
        if re.match(r'^(Customer total|إجمالي العميل)',r[0]): out.append((cur[0][0],cur,r)); cur=None; continue
        cur=(cur or [])+[r] if cur else [r]
        if cur and not isinstance(cur[0],list): cur=[r]
    return out,grand,void
with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':1280,'height':900}, locale='en-US', timezone_id='Asia/Kuwait', accept_downloads=True)
    ctx.add_init_script("if(!localStorage.getItem('hw_lang'))localStorage.setItem('hw_lang','\"en\"')")
    pg=ctx.new_page(); logs=[]
    pg.on('console', lambda m: logs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'Failed to load resource' not in m.text else None); pg.on('pageerror', lambda e: logs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    # ===== 1. workshop board has no footer
    pg.goto(BASE+'index.html'); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(600)
    pg.goto(BASE+'staff.html'); pg.wait_for_selector('#pin'); pg.fill('#pin','1234'); pg.keyboard.press('Enter'); pg.wait_for_selector('.board')
    ok(pg.locator('footer, #site-footer, .footer').count()==0,'workshop board: no footer element')
    for lang in ('en','ar'):
        pg.evaluate("l=>{localStorage.setItem('hw_lang',JSON.stringify(l))}",lang); pg.reload(); pg.wait_for_selector('.board')
        t=pg.inner_text('body')
        ok(not re.search(r'Services & Products|Contact us|الخدمات والمنتجات|©',t),'workshop board %s: none of the footer text is left'%lang)
        ok(pg.evaluate("[...document.querySelectorAll('h4')].every(h=>!/Services|Contact|الخدمات والمنتجات|تواصل معنا/.test(h.textContent)||h.closest('.col'))"),'workshop board %s: no Services/Contacts headings'%lang)
    pg.evaluate("localStorage.setItem('hw_lang','\"en\"')")
    ok(pg.evaluate("document.querySelector('main').getBoundingClientRect().bottom >= document.documentElement.scrollHeight-4"),'workshop board: page ends right after the board')
    # ===== 2. demo history got receipts
    rs=receipts(pg); jobs=pg.evaluate("JSON.parse(localStorage.getItem('hw3_jobs'))")
    paid=[j for j in jobs if j.get('paid')]
    ok(len(rs)==len(paid) and len(rs)>=10,'every paid demo order has a receipt (%d)'%len(rs))
    nos=[r['no'] for r in rs]; ok(len(set(nos))==len(nos) and all(re.fullmatch(r'HW-\d{4}-\d{4}',n) for n in nos),'receipt numbers are unique and HW-YYYY-NNNN')
    ok(all(r['total']==round(r['subtotal']-r['discount'],3) for r in rs),'receipt arithmetic: subtotal - discount = total')
    byj={j['id']:j for j in jobs}
    ok(all(abs(r['total']-byj[r['jobId']]['total'])<0.0005 for r in rs),'receipt totals equal the order totals')
    seqs=[r['seq'] for r in sorted(rs,key=lambda r:r['issuedAt'])]; ok(seqs==sorted(seqs),'numbers rise with payment date')
    # ===== 3. owner: sales tab
    owner_login(pg)
    tabs=pg.eval_on_selector_all('.tabs2--scroll [data-tab]','els=>els.map(e=>e.dataset.tab)')
    ok(tabs[:3]==['overview','orders','sales'],'Sales tab sits after Orders %s'%tabs)
    pg.click('[data-tab=sales]'); pg.wait_for_selector('.rctable')
    ok('rc_' not in pg.inner_text('body') and 'a_t_sales' not in pg.inner_text('body'),'no raw translation keys on Sales tab')
    now=dt.datetime.now(KW)
    def screen_total(): return pg.inner_text('.kpis .kpi:nth-child(1) b')
    ok(pg.locator('.chip.active').inner_text()=='Monthly','default view is Monthly')
    # old random exports are gone
    pg.click('[data-tab=orders]'); pg.wait_for_selector('.otable')
    html=pg.content()
    ok('csv-orders' not in html and 'csv-cust' not in html,'orders list: old CSV button removed')
    pg.click('[data-tab=customers]'); pg.wait_for_selector('.otable'); ok('csv-cust' not in pg.content(),'customers: old CSV button removed')
    pg.click('[data-tab=settings]'); pg.wait_for_selector('#sB_nameEn'); ok('export-all' not in pg.content(),'settings: JSON export removed')
    # ===== 4. issue a receipt from the order drawer
    pg.click('[data-tab=orders]'); pg.wait_for_selector('.otable')
    row=pg.locator('tr[data-open="J-1006"]'); row.click(); pg.wait_for_selector('.drawer')
    ok('No receipt yet' in pg.inner_text('.drawer'),'drawer: unpaid order says no receipt yet')
    pg.click('[data-act=rc-pay]'); pg.wait_for_selector('.rcdlg')
    ok('32.500' in pg.inner_text('#rcT'),'dialog shows amount to collect 32.500 (%s)'%pg.inner_text('#rcT'))
    pg.select_option('#rcM','cash'); pg.fill('#rcD','2.5'); pg.fill('#rcN','Paid in cash at the desk')
    ok('30.000' in pg.inner_text('#rcT'),'discount updates the total live (%s)'%pg.inner_text('#rcT'))
    pg.click('#rcGo'); pg.wait_for_selector('.rcdlg__ok')
    newno=pg.inner_text('.rcdlg__ok span'); ok(re.fullmatch(r'HW-\d{4}-\d{4}',newno) is not None,'receipt issued: %s'%newno)
    pg.click('#rcDone'); pg.wait_for_timeout(300)
    r1=[r for r in receipts(pg) if r['no']==newno][0]
    ok(r1['total']==30.0 and r1['discount']==2.5 and r1['method']=='cash' and r1['note']=='Paid in cash at the desk' and r1['issuedBy']=='owner','stored receipt is right')
    ok(pg.evaluate("JSON.parse(localStorage.getItem('hw3_jobs')).find(j=>j.id==='J-1006').paid")==True,'order is now marked paid')
    ok(newno in pg.inner_text('.drawer') and pg.locator('.drawer [data-act=rc-void]').count()==1,'drawer shows receipt number + void button')
    # second receipt for the same order is refused
    res=pg.evaluate("HW.api.issueReceipt('J-1006',{method:'knet'}).then(()=>'issued',e=>e.code)"); ok(res=='already_receipted','cannot issue a second receipt for the same order (%s)'%res)
    # ===== 5. receipt pages
    pg.goto(BASE+f'receipt.html?no={newno}&copy=customer'); pg.wait_for_selector('.rc')
    t=pg.inner_text('.rc')
    ok(newno in t and 'HeroWorks' in t and '30.000' in t and '2.500' in t and '32.500' in t and 'Cash' in t and 'PAID' in t,'customer receipt shows number, business, subtotal, discount, total, method, PAID')
    ok('Paid in cash at the desk' in t and 'Owner copy' not in t and 'Internal' not in t,'customer copy: has the customer note, nothing internal')
    ok('Nissan' in t and 'J-1006' in t and 'Noura' in t,'customer receipt shows car, order and customer')
    pg.screenshot(path='/tmp/rc_customer_a4.png',full_page=True)
    pg.click('[data-copy=owner]'); pg.wait_for_selector('.rc--owner'); t=pg.inner_text('.rc')
    ok('Internal use only' in t and 'Issued by' in t and 'Owner' in t and 'Customer signature' in t,'owner copy has the internal bar, issuer and a signature line')
    pg.screenshot(path='/tmp/rc_owner_a4.png',full_page=True)
    pg.click('[data-fmt=thermal]'); pg.wait_for_selector('.paper--thermal'); ok('80mm' in pg.evaluate("document.getElementById('rcPageSize').textContent"),'thermal format sets the 80 mm page size')
    pg.screenshot(path='/tmp/rc_thermal.png',full_page=True)
    pdf=pg.pdf(prefer_css_page_size=True); open('/tmp/rc_thermal.pdf','wb').write(pdf); ok(len(pdf)>2000,'thermal prints to a PDF')
    pg.click('[data-fmt=a4]'); pg.wait_for_selector('.paper--a4'); pdf=pg.pdf(prefer_css_page_size=True); open('/tmp/rc_a4.pdf','wb').write(pdf)
    import subprocess; pages=subprocess.run(['python3','-c',"import sys;from pypdf import PdfReader;print(len(PdfReader('/tmp/rc_a4.pdf').pages))"],capture_output=True,text=True).stdout.strip()
    ok(pages=='1','A4 receipt fits on one page (%s)'%pages)
    pg.click('[data-act=lang]'); pg.wait_for_selector('.rc[lang=ar]'); t=pg.inner_text('.rc'); ok('إيصال' in t and 'مدفوع' in t and '30.000' in t,'Arabic receipt'); pg.screenshot(path='/tmp/rc_ar.png',full_page=True)
    pg.click('[data-act=lang]'); pg.wait_for_selector('.rc[lang=en]')
    # ===== 6. who can see what
    c2=b.new_context(viewport={'width':900,'height':900}, locale='en-US', timezone_id='Asia/Kuwait'); c2.add_init_script("localStorage.setItem('hw_lang','\"en\"')")
    p2=c2.new_page(); p2.goto(BASE+'receipt.html?no='+newno); p2.wait_for_timeout(1200)
    ok('not found' in p2.inner_text('body').lower() and p2.locator('.rc').count()==0,'signed-out visitor cannot open a receipt')
    # demo customer (owns demo orders, not Noura's)
    p2.goto(BASE+'login.html'); p2.wait_for_selector('#aPhone'); p2.fill('#aPhone','99990001'); p2.fill('#aPw','demo1234'); p2.click('#authForm button[type=submit]'); p2.wait_for_timeout(1000)
    p2.goto(BASE+'receipt.html?no='+newno); p2.wait_for_timeout(1000); ok(p2.locator('.rc').count()==0,"another customer cannot open Noura's receipt")
    mine=[r for r in receipts(p2) if r['customer']['phone']=='96599990001' and not r['void']]
    ok(len(mine)>=2,'demo customer has receipts (%d)'%len(mine))
    p2.goto(BASE+f'receipt.html?no={mine[0]["no"]}&copy=owner'); p2.wait_for_selector('.rc')
    ok(p2.locator('.rc--owner').count()==0 and p2.locator('[data-copy=owner]').count()==0,'customer asking for the owner copy gets the customer copy, no switch')
    ok(p2.locator('[data-act=lang]').count()==1 and 'wa.me' not in p2.content(),'customer sees no staff WhatsApp button')
    jid=mine[0]['jobId']; p2.goto(BASE+f'job.html?id={jid}'); p2.wait_for_selector('.job-head')
    ok(p2.locator(f'a[href*="receipt.html?no={mine[0]["no"]}"]').count()==1,'customer job page links to the receipt')
    p2.close()
    # ===== 7. staff board (PIN only): take payment there, but cannot void
    c3=b.new_context(viewport={'width':1280,'height':900}, locale='en-US', timezone_id='Asia/Kuwait', storage_state=None)
    p3=c3.new_page(); p3.add_init_script("localStorage.setItem('hw_lang','\"en\"')")
    p3.goto(BASE+'staff.html'); p3.wait_for_selector('#pin'); p3.fill('#pin','1234'); p3.keyboard.press('Enter'); p3.wait_for_selector('.board')
    # shares nothing with the other context, so seed happens fresh here; find an unpaid job
    card=p3.locator('.scard',has_text='J-1003').first; card.locator('[data-act=toggle]').first.click()
    p3.locator('.scard',has_text='J-1003').first.locator('[data-act=rc-pay]').click(); p3.wait_for_selector('.rcdlg')
    p3.click('#rcGo'); p3.wait_for_selector('.rcdlg__ok'); sno=p3.inner_text('.rcdlg__ok span')
    ok(p3.locator('.rcdlg a:has-text("Owner copy")').count()==0,'staff (no owner login) is not offered the owner copy')
    p3.click('#rcDone'); p3.wait_for_timeout(300)
    r3=[r for r in receipts(p3) if r['no']==sno][0]; ok(r3['issuedBy']=='staff','staff-issued receipt is marked staff')
    res=p3.evaluate("HW.api.voidReceipt('%s','x').then(()=>'voided',e=>e.code)"%sno); ok(res=='owner_only','staff cannot void a receipt (%s)'%res)
    if p3.locator('.scard.open').count()==0: p3.locator('.scard',has_text='J-1003').first.locator('[data-act=toggle]').first.click()
    ok(p3.locator('.scard a:has-text("%s")'%sno).count()>=1 and p3.locator('.scard [data-act=rc-pay]').count()==0,'staff card now shows the receipt link instead of the payment button')
    c3.close()
    # ===== 8. void flow (owner)
    pg.goto(BASE+'admin.html'); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=orders]'); pg.wait_for_selector('.otable')
    pg.locator('tr[data-open="J-1006"]').click(); pg.wait_for_selector('.drawer')
    pg.click('[data-act=rc-void]'); pg.wait_for_selector('.rcdlg'); pg.click('#rcGo'); ok('reason' in pg.inner_text('#rcE').lower(),'void needs a reason')
    pg.fill('#rcR','Wrong payment method'); pg.click('#rcGo'); pg.wait_for_selector('.rcdlg',state='detached'); pg.wait_for_timeout(400)
    r1=[r for r in receipts(pg) if r['no']==newno][0]; ok(r1['void'] and r1['void']['reason']=='Wrong payment method','receipt voided with reason')
    ok(pg.evaluate("JSON.parse(localStorage.getItem('hw3_jobs')).find(j=>j.id==='J-1006').paid")==False,'order is unpaid again after void')
    ok(newno in pg.inner_text('.drawer') and pg.locator('.drawer [data-act=rc-pay]').count()==1,'drawer lists the voided number and offers a new receipt')
    pg.click('[data-act=rc-pay]'); pg.wait_for_selector('.rcdlg'); pg.click('#rcGo'); pg.wait_for_selector('.rcdlg__ok'); no2=pg.inner_text('.rcdlg__ok span'); pg.click('#rcDone')
    ok(no2!=newno and int(no2[-4:])>int(newno[-4:]),'re-issue gets a NEW number (%s -> %s)'%(newno,no2))
    pg.goto(BASE+f'receipt.html?no={newno}&copy=customer'); pg.wait_for_selector('.rc'); ok(pg.locator('.rc.is-void').count()==1 and 'VOID' in pg.inner_text('.rc') and 'Wrong payment method' in pg.inner_text('.rc'),'voided receipt page shows VOID + reason'); pg.screenshot(path='/tmp/rc_void.png',full_page=True)
    # ===== 9. sales report numbers + CSV for every period
    pg.goto(BASE+'admin.html'); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=sales]'); pg.wait_for_selector('.rctable')
    allr=receipts(pg)
    anchors={'daily':None,'weekly':None,'monthly':None,'yearly':None}
    # daily: pick the day of the latest receipt
    latest=max(allr,key=lambda r:r['issuedAt']); dday=loc(latest['issuedAt'])
    for period,label in (('daily','Daily'),('weekly','Weekly'),('monthly','Monthly'),('yearly','Yearly')):
        pg.click(f'[data-act=rc-period][data-v={period}]')
        pg.fill('#rcDate',dday.strftime('%Y-%m-%d')); pg.wait_for_timeout(250)
        okr,voided=expect(allr,period,dday)
        exp_total=round(sum(r['total'] for r in okr),3)
        shown=pg.inner_text('.kpis .kpi:nth-child(1) b'); cnt=pg.inner_text('.kpis .kpi:nth-child(2) b')
        ok(shown.startswith('%.3f'%exp_total) and int(cnt)==len(okr),'%s: screen total %s / %s receipts = expected %.3f / %d'%(period,shown,cnt,exp_total,len(okr)))
        with pg.expect_download() as d: pg.click('[data-act=rc-csv]')
        dl=d.value; path='/tmp/dl_%s.csv'%period; dl.save_as(path)
        bom,rows=read_csv(path); ok(bom,'%s: CSV starts with the UTF-8 mark (Excel reads Arabic)'%period)
        key={'daily':dday.strftime('%Y-%m-%d'),'weekly':bounds('weekly',dday)[0].strftime('%Y-%m-%d'),'monthly':dday.strftime('%Y-%m'),'yearly':dday.strftime('%Y')}[period]
        ok(dl.suggested_filename==f'heroworks-sales-{period}-{key}.csv','%s: file name %s'%(period,dl.suggested_filename))
        cust,grand,void=parse(rows)
        n_rows=sum(len(c[1]) for c in cust)
        ok(n_rows==len(okr),'%s: every receipt appears once in the CSV (%d)'%(period,n_rows))
        got_nos=sorted(r[2] for c in cust for r in c[1]); ok(got_nos==sorted(r['no'] for r in okr),'%s: the receipt numbers match exactly'%period)
        ok(abs(float(grand[10])-exp_total)<0.0005,'%s: GRAND TOTAL %s = %.3f'%(period,grand[10],exp_total))
        ok(all(abs(sum(float(r[10]) for r in c[1])-float(c[2][10]))<0.0005 for c in cust),'%s: every customer total equals the sum of their receipts'%period)
        ok(abs(sum(float(c[2][10]) for c in cust)-exp_total)<0.0005,'%s: customer totals add up to the grand total'%period)
        names=[c[0] for c in cust]; ok(names==sorted(names,key=str.lower) and len(set(names))==len(names),'%s: customers listed once each, A-Z'%period)
        summ={r[0]:r[1] for r in rows[:16] if len(r)>1}
        ok(summ.get('Receipts')==str(len(okr)) and abs(float(summ.get('Total sales (KD)',-1))-exp_total)<0.0005,'%s: summary block matches (%s)'%(period,{k:v for k,v in summ.items() if k in('Receipts','Total sales (KD)')}))
        ok(len(void)==len(voided),'%s: voided receipts listed separately (%d) and not counted'%(period,len(void)))
        if period in('weekly','monthly','yearly'):
            br=[r for r in rows if r and r[0].upper() in('BY DAY','BY MONTH')]; ok(len(br)==1,'%s: has a %s breakdown'%(period,br[0][0] if br else '-'))
            i=rows.index(br[0]); lines=[]; 
            for r in rows[i+2:]:
                if not any(r): break
                lines.append(r)
            ok(abs(sum(float(r[2]) for r in lines)-exp_total)<0.0005 and sum(int(r[1]) for r in lines)==len(okr),'%s: breakdown adds up to the total'%period)
            ok(len(lines)=={'weekly':7,'monthly':(bounds('monthly',dday)[1]-bounds('monthly',dday)[0]).days,'yearly':12}[period],'%s: breakdown has %d lines'%(period,len(lines)))
        if period=='weekly': ok(bounds('weekly',dday)[0].weekday()==6,'weeks start on Sunday')
    # prev / next
    pg.click('[data-act=rc-period][data-v=monthly]'); l0=pg.inner_text('.rcnav__l'); pg.click('[data-act=rc-prev]'); l1=pg.inner_text('.rcnav__l'); pg.click('[data-act=rc-next]')
    ok(l0!=l1 and pg.inner_text('.rcnav__l')==l0,'prev / next move one month and back (%s <- %s)'%(l1,l0))
    pg.click('[data-act=rc-now]'); pg.click('[data-act=rc-period][data-v=yearly]'); ok(pg.inner_text('.rcnav__l')==str(now.year),'yearly label is the year')
    # empty period
    pg.fill('#rcDate','2020-03-10'); pg.wait_for_timeout(200); ok(pg.inner_text('.kpis .kpi:nth-child(1) b').startswith('0.000'),'empty year shows 0.000')
    with pg.expect_download() as d: pg.click('[data-act=rc-csv]')
    d.value.save_as('/tmp/dl_empty.csv'); bom,rows=read_csv('/tmp/dl_empty.csv'); ok(any(r and r[0].startswith('GRAND TOTAL') and r[10]=='0.000' for r in rows),'an empty period still gives a valid CSV with a 0.000 total')
    # search in register
    pg.click('[data-act=rc-now]'); pg.click('[data-act=rc-period][data-v=yearly]'); pg.fill('#rcQ','Hessa'); pg.wait_for_timeout(250)
    rowsn=pg.locator('.rctable tbody tr').count(); ok(rowsn>=1 and all('Hessa' in t for t in pg.locator('.rctable tbody tr td:nth-child(3)').all_inner_texts()),'register search by customer name (%d rows)'%rowsn)
    pg.screenshot(path='/tmp/rc_sales.png',full_page=True)
    # ===== 10. CSV safety + quoting + Arabic
    pg.evaluate("""()=>{const l=JSON.parse(localStorage.getItem('hw3_receipts'));const r=JSON.parse(JSON.stringify(l.find(x=>!x.void)));r.no='HW-9999-0001';r.issuedAt=new Date().toISOString();r.customer={name:'=HYPERLINK("http://x","click"), Ltd',phone:'96511112222'};r.lines[0].en='Wash, "deluxe"';r.jobId='J-X';l.push(r);localStorage.setItem('hw3_receipts',JSON.stringify(l))}""")
    pg.reload(); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=sales]'); pg.click('[data-act=rc-period][data-v=yearly]')
    with pg.expect_download() as d: pg.click('[data-act=rc-csv]')
    d.value.save_as('/tmp/dl_inj.csv'); bom,rows=read_csv('/tmp/dl_inj.csv'); flat=[c for r in rows for c in r]
    ok(not any(c.startswith('=') for c in flat) and any(c.startswith("'=HYPERLINK") for c in flat),'a customer name starting with "=" is neutralised')
    ok(any('Wash, "deluxe"' in c for c in flat),'commas and quotes survive in the CSV')
    pg.evaluate("localStorage.setItem('hw_lang','\"ar\"')"); pg.reload(); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=sales]'); pg.wait_for_selector('.rctable'); pg.click('[data-act=rc-period][data-v=monthly]')
    ok('rc_' not in pg.inner_text('body'),'Arabic: no raw keys on the Sales tab'); pg.screenshot(path='/tmp/rc_sales_ar.png',full_page=True)
    with pg.expect_download() as d: pg.click('[data-act=rc-csv]')
    d.value.save_as('/tmp/dl_ar.csv'); bom,rows=read_csv('/tmp/dl_ar.csv'); ok(rows[0][0].endswith('تقرير المبيعات') and any(r and r[0]=='الإجمالي العام للفترة' for r in rows),'Arabic CSV has Arabic headings')
    cust,grand,void=parse(rows); ok(len(cust)>=1 and grand is not None,'Arabic CSV parses (customers + grand total)')
    pg.evaluate("localStorage.setItem('hw_lang','\"en\"')")
    # ===== 11. business details reach the receipt
    pg.reload(); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=settings]'); pg.wait_for_selector('#sB_nameEn')
    pg.fill('#sB_nameEn','HeroWorks Garage'); pg.fill('#sB_addressEn','Shuwaikh, Block 1, Kuwait'); pg.fill('#sB_licence','123456'); pg.fill('#sB_noteEn','See you soon!'); pg.click('[data-act=save-biz]')
    pg.goto(BASE+f'receipt.html?no={no2}&copy=customer'); pg.wait_for_selector('.rc'); t=pg.inner_text('.rc')
    ok('HeroWorks Garage' in t and 'Shuwaikh' in t and '123456' in t and 'See you soon!' in t,'receipt details from Settings appear on the receipt')
    # ===== 12. mobile
    pg.set_viewport_size({'width':390,'height':800}); pg.reload(); pg.wait_for_selector('.rc'); pg.screenshot(path='/tmp/rc_mobile.png',full_page=True)
    ok(pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"),'receipt page: no sideways scroll on a phone')
    pg.goto(BASE+'admin.html'); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=sales]'); pg.wait_for_selector('.rctable'); pg.screenshot(path='/tmp/rc_sales_mobile.png',full_page=True)
    ok(pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"),'Sales tab: no sideways scroll on a phone')
    # ===== 13. receipt links open in a NEW tab and must keep the owner's sign-in
    pg.set_viewport_size({'width':1280,'height':900}); pg.goto(BASE+'admin.html'); pg.wait_for_selector('.acct-head'); pg.click('[data-tab=sales]'); pg.wait_for_selector('.rctable'); pg.click('[data-act=rc-period][data-v=yearly]')
    for label,owner_copy in (('Customer copy',0),('Owner copy',1)):
        with ctx.expect_page() as np_: pg.locator('.rctable tbody tr:not(.is-void) a', has_text=label).first.click()
        n=np_.value; n.wait_for_selector('.rc, .rcmsg', timeout=8000); print('DBG',n.url,n.locator('.rc').count(),n.locator('.rc--owner').count(),n.inner_text('body')[:60].replace('\n',' ')); ok(n.locator('.rc').count()==1 and n.locator('.rc--owner').count()==owner_copy,'new-tab link "%s" opens the receipt for the signed-in owner'%label); n.close()
    ok(logs==[],'no console errors %s'%logs[:3])
    b.close()
print('FAILS',errs)
