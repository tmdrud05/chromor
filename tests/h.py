import asyncio, base64, io, sys, json, pathlib, os
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
INDEX=(pathlib.Path(__file__).resolve().parent.parent/'src'/'index.html').as_uri()
ARGS=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--allow-file-access-from-files"]
RENDER='''async ([n,res])=>{busy=true;P={...all()[n].v,weight:baseWeight,outline:P.outline||0};syncField();
 let f=window._f;if(!f||f.res!==res){f&&f.free();f=window._f=frameSet(res,2);}
 render(P,f,main,0);return canvas.toDataURL();}'''
async def open_page(p):
    exe=os.environ.get('CHROMIUM_PATH'); b=await p.chromium.launch(args=ARGS,**({'executable_path':exe} if exe else {})); pg=await b.new_page(viewport={'width':1280,'height':800}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append(m.text[:2000]) if m.type=='error' and 'TUNNEL' not in m.text else None)
    await pg.goto(INDEX,wait_until='commit')
    await pg.wait_for_function("typeof ready!=='undefined'&&ready",timeout=90000)
    await pg.evaluate("busy=true")
    return b,pg,errs
def dec(u): return Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGB')
def sheet(imgs,labels,cols,out,size):
    rows=(len(imgs)+cols-1)//cols; s=Image.new('RGB',(cols*size+(cols-1)*3,rows*size+(rows-1)*3),(90,20,20)); d=ImageDraw.Draw(s)
    for i,(im,l) in enumerate(zip(imgs,labels)):
        x,y=(i%cols)*(size+3),(i//cols)*(size+3); s.paste(im.resize((size,size),Image.LANCZOS),(x,y)); d.text((x+5,y+4),l,fill=(255,255,0))
    s.save(out)
