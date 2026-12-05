import asyncio, time, sys
from h import *
async def main():
    async with async_playwright() as p:
        b,pg,errs=await open_page(p)
        await pg.evaluate("busy=false")
        async def wait(c): await pg.wait_for_function(c,timeout=240000,polling=500)
        await wait("thumbQueue.length===0&&hq")
        ok=lambda n,v: print(('OK ' if v else 'FAIL ')+n+((' ## '+str(errs)) if errs else ''))
        await pg.evaluate("addEventListener('error',e=>console.error('E '+e.message+' '+e.lineno+' '+(e.error&&e.error.stack)));addEventListener('unhandledrejection',e=>console.error('R '+(e.reason&&(e.reason.stack||e.reason.message||e.reason))))")
        ok('count',await pg.evaluate("PRESETS.length")>=59 and await pg.evaluate("all().length")>=1339)
        ok('no extrude',await pg.evaluate("!('extrude' in DEF)&&!document.body.innerText.includes('익스트루드')&&!all().some(p=>p.name=='Obsidian Prism')"))
        # raster upload + vector tab (샘플 이미지는 즉석 생성)
        _d=ImageDraw.Draw(_im:=Image.new('RGB',(400,300),'white')); _d.ellipse((60,40,340,260),fill=(20,20,20)); _d.rectangle((150,110,250,190),fill='white'); _im.save('jpg.jpg')
        await pg.set_input_files('#file','jpg.jpg'); await wait("source.name=='jpg'&&!busy")
        w=await pg.evaluate("P.weight"); await pg.click('.sw[data-i="2"]'); ok('weight kept across preset',await pg.evaluate("P.weight")==w)
        await pg.click('#reset'); ok('reset keeps auto weight',await pg.evaluate("P.weight===baseWeight&&P.weight")==w)
        await pg.click('#tabs button:has-text("Vector")'); await wait("view=='vector'")
        await pg.screenshot(path='u_vec.png')
        a0=await pg.evaluate("source.vec.anchors")
        await pg.eval_on_selector('#v_smooth',"e=>{e.value=90;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
        await pg.wait_for_timeout(2500); a1=await pg.evaluate("source.vec.anchors"); ok(f'smoothing changes anchors {a0}->{a1}',a0!=a1)
        await pg.eval_on_selector('#v_threshold',"e=>{e.value=100;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}")
        await pg.wait_for_timeout(2500); print(' msg at threshold 100:',await pg.evaluate("msg.textContent+' / '+source.vec.shapes"))
        async with pg.expect_download() as d: await pg.click('text=Save vector SVG')
        dl=await d.value; path=await dl.path(); s=open(path).read(); ok('svg save '+dl.suggested_filename,s.startswith('<svg') and 'evenodd' in s)
        open('saved.svg','w').write(s)
        await pg.click('#views [data-v=orig]'); await pg.wait_for_timeout(500); await pg.screenshot(path='u_org.png')
        await pg.click('#views [data-v=result]')
        # 저장한 SVG 다시 불러오기
        await pg.set_input_files('#file','saved.svg'); await wait("source.name=='saved'&&!busy"); ok('svg reload',await pg.evaluate("source.kind")=='svg')
        await pg.click('#tabs button:has-text("Vector")'); await pg.click('text=Show outline analysis'); await wait("!!source.vec"); ok('svg analyse',True)
        await pg.click('#views [data-v=result]')
        # samples
        for i in range(await pg.evaluate('SAMPLES.length')):
            await pg.click('#sample'); await pg.click(f'#pop .opt >> nth={i}'); await pg.wait_for_function(f"source.name==SAMPLES[{i}][0].toLowerCase().replace(' ','-')&&dirty===false",timeout=120000)
        ok('samples',True)
        await pg.screenshot(path='u_samp.png')
        # every tab + every control
        await pg.click('#tabs button:has-text("Backdrop")'); await pg.click('.switch')
        for t in ['Shape','Material','Color','Effects','Backdrop']:
            await pg.click(f'#tabs button:has-text("{t}")')
            await pg.evaluate("""()=>{document.querySelectorAll('#controls input[type=range]').forEach(e=>{e.value=70;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))});
              document.querySelectorAll('#controls .seg button:last-child').forEach((_,i)=>{const b=document.querySelectorAll('#controls .seg button:last-child')[i];b&&b.click()});}""")
            await pg.wait_for_timeout(1500)
        ok('controls glerr '+str(await pg.evaluate("gl.getError()")),True)
        await pg.click('#tabs button:has-text("Color")'); await pg.click('.chip'); await pg.mouse.click(1060,330); await pg.wait_for_timeout(300)
        ok('color pick '+await pg.evaluate("P.cShadow"),True); await pg.keyboard.press('Escape')
        await pg.click('#tabs button:has-text("Material")'); await pg.click('.field .dd'); await pg.click('#pop .opt >> nth=4'); ok('dropdown env',await pg.evaluate("P.env")==4)
        await pg.screenshot(path='u_surf.png')
        await pg.click('#random'); await pg.wait_for_timeout(1500); await pg.click('#saveMine'); ok('custom',await pg.evaluate("mine.length")==1); await pg.click('#delMine'); ok('custom delete',await pg.evaluate("mine.length")==0)
        await pg.click('#anim'); await pg.wait_for_timeout(3000); ok('motion',await pg.evaluate("time>0")); await pg.click('#anim')
        # export via button
        await pg.click('#save'); await pg.click('#pop .segb >> nth=3'); 
        async with pg.expect_download(timeout=200000) as d: await pg.click('#pop .xgo')
        dl=await d.value; im=Image.open(await dl.path()); ok(f'export {dl.suggested_filename} {im.size}',im.size==(1024,1024))
        await pg.click('#save'); await pg.click('#pop .segb >> nth=6'); await pg.click('#pop .xgo'); await pg.wait_for_function("document.getElementById('bar').value>0.03",timeout=200000); await pg.screenshot(path='u_exp.png'); await pg.click('#cancel'); await wait("!busy"); ok('cancel '+await pg.evaluate("msg.textContent"),True)
        await wait("hq"); ok('preview after export',await pg.evaluate("gl.getError()")==0)
        # 빈 이미지
        Image.new('RGB',(300,300),'white').save('blank.png'); await pg.set_input_files('#file','blank.png'); await pg.wait_for_timeout(3000); ok('blank rejected: '+await pg.evaluate("msg.textContent"),await pg.evaluate("source.name")!='blank' and not await pg.evaluate("busy"))
        for vw,vh,n in [(390,660,'u_m'),(360,560,'u_s'),(1024,640,'u_l')]:
            await pg.set_viewport_size({'width':vw,'height':vh}); await pg.wait_for_timeout(2500)
            if vw<860:
                await pg.click('#tabs button:has-text("Color")'); await pg.wait_for_timeout(500); await pg.click('.chip'); await pg.wait_for_timeout(500); await pg.screenshot(path=n+'_pop.png'); await pg.keyboard.press('Escape')
                await pg.click('#tabs button:has-text("Presets")')
            else: await pg.click('#tabs button:has-text("Effects")')
            await pg.wait_for_timeout(2500); await pg.screenshot(path=n+'.png')
            print(vw,vh,await pg.evaluate("[document.documentElement.scrollWidth,document.documentElement.scrollHeight,Math.round(document.querySelector('.stage').getBoundingClientRect().width)]"))
        print('errors',errs[:5]); await b.close()
        if errs: sys.exit(1)
asyncio.run(main())
