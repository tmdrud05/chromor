import asyncio
from playwright.async_api import async_playwright
from h import *
S=[(360,640),(390,720),(412,915),(768,1024),(1024,768),(1280,720),(1440,900),(1920,1080)]
JS="""(()=>{const q=s=>document.querySelector(s),r=e=>e?e.getBoundingClientRect():null;
const ids=['header','.center','#toolbox','aside','#status'];const R=ids.map(s=>[s,r(q(s))]);
const ov=[];for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const a=R[i][1],b=R[j][1];if(!a||!b||!a.width||!b.width)continue;
const x=Math.min(a.right,b.right)-Math.max(a.left,b.left),y=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(x>2&&y>2)ov.push(R[i][0]+'x'+R[j][0])}
const c=r(q('.center canvas')||q('canvas')),a=r(q('aside'));
return {ov,over:document.documentElement.scrollWidth>innerWidth,canvas:c&&[Math.round(c.width),Math.round(c.height)],aside:a&&Math.round(a.height),bottom:Math.round(r(q('#status')).bottom)}})()"""
async def main():
  async with async_playwright() as p:
    b,pg,errs=await open_page(p)
    for w,h in S:
      await pg.set_viewport_size({'width':w,'height':h}); await pg.evaluate("window.dispatchEvent(new Event('resize'));invalidate()"); await pg.wait_for_timeout(900)
      print(w,h,await pg.evaluate(JS)); await pg.screenshot(path=f'r_{w}x{h}.png')
    print(errs); await b.close()
asyncio.run(main())
