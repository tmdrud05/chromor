import asyncio,json,numpy as np,sys
from playwright.async_api import async_playwright
from h import *
FR='''async ([res])=>{busy=true;syncField();let f=window._f;if(!f||f.res!==res){f&&f.free();f=window._f=frameSet(res,2);}
 render(P,f,main,0);const e=gl.getError();return [canvas.toDataURL(),e];}'''
def stats(u):
    a=np.asarray(dec(u).convert('L'),dtype=float)
    return a.mean(),a.std(),(a>250).mean(),(a<4).mean()
async def main():
  async with async_playwright() as p:
    b,pg,errs=await open_page(p)
    bad=[]
    # 1 presets
    n=await pg.evaluate("all().length")
    for i in range(n):
      u=await pg.evaluate(RENDER,[i,192]); m,s,w,k=stats(u)
      nm=await pg.evaluate(f"all()[{i}].name")
      if s<6 or w>.6 or k>.995: bad.append(('preset',nm,round(m),round(s,1),round(w,2),round(k,2)))
    print('presets checked',n,'bad',len(bad)); 
    # 2 every control at extremes
    keys=await pg.evaluate("ITEMS.filter(i=>i.k&&i.type!=='head').map(i=>[i.k,i.type,i.opts?i.opts.length:0])")
    cnt=0
    for k,t,no in keys:
      vals=[0,50,100] if t in('range',) else (list(range(no)) if t=='select' else [])
      for v in vals:
        await pg.evaluate(f"pick(0,true);P['{k}']={v};if('{k}'==='weight'||'{k}'==='outline')syncField();")
        u,e=await pg.evaluate(FR,[192]); m,s,w,kk=stats(u); cnt+=1
        if e!=0 or s<3 or w>.9: bad.append(('ctrl',k,v,e,round(m),round(s,1),round(w,2)))
    print('controls rendered',cnt)
    # 3 randomize + nudge
    for j in range(40):
      await pg.evaluate("busy=false;randomize();busy=true")
      u,e=await pg.evaluate(FR,[192]); m,s,w,kk=stats(u)
      if e!=0 or s<4 or w>.7 or kk>.995: bad.append(('random',j,e,round(m),round(s,1),round(w,2),round(kk,2)))
      for q in range(3):
        await pg.evaluate("busy=false;nudge();busy=true"); u,e=await pg.evaluate(FR,[192]); m,s,w,kk=stats(u)
        if e!=0 or s<4 or w>.7 or kk>.995: bad.append(('nudge',j,e,round(m),round(s,1),round(w,2),round(kk,2)))
    # 4 samples
    for si in range(await pg.evaluate('SAMPLES.length')):
      await pg.evaluate(f"busy=false;useSample({si},true)"); await pg.wait_for_timeout(2500)
      await pg.evaluate("pick(0,true)"); u,e=await pg.evaluate(FR,[192]); m,s,w,kk=stats(u)
      if e!=0 or s<6: bad.append(('sample',si,e,round(m),round(s,1)))
    print('BAD',json.dumps(bad,ensure_ascii=False,indent=0)); print('errs',errs[:5]); await b.close()
asyncio.run(main())
