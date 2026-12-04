import asyncio,json,sys,time
from playwright.async_api import async_playwright
from h import *
START,END,OUT=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
JS="""async([a,b])=>{
 busy=true;const out=[];
 for(let i=a;i<b;i++){
  const g=genOne(i),v={...DEF,...g.v};
  render(v,thumbFrame,thumbShape,0,thumbOut);
  const px=new Uint8Array(160*160*4);gl.bindFramebuffer(gl.FRAMEBUFFER,thumbOut.fb);gl.readPixels(0,0,160,160,gl.RGBA,gl.UNSIGNED_BYTE,px);
  let n=0,lit=0,sum=0,sum2=0,blown=0,dark=0,colr=0,all=0,asum=0,asum2=0;
  const sig=new Float32Array(12*12*3),cnt=new Float32Array(144);
  for(let y=0;y<160;y++)for(let x=0;x<160;x++){
   const o=(y*160+x)*4,r=px[o]/255,gg=px[o+1]/255,bb=px[o+2]/255,L=.299*r+.587*gg+.114*bb;
   all++;asum+=L;asum2+=L*L;
   const c=((y/160*12)|0)*12+((x/160*12)|0);cnt[c]++;sig[c*3]+=r;sig[c*3+1]+=gg;sig[c*3+2]+=bb;
   if(L>.07){lit++;sum+=L;sum2+=L*L;if(L>.965)blown++;if(L<.12)dark++;colr+=Math.max(r,gg,bb)-Math.min(r,gg,bb);}
  }
  for(let c=0;c<144;c++)for(let k=0;k<3;k++)sig[c*3+k]/=Math.max(1,cnt[c]);
  const m=lit?sum/lit:0,sd=lit?Math.sqrt(Math.max(0,sum2/lit-m*m)):0,am=asum/all,asd=Math.sqrt(Math.max(0,asum2/all-am*am));
  out.push([i,g.cat,lit/all,m,sd,blown/Math.max(1,lit),dark/Math.max(1,lit),colr/Math.max(1,lit),am,asd,Array.from(sig,x=>Math.round(x*255))]);
 }
 busy=false;return out;}"""
async def main():
  async with async_playwright() as p:
    b,pg,errs=await open_page(p)
    await pg.evaluate("busy=false;useSample(2,true)"); await pg.wait_for_timeout(2500)
    res=[];t0=time.time()
    for a in range(START,END,100):
      res+=await pg.evaluate(JS,[a,min(END,a+100)])
      print(a,round(time.time()-t0),flush=True)
    json.dump(res,open(OUT,'w')); print(errs); await b.close()
asyncio.run(main())
