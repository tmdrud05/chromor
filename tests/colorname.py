"""생성 프리셋의 색 이름(Ruby, Cobalt…)이 실제 렌더 색과 맞는지 점검. 사용: python3 colorname.py [out.json]"""
import asyncio,json,colorsys,math,sys,numpy as np
from h import *
async def main():
  async with async_playwright() as p:
    b,pg,errs=await open_page(p)
    hn=await pg.evaluate("HUE_NAMES"); nn=await pg.evaluate("NEUTRAL_NAMES")
    names=await pg.evaluate("all().map(p=>p.name)"); n=len(names); rows=[]
    for i in range(n):
      nm=names[i]; w=nm.split()
      key=next((x for x in w if x in hn or x in nn),None)
      if not key: continue
      a=np.asarray(dec(await pg.evaluate(RENDER,[i,128])),dtype=float)/255
      mx=a.max(2); mn=a.min(2); sat=np.where(mx>0,(mx-mn)/np.maximum(mx,1e-6),0); m=(mx>.12)
      if m.sum()<50: continue
      hsv=np.array([colorsys.rgb_to_hsv(*px) for px in a[m][::7]]); wgt=hsv[:,1]*hsv[:,2]
      ang=hsv[:,0]*2*math.pi; cx=(np.cos(ang)*wgt).sum(); cy=(np.sin(ang)*wgt).sum()
      hue=(math.degrees(math.atan2(cy,cx))%360); s=float(sat[m].mean()); conc=math.hypot(cx,cy)/max(wgt.sum(),1e-9)
      if key in hn:
        want=hn.index(key)*15+7.5; d=abs((hue-want+180)%360-180); bad=(d>40 and s>.18) or s<.07
      else:
        d=0; bad=s>.30 and conc>.6
      rows.append(dict(i=i,name=nm,key=key,hue=round(hue),sat=round(s,2),conc=round(conc,2),diff=round(d),bad=bool(bad)))
    bad=[r for r in rows if r['bad']]
    print('checked',len(rows),'bad',len(bad),'errs',errs[:3])
    json.dump(rows,open(sys.argv[1] if len(sys.argv)>1 else 'colorname.json','w'),ensure_ascii=False)
    await b.close()
asyncio.run(main())
