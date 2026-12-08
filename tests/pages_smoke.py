import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import glob,os
pages=sorted(os.path.basename(p) for p in glob.glob(ROOT+'/*.html'))
bad=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    for lang in ('ar','en'):
        for theme in ('light','dark'):
            c=b.new_context(viewport={'width':1280,'height':800}); c.add_init_script("try{localStorage.setItem('hw_lang',JSON.stringify('%s'));localStorage.setItem('hw_theme',JSON.stringify('%s'))}catch(e){}"%(lang,theme)); pg=c.new_page()
            errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.on('console',lambda m:errs.append(m.text) if m.type=='error' and 'ERR_TUNNEL' not in m.text and 'Failed to load resource' not in m.text else None)
            for f in pages:
                if f=='admin.html': continue
                pg.goto(os.environ.get('HW_BASE','http://localhost:8765/')+f); pg.wait_for_timeout(350)
            # sanitiser
            pg.goto(os.environ.get('HW_BASE','http://localhost:8765/')+'index.html'); pg.wait_for_timeout(300)
            r=pg.evaluate("""()=>{HW.content.putItem?0:0; const id=HW.content.newId('p'); HW.content.setItem('products',id,{name:{ar:'<b>x</b>',en:'<img src=x onerror=alert(1)>Tea'},base:5,cat:HW.CATS[0].id}); const p=HW.findProduct(id); return p?p.name.en:'none'}""")
            if '<' in r or '>' in r: bad.append(('sanitise',r))
            if errs: bad.append((lang,theme,errs[:3]))
            c.close()
    b.close()
print('pages',len(pages),'issues',bad)
