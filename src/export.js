/* ───────── 대용량 PNG: 타일로 렌더하며 줄 단위로 압축 (캔버스 Size 제한 None) ───────── */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c;}return t;})();
function pngChunk(type,data){
 const head=new Uint8Array(8),tail=new Uint8Array(4),dv=new DataView(head.buffer);
 dv.setUint32(0,data.length);for(let i=0;i<4;i++)head[4+i]=type.charCodeAt(i);
 let c=0xffffffff;for(let i=4;i<8;i++)c=CRC[(c^head[i])&255]^(c>>>8);
 for(let i=0;i<data.length;i++)c=CRC[(c^data[i])&255]^(c>>>8);
 new DataView(tail.buffer).setUint32(0,(c^0xffffffff)>>>0);
 return [head,data,tail];
}
function pngWriter(w,h,alpha){
 const ch=alpha?4:3,cs=new CompressionStream('deflate'),writer=cs.writable.getWriter(),reader=cs.readable.getReader(),idat=[];
 const done=(async()=>{for(;;){const {value,done}=await reader.read();if(done)break;idat.push(new Blob(pngChunk('IDAT',value)));}})();
 let prev=new Uint8Array(w*ch);
 done.catch(()=>{});writer.closed.catch(()=>{});     /* Cancel하면 스트림이 거절된다 */
 return {
  /* rgba: 위에서 아래 순서의 w×rows 픽셀 */
  async rows(rgba,rows){
   const line=w*ch,out=new Uint8Array(rows*(line+1)),cur=new Uint8Array(line);let o=0;
   for(let y=0;y<rows;y++){
    let s=y*w*4;
    if(alpha){
     for(let x=0;x<line;x+=4,s+=4){const a=rgba[s+3];cur[x+3]=a;
      if(a===255||a===0){cur[x]=a?rgba[s]:0;cur[x+1]=a?rgba[s+1]:0;cur[x+2]=a?rgba[s+2]:0;}
      else{const k=255/a;cur[x]=Math.min(255,rgba[s]*k+.5);cur[x+1]=Math.min(255,rgba[s+1]*k+.5);cur[x+2]=Math.min(255,rgba[s+2]*k+.5);}}
    }else for(let x=0;x<line;x+=3,s+=4){cur[x]=rgba[s];cur[x+1]=rgba[s+1];cur[x+2]=rgba[s+2];}
    out[o++]=2;for(let x=0;x<line;x++)out[o++]=cur[x]-prev[x];
    prev.set(cur);
   }
   await writer.write(out);
  },
  async finish(){
   await writer.close();await done;
   const ihdr=new Uint8Array(13),dv=new DataView(ihdr.buffer);dv.setUint32(0,w);dv.setUint32(4,h);ihdr[8]=8;ihdr[9]=alpha?6:2;
   return new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),...pngChunk('IHDR',ihdr),...idat,...pngChunk('IEND',new Uint8Array(0))],{type:'image/png'});
  },
  abort(){writer.abort().catch(()=>{});}
 };
}

const nextFrame=()=>new Promise(r=>setTimeout(r,0));

async function renderPNG(v,res,time,onProgress,cancelled){
 const maxTex=gl.getParameter(gl.MAX_TEXTURE_SIZE);
 const ss=2;
 let T=window._T||Math.min(1024,res);
 const pad=v.aberr>0?Math.ceil(res*.0148*v.aberr/100)+4:4;
 if((T+2*pad)*ss>maxTex)T=512;
 const S=Math.round((T+2*pad)*ss),density=res*ss,span=(T+2*pad)/res;
 const frees=[];
 let writer=null;
 try{
  /* 4K 이상은 Shape도 두 배 해상도로 다시 계산 */
  let shape=main;
  if(res>=4096&&maxTex>=2048){
   onProgress(0,'Computing the shape at high resolution');await nextFrame();
   const tex=texture(gl.NEAREST);uploadField(tex,computeField(FIELD*2).data,FIELD*2);
   shape=shapeSet(FIELD*2,tex);frees.push({free(){gl.deleteTexture(tex);}},shape);
  }
  buildShape(shape,v);gl.finish();await nextFrame();
  const glow=frameSet(1024,1);frees.push(glow);
  metalPass(v,glow.fg,shape,time,[0,0,1],1024);bloomPass(v,glow);
  const fg=target(S,gl.RGBA8,gl.LINEAR),out=target(T,gl.RGBA8,gl.NEAREST),hi=texture(gl.LINEAR);
  frees.push(fg,out,{free(){gl.deleteTexture(hi);}});
  const alpha=v.bgType===3&&!v.embOn;writer=pngWriter(res,res,alpha);
  const tile=new Uint8Array(T*T*4),band=new Uint8Array(res*T*4);
  const hiCanvas=document.createElement('canvas'),hx=hiCanvas.getContext('2d');
  const n=res/T;
  for(let ty=0;ty<n;ty++){
   for(let tx=0;tx<n;tx++){
    if(cancelled())throw Object.assign(new Error('cancel'),{code:'cancel'});
    const rect=[(tx*T-pad)/res,(ty*T-pad)/res,span];
    /* 이 타일에 필요한 영역만 Vector에서 원하는 해상도로 다시 그린다 */
    const box=logoBox(v,rect);let hiRect=[0,0,0,0];
    if(box){
     let K=density*logoScaleJS(v);K=Math.min(K,maxTex/box[2],maxTex/box[3],4096/box[2],4096/box[3]);
     hiCanvas.width=Math.max(1,Math.ceil(box[2]*K));hiCanvas.height=Math.max(1,Math.ceil(box[3]*K));
     drawLogo(hx,-box[0]*K,-box[1]*K,K);
     uploadImage(hi,hiCanvas,false);
     hiRect=[box[0],box[1],hiCanvas.width/K,hiCanvas.height/K];
    }
    metalPass(v,fg,shape,time,rect,density,hi,hiRect);
    compPass(v,glow,shape,time,{fg:fg.tex,rect,out:[tx*T/res,ty*T/res,T/res],size:T,full:res,target:out});
    gl.bindFramebuffer(gl.FRAMEBUFFER,out.fb);gl.readPixels(0,0,T,T,gl.RGBA,gl.UNSIGNED_BYTE,tile);
    if(gl.isContextLost()||(tx===0&&ty===0&&gl.getError()===gl.OUT_OF_MEMORY))throw new Error('size');
    for(let y=0;y<T;y++)band.set(tile.subarray((T-1-y)*T*4,(T-y)*T*4),(y*res+tx*T)*4);
    onProgress((ty*n+tx+1)/(n*n),res+'px rendering');await nextFrame();
   }
   await writer.rows(band,T);
  }
  onProgress(1,'Finishing file');
  return await writer.finish();
 }catch(e){writer&&writer.abort();throw e;}
 finally{for(const f of frees)f.free();}
}
