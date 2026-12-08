"""V5: back office tabs scroll, cameras gone, workshop Tools tab gone, home page motion, no overflow."""
import os
from playwright.sync_api import sync_playwright
B=os.environ.get('HW_BASE','http://localhost:8765/')
res=[]
def ok(c,m): print(('PASS ' if c else 'FAIL ')+m); res.append(c)
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,lang in ((1280,'ar'),(760,'en'),(390,'ar')):
        c=b.new_context(viewport={'width':w,'height':800}); c.add_init_script("localStorage.setItem('hw_lang',JSON.stringify('%s'))"%lang)
        pg=c.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'Failed to load' not in m.text else None)
        pg.goto(B+'login.html'); pg.fill('#aPhone','owner'); pg.fill('#aPw','owner1234'); pg.click('#authForm button[type=submit]'); pg.wait_for_url('**/admin.html'); pg.wait_for_selector('.tabs2--scroll')
        t=pg.evaluate("(()=>{const e=document.querySelector('.tabs2--scroll');return {sw:e.scrollWidth,cw:e.clientWidth,ox:getComputedStyle(e).overflowX,n:e.children.length}})()")
        ok(t['ox']=='auto','%d %s: tab strip is scrollable (%s)'%(w,lang,t))
        if t['sw']>t['cw']:
            pg.evaluate("document.querySelector('.tabs2--scroll').scrollLeft=0")
            pg.mouse.move(w//2,200)
            box=pg.eval_on_selector('.tabs2--scroll','e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}')
            pg.mouse.move(*box); pg.mouse.wheel(0,300); pg.wait_for_timeout(300)
            x=pg.evaluate("Math.abs(document.querySelector('.tabs2--scroll').scrollLeft)")
            ok(x>0,'%d %s: mouse wheel scrolls the tabs sideways (moved %s)'%(w,lang,x))
            last=pg.locator('.tabs2--scroll button').last; last.scroll_into_view_if_needed(); last.click(); pg.wait_for_timeout(300)
            x2=pg.evaluate("Math.abs(document.querySelector('.tabs2--scroll').scrollLeft)")
            ok(x2>0,'%d %s: strip keeps its place after clicking a tab'%(w,lang))
            ok(pg.evaluate("document.querySelector('.tabs2--scroll button.active').getBoundingClientRect().right>0"),'active tab is in view')
        # drag
        # settings: no camera panel
        pg.evaluate("document.querySelector('[data-tab=settings]').click()"); pg.wait_for_timeout(300)
        ok(pg.locator('.sCam').count()==0,'%d: no camera fields in settings'%w)
        ok(pg.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),'%d %s: admin settings no horizontal overflow'%(w,lang))
        # staff board
        pg.goto(B+'staff.html',wait_until='commit'); pg.wait_for_timeout(900)
        if pg.locator('input[inputmode=numeric], #pin, input[type=password]').count(): 
            pg.fill('input[inputmode=numeric], #pin, input[type=password]','1234'); pg.keyboard.press('Enter'); pg.wait_for_timeout(500)
        pg.wait_for_selector('.tabs2',timeout=5000)
        labs=pg.eval_on_selector_all('.tabs2 button','els=>els.map(e=>e.textContent.trim())')
        ok(len(labs)==3 and not any(x in ('Tools','أدوات') for x in labs),'%d %s: workshop tabs %s (no Tools)'%(w,lang,labs))
        ok(pg.locator('[data-act=walkin]').count()==1,'walk-in button still reachable on the board')
        ok(pg.locator('[data-act=cam]').count()==0 and 'camera' not in pg.content().lower(),'no camera on the workshop board')
        # tracker
                # home
        pg.goto(B+'index.html',wait_until='commit'); pg.wait_for_selector('#homeCar .pk-wrap',timeout=8000); pg.wait_for_timeout(1800)
        ok(pg.locator('.ticker__row').count()==2 and pg.locator('.ticker__it').count()>=10,'home ticker built')
        ok(pg.locator('.hero__dust i').count()>0,'hero dust built')
        ok(pg.evaluate("[...document.querySelectorAll('.hero__stats strong')].every(e=>Number(e.textContent)>0)"),'stat numbers counted up')
        ok(pg.locator('#aboutBody p').count()>0 and pg.is_visible('#about'),'about section has text')
        ok(pg.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),'%d %s: home no horizontal overflow'%(w,lang))
        ok(pg.locator('#homeCar .pk-wrap').count()==1,'home car picker renders')
        pg.goto(B+'job.html',wait_until='commit'); pg.wait_for_timeout(600)
        ok('camera' not in pg.content().lower(),'tracker page has no camera code')
        ok(not errs,'%d %s: no console errors %s'%(w,lang,errs[:2]))
        c.close()
    b.close()

# ---- motion must really move (measured, not eyeballed)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':1280,'height':800}); c.add_init_script("localStorage.setItem('hw_lang','\"ar\"')"); pg=c.new_page()
    pg.goto(B+'index.html',wait_until='commit'); pg.wait_for_selector('.hero__dust i',timeout=8000); pg.wait_for_timeout(2500)
    pos=lambda: pg.evaluate("[...document.querySelectorAll('.hero__dust i')].slice(0,8).map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y]})")
    a=pos(); pg.wait_for_timeout(1000); z=pos()
    moved=sum(1 for i in range(len(a)) if abs(a[i][1]-z[i][1])>25)
    ok(moved>=4,'dust particles visibly rise (%d of 8 moved >25px in 1s)'%moved)
    op=pg.evaluate("[...document.querySelectorAll('.hero__dust i')].filter(e=>parseFloat(getComputedStyle(e).opacity)>.3).length")
    ok(op>=8,'dust is bright enough to see (%d particles above 30%% opacity)'%op)
    ok(pg.locator('.hero__slides').count()==0,'no photo slideshow behind the logo (gold dust only)')
    fg=lambda: pg.evaluate("[...document.querySelectorAll('.hero__fog u')].map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y)]})")
    f1=fg(); pg.wait_for_timeout(3000); f2=fg()
    ok(len(f1)>=3 and sum(1 for i in range(len(f1)) if abs(f1[i][0]-f2[i][0])+abs(f1[i][1]-f2[i][1])>8)>=3,'gold fog clouds drift (%s -> %s)'%(f1,f2))
    pg.evaluate("document.querySelector('#ticker').scrollIntoView()"); pg.wait_for_timeout(300)
    tk=lambda: pg.evaluate("document.querySelector('#tickerTrack').getBoundingClientRect().x")
    k1=tk(); pg.wait_for_timeout(1500); k2=tk()
    ok(pg.is_visible('#ticker') and pg.locator('.ticker__it').count()>=8 and abs(k1-k2)>10,'sliding service band under the hero is visible and moving (%.0f -> %.0f)'%(k1,k2))
    pg.evaluate("window.scrollTo(0,0)")
    tf=lambda: pg.evaluate("getComputedStyle(document.querySelector('.hero__logo>img:not([style*=none])')||document.querySelector('.hero__logo>img')).transform")
    h=pg.evaluate("(()=>{const r=document.querySelector('.hero').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
    pg.mouse.move(h[0]+60,h[1]+h[3]/2); pg.wait_for_timeout(700); t1=pg.evaluate("[...document.querySelectorAll('.hero__logo>img')].map(e=>getComputedStyle(e).transform).join('|')")
    pg.mouse.move(h[0]+h[2]-60,h[1]+h[3]/2); pg.wait_for_timeout(700); t2=pg.evaluate("[...document.querySelectorAll('.hero__logo>img')].map(e=>getComputedStyle(e).transform).join('|')")
    ok(t1!=t2,'logo tilts toward the mouse')
    sw=[pg.evaluate("getComputedStyle(document.querySelector('.hero__logo'),'::before').backgroundPosition")]
    for i in range(6): pg.wait_for_timeout(600); sw.append(pg.evaluate("getComputedStyle(document.querySelector('.hero__logo'),'::before').backgroundPosition"))
    ok(len(set(sw))>=3,'logo shine sweeps (%d different positions)'%len(set(sw)))
    fl=set(pg.evaluate("getComputedStyle(document.querySelector('.hero__logo>img:not(.logo--light)')||document.querySelector('.hero__logo>img')).translate") for _ in range(1))
    g=[]
    for i in range(5): g.append(pg.evaluate("getComputedStyle(document.querySelector('.hero__logo>img')).filter")); pg.wait_for_timeout(500)
    ok(len(set(g))>=3,'logo glow breathes (%d states)'%len(set(g)))
    b.close()
# ---- device with "reduce motion" on: effects are off, but the page says so and one click turns them on
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':1122,'height':655},reduced_motion='reduce'); c.add_init_script("localStorage.setItem('hw_lang','\"en\"')"); pg=c.new_page()
    pg.goto(B+'index.html',wait_until='commit'); pg.wait_for_selector('.motion-chip',timeout=8000)
    ok(pg.locator('.hero__dust i').count()==0 and pg.evaluate("getComputedStyle(document.querySelector('.hero__logo>img')).animationName")=='none','reduced motion: effects are off and the logo is still')
    ok(pg.is_visible('.motion-chip button'),'reduced motion: "Play effects" button is shown')
    pg.screenshot(path='/tmp/a/chip.png')
    pg.click('.motion-chip button'); pg.wait_for_selector('.hero__dust i',timeout=8000); pg.wait_for_timeout(1500)
    ok(pg.locator('.hero__slides').count()==0 and pg.locator('.motion-chip').count()==0,'after clicking, dust appears and the note goes away')
    a=pg.evaluate("[...document.querySelectorAll('.hero__dust i')].slice(0,8).map(e=>e.getBoundingClientRect().y)"); pg.wait_for_timeout(1000); z=pg.evaluate("[...document.querySelectorAll('.hero__dust i')].slice(0,8).map(e=>e.getBoundingClientRect().y)")
    ok(sum(1 for i in range(8) if abs(a[i]-z[i])>25)>=4,'after clicking, dust rises even though the device says reduce motion')
    pg.reload(); pg.wait_for_selector('.hero__dust i',timeout=8000); ok(True,'choice is remembered after reload')
    b.close()
print('FAILS',[i for i,x in enumerate(res) if not x])
