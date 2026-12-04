/* ───────── WebGL 준비 ───────── */
const $ = id => document.getElementById(id);
const canvas = $('gl');
const gl = canvas.getContext('webgl2',{premultipliedAlpha:true,antialias:false,preserveDrawingBuffer:true});
const floatOK = gl && gl.getExtension('EXT_color_buffer_float');
const DECL = ITEMS.map(i=>`uniform ${i.type==='range'?'float':i.type==='color'?'vec3':'int'} u_${i.k};`).join('\n')+'\n';
const programs = {};
function compile(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
const SRC = {
 height:()=>F_HEIGHT, blur:()=>F_BLUR, normal:()=>F_NORMAL, bright:()=>F_BRIGHT, gauss:()=>F_GAUSS,
 layer:()=>HEAD+DECL+F_COMMON+F_LAYER, metal:()=>HEAD+DECL+F_COMMON+F_METAL, comp:()=>HEAD+DECL+F_COMMON+F_COMP
};
function program(name){
 if(programs[name])return programs[name];
 const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,VS));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,SRC[name]()));gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
 const cache={};
 return programs[name]={p,loc:n=>n in cache?cache[n]:(cache[n]=gl.getUniformLocation(p,n))};
}
function texture(filter=gl.LINEAR){
 const t=gl.createTexture();gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,t);
 for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST?gl.NEAREST:gl.LINEAR);
 return t;
}
function uploadImage(tex,img,mip){
 gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
 if(mip)gl.generateMipmap(gl.TEXTURE_2D);
}
function uploadField(tex,data,N){
 gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,N,N,0,gl.RGBA,gl.FLOAT,data);
}
function target(size,fmt,filter){
 const tex=texture(filter);gl.texStorage2D(gl.TEXTURE_2D,1,fmt,size,size);
 const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
 return {tex,fb,size,free(){gl.deleteTexture(tex);gl.deleteFramebuffer(fb);}};
}
function pass(name,out,textures,set){
 const pg=program(name);gl.useProgram(pg.p);
 gl.bindFramebuffer(gl.FRAMEBUFFER,out?out.fb:null);
 const size=out?out.size:canvas.width;gl.viewport(0,0,size,size);
 Object.entries(textures).forEach(([n,t],i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(pg.loc(n),i);});
 set&&set(pg.loc);
 gl.drawArrays(gl.TRIANGLES,0,3);
}
const rgb = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
function setParams(loc,v){
 for(const i of ITEMS){
  const l=loc('u_'+i.k);if(l===null)continue;
  if(i.type==='range')gl.uniform1f(l,v[i.k]/100);else if(i.type==='color')gl.uniform3fv(l,rgb(v[i.k]));else gl.uniform1i(l,v[i.k]);
 }
}

/* ───────── 렌더 단계 ───────── */
let logoTex, fieldTex, dummyTex, logoVersion=0, sdfData=null, fieldWeight=50, fieldOutline=0, fieldSig='';
/* Shape(Height·법선)는 Shape 값이 바뀔 때만 다시 계산 */
function shapeSet(size,field){
 const s={size,field,key:'',h:target(size,gl.RG32F,gl.NEAREST),t:target(size,gl.RG32F,gl.NEAREST),n:target(size,gl.RGBA16F,gl.LINEAR)};
 s.free=()=>{s.h.free();s.t.free();s.n.free();};return s;
}
function buildShape(set,v){
 const key=[logoVersion,v.embOn,v.embOn?[v.embDir,v.embHeight,v.embSoft,v.embSwell]:[v.profile,v.bevel,v.depth,v.soft]].join();
 if(set.key===key)return;set.key=key;
 const field=set.field||fieldTex,scale=Math.max(1,Math.round((set.field?set.size:FIELD)/set.size));
 pass('height',set.h,{uSrc:field},l=>{setParams(l,v);gl.uniform1i(l('uScale'),scale);});
 const sigma=Math.max(.7,(2.4+Math.pow(v.soft/100,1.4)*14)*set.size/1024);
 /* Emboss: Slope = 작은 블러, 주변 부풀림 = 큰 블러 (Height를 매끈하게 만드는 핵심) */
 const k=set.size/1024,es=v.embOn?Math.max(.8,(1.4+Math.pow(v.embSoft/100,1.3)*13)*k):sigma,es2=Math.max(es*1.5,Math.min(64*k,es*3.2+7*k+(v.embSwell-25)/100*48*k));
 const blur=(src,dst,x,y)=>pass('blur',dst,{uSrc:src.tex,uField:field},l=>{gl.uniform2i(l('uDir'),x,y);gl.uniform1f(l('uSigma'),es);gl.uniform1f(l('uSigma2'),es2);gl.uniform1f(l('uMinSig'),.75);gl.uniform1i(l('uEmb'),v.embOn);gl.uniform1i(l('uScale'),scale);});
 blur(set.h,set.t,1,0);blur(set.t,set.h,0,1);
 pass('normal',set.n,{uSrc:set.h.tex,uField:field},l=>gl.uniform1i(l('uScale'),scale));
}
let envTex=null;
function setEnvImage(img){
 const s=Math.min(1,1024/Math.max(img.width,img.height)),c=document.createElement('canvas');
 c.width=Math.max(2,Math.round(img.width*s));c.height=Math.max(2,Math.round(img.height*s));c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 if(!envTex)envTex=texture(gl.LINEAR_MIPMAP_LINEAR);
 uploadImage(envTex,c,true);
}
function clearEnvImage(){if(envTex){gl.deleteTexture(envTex);envTex=null;}}
function chooseEnvPhoto(){
 const f=el('input',{type:'file',accept:'image/*'});
 f.onchange=async()=>{const file=f.files[0];if(!file)return;
  try{const img=await loadImg(URL.createObjectURL(file));setEnvImage(img);P.env=6;renderPanel();invalidate();say('Photo set as the reflection environment.');}
  catch{say('Could not read the photo.');}};
 f.click();
}
function metalPass(v,out,shape,time,rect,density,hi,hiRect){
 pass('metal',out,{uLogo:logoTex,uNrm:shape.n.tex,uHi:hi||dummyTex,uEnvTex:envTex||dummyTex},l=>{
  gl.uniform1i(l('uHasEnv'),envTex?1:0);setParams(l,v);gl.uniform1f(l('uRes'),density);gl.uniform1f(l('uSize'),out.size);gl.uniform1f(l('uTime'),time);
  gl.uniform3fv(l('uRect'),rect);gl.uniform4fv(l('uHiRect'),hiRect||[0,0,0,0]);
 });
}
function bloomPass(v,frame){
 if(!(v.glow>0||v.streak>0))return;
 const blur=(src,tmp,out)=>{
  pass('gauss',tmp,{uSrc:src},l=>{gl.uniform2f(l('uRes2'),tmp.size,tmp.size);gl.uniform2f(l('uStep'),1.4/tmp.size,0);});
  pass('gauss',out,{uSrc:tmp.tex},l=>{gl.uniform2f(l('uRes2'),out.size,out.size);gl.uniform2f(l('uStep'),0,1.4/out.size);});
 };
 pass('bright',frame.a,{uSrc:frame.fg.tex},l=>{gl.uniform2f(l('uRes2'),frame.a.size,frame.a.size);gl.uniform1i(l('uEmb'),v.embOn);});
 blur(frame.a.tex,frame.a2,frame.a);blur(frame.a.tex,frame.b2,frame.b);blur(frame.b.tex,frame.b2,frame.b);
}
function compPass(v,frame,shape,time,o){
 const n=Math.ceil(v.spark/100*16);
 pass('comp',o.target,{uFg:o.fg,uB1:frame.a.tex,uB2:frame.b.tex,uNrm:shape.n.tex},l=>{
  setParams(l,v);gl.uniform1f(l('uTime'),time);gl.uniform1f(l('uRes'),o.full);gl.uniform1f(l('uFull'),o.full);
  gl.uniform3fv(l('uRect'),o.rect);gl.uniform3fv(l('uOut'),o.out);gl.uniform1f(l('uOutSize'),o.size);
  gl.uniform4fv(l('uSpark[0]'),sparks);gl.uniform1i(l('uSparkN'),Math.min(n,sparkCount));
 });
}
/* res 출력, ss 배로 그린 뒤 줄여서 안티앨리어싱 */
function frameSet(res,ss){
 const a=Math.max(48,res>>2),b=Math.max(24,res>>3),t=s=>target(s,gl.RGBA8,gl.LINEAR);
 const f={res,ss,fg:t(Math.round(res*ss)),a:t(a),a2:t(a),b:t(b),b2:t(b)};
 f.free=()=>{for(const x of [f.fg,f.a,f.a2,f.b,f.b2])x.free();};return f;
}
function render(v,frame,shape,time,out){
 buildShape(shape,v);
 metalPass(v,frame.fg,shape,time,[0,0,1],frame.fg.size);
 bloomPass(v,frame);
 if(!out&&canvas.width!==frame.res)canvas.width=canvas.height=frame.res;
 compPass(v,frame,shape,time,{fg:frame.fg.tex,rect:[0,0,1],out:[0,0,1],size:frame.res,full:frame.res,target:out});
}

/* 셰이더의 좌표 변환과 같은 계산 (내보내기 타일용) */
const logoScaleJS=v=>.45+(1.35-.45)*v.size/100;
function logoBox(v,rect){
 const a=(v.spin/100-.5)*Math.PI*2,sc=logoScaleJS(v),ox=(v.posX/100-.5)*.7,oy=(v.posY/100-.5)*.7;
 const rot=(t,x,y)=>[Math.cos(t)*x-Math.sin(t)*y,Math.sin(t)*x+Math.cos(t)*y];
 let x0=9,y0=9,x1=-9,y1=-9;
 for(const [cx,cy] of [[0,0],[1,0],[0,1],[1,1]]){
  const q=rot(-a,rect[0]+cx*rect[2]-.5-ox,rect[1]+cy*rect[2]-.5-oy);
  const x=q[0]/sc+.5,y=q[1]/sc+.5;
  x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
 }
 x0=Math.max(0,x0-.003);y0=Math.max(0,y0-.003);x1=Math.min(1,x1+.003);y1=Math.min(1,y1+.003);
 return x1>x0&&y1>y0?[x0,y0,x1-x0,y1-y0]:null;
}

/* ───────── 거리장, 부풀림 Height, 국소 두께 ───────── */
/* 가장자리의 서브픽셀 지점까지의 거리 (8Direction 전파) → 매끈한 거리장 */
function distanceField(a,N){
 const n=N*N,sx=new Float32Array(n),sy=new Float32Array(n),d2=new Float32Array(n).fill(1e12);
 for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
  const o=y*N+x,v=a[o],inside=v>=.5;
  const partial=v>.02&&v<.98;
  const step=(a[o-1]>=.5)!==inside||(a[o+1]>=.5)!==inside||(a[o-N]>=.5)!==inside||(a[o+N]>=.5)!==inside;
  if(!partial&&!step)continue;
  const gx=a[o+1-N]+1.414*a[o+1]+a[o+1+N]-a[o-1-N]-1.414*a[o-1]-a[o-1+N];
  const gy=a[o+N-1]+1.414*a[o+N]+a[o+N+1]-a[o-N-1]-1.414*a[o-N]-a[o-N+1];
  const g=Math.hypot(gx,gy);if(g<1e-4)continue;
  const off=partial?v-.5:(inside?.5:-.5);
  sx[o]=x-gx/g*off;sy[o]=y-gy/g*off;d2[o]=(sx[o]-x)**2+(sy[o]-y)**2;
 }
 const relax=(o,x,y,q)=>{if(d2[q]>=1e11)return;const d=(sx[q]-x)**2+(sy[q]-y)**2;if(d<d2[o]){d2[o]=d;sx[o]=sx[q];sy[o]=sy[q];}};
 for(let it=0;it<2;it++){
  for(let y=1;y<N-1;y++){
   for(let x=1;x<N-1;x++){const o=y*N+x;relax(o,x,y,o-1);relax(o,x,y,o-N);relax(o,x,y,o-N-1);relax(o,x,y,o-N+1);}
   for(let x=N-2;x>0;x--){const o=y*N+x;relax(o,x,y,o+1);}
  }
  for(let y=N-2;y>0;y--){
   for(let x=N-2;x>0;x--){const o=y*N+x;relax(o,x,y,o+1);relax(o,x,y,o+N);relax(o,x,y,o+N+1);relax(o,x,y,o+N-1);}
   for(let x=1;x<N-1;x++){const o=y*N+x;relax(o,x,y,o-1);}
  }
 }
 const out=new Float32Array(n);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const o=y*N+x,cx=Math.min(N-2,Math.max(1,x)),cy=Math.min(N-2,Math.max(1,y)),c=cy*N+cx;
  const d=Math.sqrt(d2[c])/N;out[o]=a[o]>=.5?d:-d;
 }
 return out;
}
function inflate(alpha,N){
 let u=null,prev=0;
 const levels=[[64,300],[128,160],[256,90],[512,50],[1024,16]];if(N>1024)levels.push([N,6]);
 for(const [n,iter] of levels){
  const k=N/n,inside=new Uint8Array(n*n),next=new Float32Array(n*n),list=[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   let sum=0;for(let j=0;j<k;j++)for(let i=0;i<k;i++)sum+=alpha[(y*k+j)*N+x*k+i];
   const o=y*n+x;
   if(sum/(k*k)>.5&&x>0&&y>0&&x<n-1&&y<n-1){inside[o]=1;list.push(o);if(u)next[o]=u[(y>>1)*prev+(x>>1)]*4;}
  }
  for(let it=0;it<iter;it++)for(let j=0;j<list.length;j++){
   const o=list[j];next[o]+=1.8*((next[o-1]+next[o+1]+next[o-n]+next[o+n]+4)*.25-next[o]);
  }
  u=next;prev=n;
 }
 for(let o=0;o<N*N;o++)u[o]=Math.sqrt(Math.max(0,u[o]));
 return u;
}
function boxBlur(a,M,step,r){
 const b=new Float32Array(a.length),other=step===1?M:1;
 for(let i=0;i<M;i++){const base=i*other,at=j=>a[base+Math.min(M-1,Math.max(0,j))*step];
  let sum=0;for(let j=-r;j<=r;j++)sum+=at(j);
  for(let j=0;j<M;j++){b[base+j*step]=sum/(2*r+1);sum+=at(j+r+1)-at(j-r);}}
 return b;
}
/* 아주 얇은 획이 차지하는 비중을 보고 필요한 라인 웨이트를 정한다 */
function autoWeight(sdf,N){
 const hist=new Float32Array(64);let total=0;
 for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
  const o=y*N+x,v=sdf[o];if(v<=0)continue;
  const ridge=(a,b)=>v>=sdf[o-a]&&v>=sdf[o+b]&&(v>sdf[o-a]||v>sdf[o+b]);
  if(ridge(1,1)||ridge(N,N)){hist[Math.min(63,Math.floor(v*N*4))]++;total++;}
 }
 if(!total)return 50;
 let sum=0,i=0;for(;i<63;i++){sum+=hist[i];if(sum>=total*.25)break;}
 const half=(i+.5)/4,want=3.4*N/1024;          /* 획 반두께(px): 하위 25% 지점 기준 */
 return half>=want*.85?50:Math.min(60,50+Math.round((want-half)/(.012*N)*50));
}
/* 현재 라인 웨이트에서의 덩어리 수와 구멍 수 */
function topology(){
 const N=1024,c=document.createElement('canvas');c.width=c.height=N;
 const x=c.getContext('2d',{willReadFrequently:true});drawLogo(x,0,0,N);
 const px=x.getImageData(0,0,N,N).data,seen=new Uint8Array(N*N),stack=new Int32Array(N*N),count=[0,0];
 for(let s=0;s<N*N;s++){
  if(seen[s])continue;
  const on=px[s*4+3]>127?1:0;let top=0,size=0;stack[top++]=s;seen[s]=1;
  const visit=q=>{if(!seen[q]&&(px[q*4+3]>127?1:0)===on){seen[q]=1;stack[top++]=q;}};
  while(top){const o=stack[--top],i=o%N;size++;if(i>0)visit(o-1);if(i<N-1)visit(o+1);if(o>=N)visit(o-N);if(o<N*N-N)visit(o+N);}
  if(size>=8)count[on]++;
 }
 return count.join();
}
/* 도형이 서로 붙거나 구멍이 메워지지 않는 범위까지만 보강 */
function safeWeight(want){
 P.weight=50;if(want<=50)return 50;
 const before=topology();
 for(let w=want;w>50;w-=2){P.weight=w;if(topology()===before)return w;}
 P.weight=50;return 50;
}
/* 각 지점이 속한 획의 반두께 (그 점을 덮는 가장 큰 내접원의 반지름) */
function thickness(sdf,N){
 const M=256,k=N/M,r=new Float32Array(M*M),out=new Float32Array(M*M);
 for(let y=0;y<M;y++)for(let x=0;x<M;x++){let m=0;for(let j=0;j<k;j++)for(let i=0;i<k;i++)m=Math.max(m,sdf[(y*k+j)*N+x*k+i]);r[y*M+x]=m*M;}
 for(let y=1;y<M-1;y++)for(let x=1;x<M-1;x++){
  const o=y*M+x,v=r[o];if(v<=0)continue;
  if(!((v>=r[o-1]&&v>=r[o+1])||(v>=r[o-M]&&v>=r[o+M])||(v>=r[o-M-1]&&v>=r[o+M+1])||(v>=r[o-M+1]&&v>=r[o+M-1])))continue;
  const R=v+1.2,c=Math.ceil(R);
  for(let j=Math.max(0,y-c);j<=Math.min(M-1,y+c);j++)for(let i=Math.max(0,x-c);i<=Math.min(M-1,x+c);i++)
   if((i-x)**2+(j-y)**2<=R*R&&out[j*M+i]<v)out[j*M+i]=v;
 }
 let a=out;
 for(let o=0;o<M*M;o++)a[o]=Math.min(a[o],.085*M);   /* 베벨보다 두꺼운 부분은 차이가 필요 없다 */
 for(let pass=0;pass<4;pass++){const b=a.slice();
  for(let y=1;y<M-1;y++)for(let x=1;x<M-1;x++){const o=y*M+x;if(a[o]===0){b[o]=Math.max(a[o-1],a[o+1],a[o-M],a[o+M]);}}a=b;}
 for(let pass=0;pass<3;pass++){a=boxBlur(boxBlur(a,M,1,4),M,M,4);}
 const full=new Float32Array(N*N);
 for(let y=0;y<N;y++){const fy=Math.min(M-1.001,Math.max(0,(y+.5)/k-.5)),y0=fy|0,ty=fy-y0;
  for(let x=0;x<N;x++){const fx=Math.min(M-1.001,Math.max(0,(x+.5)/k-.5)),x0=fx|0,tx=fx-x0,o=y0*M+x0;
   full[y*N+x]=((a[o]*(1-tx)+a[o+1]*tx)*(1-ty)+(a[o+M]*(1-tx)+a[o+M+1]*tx)*ty)/M;}}
 return full;
}
/* 높이 맵의 계단·잔 굴곡을 가볍게 눌러 조각이 거칠어 보이는 것을 줄인다 */
function smooth121(h,N){
 const t=new Float32Array(h.length);
 for(let y=0;y<N;y++){const o=y*N;for(let x=0;x<N;x++){const l=h[o+Math.max(0,x-1)],r=h[o+Math.min(N-1,x+1)];t[o+x]=(l+2*h[o+x]+r)*.25;}}
 for(let y=0;y<N;y++){const u=Math.max(0,y-1)*N,d=Math.min(N-1,y+1)*N,o=y*N;for(let x=0;x<N;x++)h[o+x]=(t[u+x]+2*t[o+x]+t[d+x])*.25;}
 return h;
}
function computeField(N){
 const c=document.createElement('canvas');c.width=c.height=N;
 const x=c.getContext('2d',{willReadFrequently:true});drawLogo(x,0,0,N);
 const px=x.getImageData(0,0,N,N).data,n=N*N,a=new Float32Array(n);
 for(let i=0;i<n;i++)a[i]=px[i*4+3]/255;
 const sdf=distanceField(a,N),h=smooth121(inflate(a,N),N),R=thickness(sdf,N),data=new Float32Array(n*4);
 for(let i=0;i<n;i++){data[i*4]=sdf[i];data[i*4+1]=h[i]/N;data[i*4+2]=R[i];}
 return {data,sdf,R};
}

/* Twinkle Position: Contour의 Light 받는 지점에서 고른다 */
const sparks=new Float32Array(64);let sparkCount=0,sparkSeed=3;
function placeSparks(){
 let s=sparkSeed*9301+49297;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
 for(let i=0;i<5;i++)rnd();
 const N=FIELD,c=[];
 for(let y=4;y<N-4;y+=3)for(let x=4;x<N-4;x+=3){
  const o=y*N+x,d=sdfData[o]*N;
  if(d<.3||d>5)continue;
  const gx=sdfData[o+3]-sdfData[o-3],gy=sdfData[o+3*N]-sdfData[o-3*N],g=Math.hypot(gx,gy)||1;
  c.push({x:x/N,y:y/N,w:rnd()*(.35+Math.max(0,(gx*.55+gy*.83)/g))});
 }
 c.sort((a,b)=>b.w-a.w);
 const picked=[];
 for(const p of c){if(picked.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>.13))picked.push(p);if(picked.length>=16)break;}
 sparkCount=picked.length;sparks.fill(0);
 picked.forEach((p,i)=>sparks.set([p.x,p.y,i===0?1:.35+rnd()*.5,rnd()],i*4));
}

/* ───────── Logo: 어떤 Size로든 다시 그릴 수 있는 Vector ───────── */
let source=null,baseWeight=50;
const trace={threshold:50,smooth:25,corner:50,despeckle:15,invert:false};
const loadImg=src=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('decode'));i.src=src;});
function sizedSvg(text){
 const doc=new DOMParser().parseFromString(text,'image/svg+xml'),e=doc.documentElement;
 if(e.nodeName!=='svg'||doc.querySelector('parsererror'))throw new Error('decode');
 let vb=(e.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);
 if(vb.length!==4||!(vb[2]>0&&vb[3]>0)){
  vb=[0,0,parseFloat(e.getAttribute('width'))||512,parseFloat(e.getAttribute('height'))||512];e.setAttribute('viewBox',vb.join(' '));
 }
 const k=TEX/Math.max(vb[2],vb[3]);
 e.setAttribute('width',Math.round(vb[2]*k));e.setAttribute('height',Math.round(vb[3]*k));
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(e));
}
/* SVG Original: 보이는 영역과 Transparent 여부 확인 */
function inspectSvg(img){
 const k=Math.min(1,1024/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.max(1,Math.round(img.naturalWidth*k)),h=Math.max(1,Math.round(img.naturalHeight*k));
 const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);
 const d=x.getImageData(0,0,w,h).data;let x0=w,y0=h,x1=-1,y1=-1,clear=0;
 for(let py=0;py<h;py++)for(let px=0;px<w;px++){const a=d[(py*w+px)*4+3];if(a<250)clear++;
  if(a>6){x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py);}}
 if(x1<0)throw new Error('empty');
 return {opaque:clear<w*h*.003,bbox:[x0/k,y0/k,(x1-x0+1)/k,(y1-y0+1)/k]};
}
function vectorize(){
 const an=Vector.analyze(source.img,source.kind==='svg'?{...trace,threshold:50,smooth:0,invert:false}:trace);
 const v=Vector.trace(an,source.kind==='svg'?{...trace,smooth:0,despeckle:0}:trace);
 if(!v)throw new Error('empty');
 const sum=[0,0,0];let n=0;
 const d=an.color.getContext('2d').getImageData(0,0,an.W,an.H).data;
 for(let i=0;i<d.length;i+=28)if(d[i+3]>220){sum[0]+=d[i];sum[1]+=d[i+1];sum[2]+=d[i+2];n++;}
 source.vec={...v,path:new Path2D(v.d),an,avg:n?`rgb(${sum.map(s=>Math.round(s/n)).join()})`:'#fff'};
}
const useVector=()=>source.kind==='raster'||P.weight!==50||P.outline>0;
const sigOf=()=>[P.weight,P.outline].join();
/* 한 변이 S 픽셀인 Logo 정사각형을 (ox,oy)에 그린다 */
function drawLogo(ctx,ox,oy,S){
 ctx.save();ctx.imageSmoothingQuality='high';
 if(!useVector()){
  const [bx,by,bw,bh]=source.bbox,k=FIT*S/Math.max(bw,bh);
  ctx.drawImage(source.img,ox+S/2-(bx+bw/2)*k,oy+S/2-(by+bh/2)*k,source.img.naturalWidth*k,source.img.naturalHeight*k);
 }else{
  if(!source.vec)vectorize();
  const {path,bbox:[bx,by,bw,bh],an,avg}=source.vec,k=FIT*S/Math.max(bw,bh);
  ctx.setTransform(k,0,0,k,ox+S/2-(bx+bw/2)*k,oy+S/2-(by+bh/2)*k);
  const grow=(P.weight-50)/50*.012*S/k;
  ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=ctx.fillStyle=avg;
  if(P.outline>0){                       /* Outline: Contour만 남기고 속을 비운다 */
   const ow=(.004+P.outline/100*.05)*S/k;ctx.lineWidth=Math.max(ow*.25,ow+grow*2);ctx.stroke(path);
  }else{ctx.fill(path,'evenodd');
  if(grow!==0){ctx.lineWidth=Math.abs(grow)*2;ctx.lineJoin='round';ctx.strokeStyle=avg;
   ctx.globalCompositeOperation=grow>0?'source-over':'destination-out';ctx.stroke(path);}}
  ctx.globalCompositeOperation='source-atop';ctx.drawImage(an.color,0,0);
 }
 ctx.restore();
}
function prepare(){
 const big=document.createElement('canvas');big.width=big.height=TEX;
 drawLogo(big.getContext('2d'),0,0,TEX);
 const f=computeField(FIELD);
 let any=false;for(let i=0;i<f.sdf.length;i+=7)if(f.sdf[i]>0){any=true;break;}
 if(!any)throw new Error('empty');
 sdfData=f.sdf;fieldWeight=P.weight;fieldOutline=P.outline;fieldSig=sigOf();
 uploadField(fieldTex,f.data,FIELD);uploadImage(logoTex,big,true);
 logoVersion++;placeSparks();queueThumbs();invalidate();
}

const SVG=(body,box='0 0 200 200')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${body}</svg>`;
const SAMPLES=[
 ['Crescent',SVG('<path d="M160 38C139 18 105 10 77 20 36 34 12 76 20 118c9 45 52 74 98 66 24-4 45-17 58-36-24 14-52 18-77 9-35-13-55-48-49-84 7-41 49-66 110-35Z"/><path d="M118 38c5 41 21 57 70 62-49 8-65 25-70 70-6-45-22-62-70-70 48-6 64-22 70-62Z"/>')],
 ['Ring',SVG('<path fill-rule="evenodd" d="M84 48a68 68 0 1 0 0 136A68 68 0 0 0 84 48Zm0 34a34 34 0 1 1 0 68 34 34 0 0 1 0-68Z"/><circle cx="160" cy="38" r="16"/>')],
 ['Monogram',SVG('<path d="M18 176V24h36l46 62 46-62h36v152h-36V96l-46 62-46-62v80Z"/>')],
 ['Wordmark',SVG('<path d="M1501 31H1378L1044 -796L713 31H590L146 -1242L29 -1268V-1341H631V-1268L474 -1242L760 -443L1074 -1227H1199L1514 -445L1751 -1242L1582 -1268V-1341H2016V-1268L1899 -1242ZM2994 -475Q2994 -222 2885.5 -101Q2777 20 2554 20Q2338 20 2232 -102.5Q2126 -225 2126 -475Q2126 -724 2233.5 -844.5Q2341 -965 2562 -965Q2785 -965 2889.5 -840.5Q2994 -716 2994 -475ZM2701 -475Q2701 -695 2668.5 -779.5Q2636 -864 2556 -864Q2479 -864 2449 -783Q2419 -702 2419 -475Q2419 -244 2449.5 -162Q2480 -80 2556 -80Q2635 -80 2668 -166.5Q2701 -253 2701 -475ZM3533 -745Q3641 -865 3726.5 -917.5Q3812 -970 3883 -970H3937V-627H3881L3822 -753Q3759 -753 3679 -725.5Q3599 -698 3538 -661V-90L3689 -66V0H3127V-66L3249 -90V-850L3127 -874V-940H3522ZM4714 -53Q4658 -17 4628 -5.5Q4598 6 4560 13Q4522 20 4476 20Q4268 20 4166 -99.5Q4064 -219 4064 -467Q4064 -711 4173.5 -838Q4283 -965 4491 -965Q4600 -965 4711 -938Q4705 -971 4705 -1093V-1331L4609 -1355V-1421H4994V-90L5097 -66V0H4735ZM4357 -475Q4357 -288 4404 -189.5Q4451 -91 4539 -91Q4619 -91 4705 -134V-842Q4627 -863 4547 -863Q4457 -863 4407 -764.5Q4357 -666 4357 -475Z"/>','-11 -1461 5148 1532')],
 ['Bloom',SVG('<g id="p"><ellipse cx="100" cy="54" rx="13" ry="40"/></g><use href="#p" transform="rotate(45 100 100)"/><use href="#p" transform="rotate(90 100 100)"/><use href="#p" transform="rotate(135 100 100)"/><use href="#p" transform="rotate(180 100 100)"/><use href="#p" transform="rotate(225 100 100)"/><use href="#p" transform="rotate(270 100 100)"/><use href="#p" transform="rotate(315 100 100)"/><circle cx="100" cy="100" r="16"/>')],
 ['Fine Line',SVG('<g fill="none" stroke="#000"><circle cx="100" cy="100" r="86" stroke-width="5"/><circle cx="100" cy="100" r="72" stroke-width="2.6"/><path stroke-width="4" d="M100 26C108 78 122 92 174 100 122 108 108 122 100 174 92 122 78 108 26 100 78 92 92 78 100 26Z"/></g>')],
];

/* ───────── 상태 ───────── */
const store={get(){try{return JSON.parse(localStorage.getItem('chrome-mine'))||[];}catch{return [];}},
 set(v){try{localStorage.setItem('chrome-mine',JSON.stringify(v));return true;}catch{return false;}}};
function clean(v){
 const o={...DEF};
 for(const i of ITEMS){const x=v&&v[i.k];
  if(i.type==='color'){if(/^#[0-9a-f]{6}$/i.test(x))o[i.k]=x;}
  else if(Number.isFinite(x))o[i.k]=Math.round(Math.min(i.type==='select'?i.opts.length-1:100,Math.max(0,x)));}
 return o;
}
let mine=store.get().map(m=>({name:String(m.name),cat:'Custom',v:clean(m.v)}));
const all=()=>[...PRESETS,...mine];
const lsGet=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d;}catch{return d;}},lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
const favs=new Set(lsGet('chromor-fav',[])),recent=lsGet('chromor-recent',[]);
const inCat=(p,c=category)=>c==='All'||p.cat===c||(c==='Favorite'&&favs.has(p.name))||(c==='Recent'&&recent.includes(p.name));
let advOpen=true,bgFromPreset=false;
let cur=0,P={...PRESETS[0].v},tab='Shape',category='All',view='result',ready=false,busy=false;
let playing=false,dirty=true,hq=false,changedAt=0,time=0,last=0;
let main=null,frames={},thumbShape=null,thumbFrame=null,thumbOut=null,thumbQueue=[];
let sayT;const say=t=>{$('msg').textContent=t;try{updInfo();}catch{}const st=$('status');clearTimeout(sayT);if(!/saved|cannot|could not|not available|too large|declined|cancel|stopped|nothing is set|memory|no outline|support|record|encod|video|gif|open the page/i.test(t)){st.classList.remove('on');return;}st.classList.add('on');sayT=setTimeout(()=>st.classList.remove('on'),4500)};
function updInfo(){const i=$('info');if(!i)return;i.textContent=`${source&&source.name?source.name:'—'} · ${['PNG','Video','GIF'][exportFmt]} · ${exportRes}px`;}
/* Look code: 현재 설정(로고 모양 값 제외)을 짧은 문자열로 — 복사해서 다른 기기나 사람에게 전하고, 붙여 넣어 적용 */
function lookObj(){const o={};for(const i of ITEMS){if(i.k==='weight'||i.k==='outline')continue;if(P[i.k]!==DEF[i.k])o[i.k]=P[i.k];}return o;}
const b64e=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s))),b64d=s=>new TextDecoder().decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
const lookCode=()=>'CHR1.'+b64e(JSON.stringify({c:all()[cur].name,p:lookObj()}));
function applyLook(o,quiet){
 const nv=clean(o.p||{}),w=P.weight,ol=P.outline;
 const i=all().findIndex(p=>p.name===o.c);if(i>=0)cur=i;
 P={...nv,weight:w,outline:ol};
 syncField();markPreset();renderPanel();invalidate();if(!quiet)say('Look applied');
}
function parseLook(t){
 const m=/CHR1\.([A-Za-z0-9+/=]+)/.exec(t||'');if(!m)throw new Error('look');
 const o=JSON.parse(b64d(m[1]));if(!o||typeof o.p!=='object')throw new Error('look');return o;
}
let saveT;const autosave=()=>{clearTimeout(saveT);saveT=setTimeout(()=>lsSet('chromor-session',{c:all()[cur]&&all()[cur].name,p:lookObj()}),600);};
/* Undo · Redo: 값이 멈추면 한 단계로 기록한다 */
let hist=[],hi=-1,histT=0;
function histBtns(){
 const u=$('undo'),r=$('redo');if(!u)return;
 u.disabled=!(hi>0||(hist[hi]!==undefined&&JSON.stringify({p:P,c:cur})!==hist[hi]));r.disabled=!(hi<hist.length-1);
}
function histCommit(){
 if(!source)return;
 const s=JSON.stringify({p:P,c:cur});if(s===hist[hi]){histBtns();return;}
 hist.splice(hi+1);hist.push(s);if(hist.length>120)hist.shift();hi=hist.length-1;histBtns();if(ready)autosave();
}
function histReset(){hist=[];hi=-1;clearTimeout(histT);histCommit();}
function histGo(d){
 clearTimeout(histT);histCommit();
 const n=hi+d;if(n<0||n>=hist.length)return;
 hi=n;const s=JSON.parse(hist[hi]);P=s.p;cur=Math.min(s.c,all().length-1);
 syncField();markPreset();renderPanel();dirty=true;hq=false;changedAt=performance.now();histBtns();
 say(d<0?'Undone':'Redone');
}
function invalidate(){dirty=true;hq=false;changedAt=performance.now();clearTimeout(histT);histT=setTimeout(histCommit,380);const u=$('undo');if(u&&hi>=0)u.disabled=false;}

const previewRes=()=>Math.min(1440,Math.max(320,Math.round($('stage').clientWidth*Math.min(devicePixelRatio||1,2)*Math.min(window.__zoom||1,2.5))));
function draw(ss){
 const res=previewRes(),key=ss>1.6?'hq':'lq';
 let f=frames[key];
 if(!f||f.res!==res||f.ss!==ss){f&&f.free();f=frames[key]=frameSet(res,ss);}
 render(P,f,main,time);
}
/* 썸네일은 화면에 보이는 것만 그린다 (프리셋이 많아도 가볍게) */
const thumbVis=new Set();let thumbObs=null;
function queueThumbs(){thumbQueue=[...thumbVis];}
function scrollParent(n){for(let e=n.parentElement;e;e=e.parentElement){const o=getComputedStyle(e).overflowY;if((o==='auto'||o==='scroll')&&e.scrollHeight>e.clientHeight+2)return e;}return null;}
function watchThumbs(){
 if(thumbObs)thumbObs.disconnect();thumbVis.clear();
 const root=null;
 thumbObs=new IntersectionObserver(es=>{for(const e of es){const i=+e.target.dataset.i,c=e.target.querySelector('canvas');
  if(e.isIntersecting){thumbVis.add(i);if(c.dataset.v!==String(logoVersion)&&!thumbQueue.includes(i))thumbQueue.push(i);}
  else{thumbVis.delete(i);if(c.width>1){c.width=c.height=1;c.dataset.v='';}}}},{root,rootMargin:'600px 0px'});
 document.querySelectorAll('.sw').forEach(b=>thumbObs.observe(b));
}
function thumb(i){
 const c=$('th'+i);if(!c||!thumbVis.has(i))return;
 if(c.width!==160){c.width=c.height=160;}
 render(all()[i].v,thumbFrame,thumbShape,0,thumbOut);
 const px=new Uint8ClampedArray(160*160*4),img=new ImageData(160,160);
 gl.bindFramebuffer(gl.FRAMEBUFFER,thumbOut.fb);gl.readPixels(0,0,160,160,gl.RGBA,gl.UNSIGNED_BYTE,px);
 for(let y=0;y<160;y++)img.data.set(px.subarray((159-y)*640,(160-y)*640),y*640);
 c.getContext('2d').putImageData(img,0,0);c.dataset.v=String(logoVersion);
}
function loop(now){
 const dt=Math.min(.05,(now-last)/1000);last=now;
 if(ready&&!busy&&!document.hidden){
  if(sigOf()!==fieldSig)syncField();
  const moving=playing&&view==='result';
  if(moving){time=(time+dt*6.2832/loopSec())%6.2832;if(time<.002)time=.002;draw(matchMedia('(pointer:coarse)').matches?1.25:1.5);dirty=false;hq=false;}
  else if(dirty){dirty=false;draw(1);}
  else if(!hq&&now-changedAt>220){hq=true;draw(2);}
  else if(thumbQueue.length){thumb(thumbQueue.shift());if(thumbQueue.length)thumb(thumbQueue.shift());}
  if(!(thumbQueue.length===0)&&(moving||dirty||!hq))thumb(thumbQueue.shift());
 }
 requestAnimationFrame(loop);
}

/* ───────── 화면 ───────── */
function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;}
function pressed(b,on){b.setAttribute('aria-pressed',on);return b;}
const mobile=matchMedia('(max-width:860px)');
const MOTION=['mvFlow','mvLight','mvIrid','mvSpark','speed'];
const LAYOUT=['weight','outline','size','spin','posX','posY',...MOTION];
const loopSec=()=>16*Math.pow(.25,P.speed/50);   /* 한 바퀴 길이(초): Speed 0=16초, 50=4초, 100=1초 */
const BACKDROP=['bgType','bg1','bg2','bgAngle','shadow','shadowSoft'];
const EMBOSS=['embOn','embDir','embHeight','embSoft','embSwell','embAmt','embLight','embShadow','embGloss','embTint'];
const ICON={chev:'<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
 star:'<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.6l1.6 3.4 3.7.5-2.7 2.6.7 3.7L7 10 3.7 11.8l.7-3.7L1.7 5.5l3.7-.5z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
 starOn:'<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.6l1.6 3.4 3.7.5-2.7 2.6.7 3.7L7 10 3.7 11.8l.7-3.7L1.7 5.5l3.7-.5z" fill="currentColor" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
 check:'<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.4 2.4 4.6-5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>'};
function icon(n){const s=el('span',{className:'ic'});s.innerHTML=ICON[n];return s;}
const clamp=x=>Math.min(1,Math.max(0,x));

function syncField(){
 if(!ready||sigOf()===fieldSig)return;
 try{prepare();}catch{P.weight=50;P.outline=0;prepare();say('All lines vanished, so line weight was restored.');renderPanel();}
}
function pick(i,fresh){
 const nv=all()[i].v,old=P;
 const ownBg=nv.bgType!==DEF.bgType||nv.bg1!==DEF.bg1;   /* 자기 배경이 있는 Preset은 배경도 함께 적용해 썸네일과 같게 */
 const keep=fresh?[]:i<PRESETS.length?[...LAYOUT,...(!nv.embOn&&!old.embOn&&!ownBg&&!bgFromPreset?BACKDROP:[])]:['weight','outline'];
 cur=i;P={...nv};if(!fresh&&i<PRESETS.length)bgFromPreset=ownBg&&!nv.embOn;
 if(fresh){P.weight=baseWeight;P.outline=old.outline;}
 for(const k of keep)P[k]=old[k];
 if(!fresh){const nm=all()[i].name,k=recent.indexOf(nm);if(k>=0)recent.splice(k,1);recent.unshift(nm);recent.length=Math.min(recent.length,12);lsSet('chromor-recent',recent);renderCats();}
 syncField();markPreset();if(tab!=='Presets')renderPanel();invalidate();say(all()[i].name);
}
function markPreset(){
 document.querySelectorAll('.sw').forEach(b=>b.setAttribute('aria-checked',+b.dataset.i===cur));
 $('delMine').hidden=cur<PRESETS.length;
}
/* 가로로 넘치는 줄에서 누른 항목을 가운데로 — 옆 항목이 더 있으면 보이게 따라 움직인다 */
function centerIn(box,prev){
 const on=box.querySelector('[aria-selected=true],[aria-pressed=true]');if(!on)return;
 box.scrollLeft=prev;
 const to=Math.max(0,Math.min(box.scrollWidth-box.clientWidth,on.offsetLeft-box.clientWidth/2+on.clientWidth/2));
 if(Math.abs(to-prev)>1)box.scrollTo({left:to,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});
}
function renderCats(){
 const cats=$('cats'),prevX=cats.scrollLeft;cats.textContent='';
 for(const c of ['All','Favorite','Recent',...CATEGORIES.slice(1)]){
  if(c==='Custom'&&!mine.length)continue;
  if(c==='Favorite'&&!favs.size&&category!==c)continue;
  if(c==='Recent'&&!recent.length&&category!==c)continue;
  cats.append(pressed(el('button',{type:'button',textContent:c==='Favorite'?'★ Favorites':c,onclick:()=>{category=c;renderCats();applyCat();}}),c===category));
 }
 centerIn(cats,prevX);
}
function applyCat(){
 const L=all();let n=0;
 document.querySelectorAll('.sw').forEach(b=>{const h=!inCat(L[+b.dataset.i]);b.hidden=h;if(!h)n++;});
 $('presets').dataset.empty=n?'':'1';$('pcount').textContent=n+' presets';
}
function renderLibrary(){
 const box=$('presets');box.textContent='';$('pcount').textContent=all().length+' presets';
 all().forEach((p,i)=>{
  const star=el('span',{className:'fav',role:'button',tabIndex:0,title:'Favorite'});
  const paint=()=>{const on=favs.has(p.name);star.innerHTML=on?ICON.starOn:ICON.star;star.classList.toggle('on',on);star.setAttribute('aria-label',(on?'Remove favorite ':'Favorite ')+p.name);};
  const toggle=e=>{e.preventDefault();e.stopPropagation();favs.has(p.name)?favs.delete(p.name):favs.add(p.name);lsSet('chromor-fav',[...favs]);paint();
   if(category==='Favorite'&&!favs.size)category='All';renderCats();applyCat();};
  star.onclick=toggle;star.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')toggle(e);};paint();
  const b=el('button',{type:'button',className:'sw',onclick:()=>pick(i)},el('div',{className:'tb'},el('canvas',{id:'th'+i,width:1,height:1})),star,el('span',{textContent:p.name}));
  b.setAttribute('role','radio');b.dataset.i=i;box.append(b);
 });
 renderCats();applyCat();markPreset();watchThumbs();
}
const tabNames=()=>[...(mobile.matches?['Presets']:[]),...TABS.map(t=>t.name),'Vector','Tools'];
function renderTabs(){
 const box=$('tabs'),prevX=box.scrollLeft;box.textContent='';
 for(const name of tabNames()){
  const b=el('button',{type:'button',textContent:name,onclick:()=>{tab=name;renderTabs();renderPanel();$('scroll').scrollTop=0;if(name==='Vector')setView('vector');else if(view==='vector')setView('result');}});
  b.setAttribute('role','tab');b.setAttribute('aria-selected',name===tab);box.append(b);
 }
 centerIn(box,prevX);
}
function applyColorway(c){
 const [s,m,h,a,b]=c;
 Object.assign(P,cols(s,m,h,a,b),{irid:0,hue:50,sat:50,tint:0,gradAmt:0});
 renderPanel();invalidate();
}

/* ── 자체 팝업 ── */
const pop=$('pop'),scrim=$('scrim');let popAnchor=null;
function openPop(anchor,content,title){
 closePop();pop.textContent='';
 pop.append(el('div',{className:'poph'},el('span',{textContent:title}),el('button',{type:'button',className:'done',textContent:'Done',onclick:closePop})),content);
 pop.hidden=scrim.hidden=false;
 const sheet=mobile.matches;pop.classList.toggle('sheet',sheet);
 if(sheet){pop.style.left=pop.style.top='';}
 else{
  const r=anchor.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
  /* anchors in the right half open right-aligned, so the popup never spills over the neighbouring panel */
  const right=r.left+r.width/2>innerWidth/2;
  pop.style.left=Math.round(Math.min(innerWidth-w-10,Math.max(10,right?r.right-w:r.left)))+'px';
  pop.style.top=Math.round(r.bottom+8+h>innerHeight-10?Math.max(10,r.top-h-8):r.bottom+8)+'px';
 }
 popAnchor=anchor;anchor.setAttribute('aria-expanded','true');
}
function closePop(){
 if(pop.hidden)return;pop.hidden=scrim.hidden=true;
 if(popAnchor){popAnchor.setAttribute('aria-expanded','false');if(popAnchor.isConnected)popAnchor.focus({preventScroll:true});popAnchor=null;}
}
scrim.addEventListener('pointerdown',e=>{e.preventDefault();closePop();});
addEventListener('keydown',e=>{if(e.key==='Escape')closePop();});
addEventListener('resize',()=>{if(!mobile.matches)closePop();});

function dropdown(opts,value,on,label,cls='',short=null){
 let val=value;
 const txt=el('span',{className:'ddt'});
 const b=el('button',{type:'button',className:'dd '+cls},txt,icon('chev'));
 b.setAttribute('aria-haspopup','listbox');b.setAttribute('aria-expanded','false');
 b.set=v=>{val=v;txt.textContent=(short||opts)[v]??label;b.setAttribute('aria-label',label+(opts[v]?': '+opts[v]:''));};b.set(val);
 b.onclick=()=>{
  const list=el('div',{className:'list'});list.setAttribute('role','listbox');list.setAttribute('aria-label',label);
  const items=opts.map((o,i)=>{const it=el('button',{type:'button',className:'opt'},el('span',{textContent:o}),icon('check'));
   it.setAttribute('role','option');it.setAttribute('aria-selected',i===val);it.onclick=()=>{closePop();on(i);};return it;});
  list.append(...items);
  list.onkeydown=e=>{const k=items.indexOf(document.activeElement);
   if(e.key==='ArrowDown'){e.preventDefault();items[Math.min(items.length-1,k+1)].focus();}
   if(e.key==='ArrowUp'){e.preventDefault();items[Math.max(0,k-1)].focus();}};
  openPop(b,list,label);(items[val]||items[0]).focus({preventScroll:true});
 };
 return b;
}

const hex2rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const rgb2hex=c=>'#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
function rgb2hsv([r,g,b]){r/=255;g/=255;b/=255;const M=Math.max(r,g,b),m=Math.min(r,g,b),d=M-m;let h=0;
 if(d){h=M===r?((g-b)/d)%6:M===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360;}return [h,M?d/M:0,M];}
function hsv2rgb(h,s,v){const f=n=>{const k=(n+h/60)%6;return (v-v*s*Math.max(0,Math.min(k,4-k,1)))*255;};return [f(5),f(3),f(1)];}
const SWATCHES=['#000000','#1c1c1c','#4a4a4a','#8c8c8c','#c8c8c8','#ffffff','#f1e4c6','#d4a24c','#c27a6e','#a4502a','#b01238','#ff4fd8','#6b35c9','#1d4fd0','#27d3ff','#138a66','#9dff6b','#ffd84a'];
let recentCols=[];
/* 처음엔 모양·Background·Emboss처럼 랜덤으로 바꾸지 않을 옵션이 잠겨 있다. 잠금을 풀면 그 옵션도 랜덤에 포함된다. */
const DEFAULT_LOCK=[...MOTION,'weight','outline','size','spin','bgType','bg1','bg2','bgAngle','embOn','embDir','embPlate','embHeight','embSoft','embSwell','embAmt','embLight','embGloss'];
const locked=new Set(DEFAULT_LOCK);
let lockPaints=[];const updLockAll=()=>{const b=$('lockAll');if(!b)return;const on=ALLKEYS().every(k=>locked.has(k));b.textContent=on?'Unlock':'Lock';b.setAttribute('aria-pressed',on);b.title=on?'Unlock everything for random':'Lock everything against random';};const repaintLocks=()=>{lockPaints.forEach(f=>f());updLockAll()};
const ALLKEYS=()=>TABS.flatMap(t=>t.items).filter(i=>i.k&&i.type!=='head').map(i=>i.k);
function groupKeys(items,from){const ks=[];for(let n=from+1;n<items.length&&items[n].type!=='head';n++)if(items[n].k)ks.push(items[n].k);return ks;}
const LOCK_SHUT='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><rect x="2.5" y="5.5" width="7" height="5" rx="1.2" fill="currentColor"/></svg>';
const LOCK_OPEN='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 5.5V3.6a2 2 0 0 1 3.9-.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><rect x="2.5" y="5.5" width="7" height="5" rx="1.2" fill="currentColor"/></svg>';
function lockBase(isOn,toggle,label,cls){
 const b=el('button',{type:'button',className:'lock'+(cls?' '+cls:'')});
 const paint=()=>{const on=isOn();b.innerHTML=on?LOCK_SHUT:LOCK_OPEN;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);
  b.title=on?'Locked · skipped by random':'Lock when randomizing';};
 b.setAttribute('aria-label',label+' lock for random');paint();lockPaints.push(paint);
 b.onclick=e=>{e.stopPropagation();toggle();repaintLocks();};
 return b;
}
const IC_RESET='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 5.2A3.8 3.8 0 1 1 3 8.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M2.2 2.3v3h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const IC_DICE='<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.8" y="1.8" width="8.4" height="8.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="4.4" cy="4.4" r=".9" fill="currentColor"/><circle cx="7.6" cy="7.6" r=".9" fill="currentColor"/></svg>';
function resetKeys(keys,label){
 const pv=all()[cur].v;
 for(const k of keys){P[k]=k==='weight'?baseWeight:k==='outline'?0:(k in pv?pv[k]:DEF[k]);
  if(DEFAULT_LOCK.includes(k))locked.add(k);else locked.delete(k);}
 if(keys.includes('weight')||keys.includes('outline'))syncField();
 renderPanel();invalidate();say(label+' reset.');
}
/* 항목·섹션·전체 공통: 초기화 / 랜덤 버튼. mode: item | group | all */
function itemTools(keys,label,mode='item'){
 const w=el('span',{className:'tools'});
 const mk=(svg,title,fn)=>{const b=el('button',{type:'button',className:'tbt',title});b.innerHTML=svg;b.setAttribute('aria-label',title);b.onclick=e=>{e.stopPropagation();fn();};return b;};
 w.append(mk(IC_RESET,'Reset '+label,()=>mode==='all'?$('reset').onclick():resetKeys(keys,label)));
 if(keys.some(k=>GEN.has(k)))w.append(mk(IC_DICE,'Randomize '+label,()=>mode==='all'?randomize():randomize(keys,label,mode==='item')));
 return w;
}
function lockBtn(k,label){return lockBase(()=>locked.has(k),()=>locked.has(k)?locked.delete(k):locked.add(k),label);}
function lockGroup(keys,label,cls){
 return lockBase(()=>keys.length>0&&keys.every(k=>locked.has(k)),()=>{const all=keys.every(k=>locked.has(k));keys.forEach(k=>all?locked.delete(k):locked.add(k));},label,cls);
}
function openColor(anchor,label,get,set){
 let [h,s,v]=rgb2hsv(hex2rgb(get()));
 const knob=el('i'),sv=el('div',{className:'sv',tabIndex:0},knob),hk=el('i'),hue=el('div',{className:'hue',tabIndex:0},hk);
 sv.setAttribute('aria-label',label+' saturation and brightness');hue.setAttribute('aria-label',label+' color');
 const hexIn=el('input',{type:'text',className:'hexin',maxLength:7,spellcheck:false,autocomplete:'off'});hexIn.setAttribute('aria-label',label+' HEX value');
 const prev=el('span',{className:'cprev'});
 const remember=()=>{const x=get();recentCols=[x,...recentCols.filter(c=>c!==x)].slice(0,6);};
 const paint=from=>{const hex=rgb2hex(hsv2rgb(h,s,v));
  sv.style.setProperty('--h',`hsl(${h} 100% 50%)`);knob.style.left=s*100+'%';knob.style.top=(1-v)*100+'%';hk.style.left=h/360*100+'%';
  hk.style.background=`hsl(${h} 100% 50%)`;prev.style.background=hex;if(from!=='hex')hexIn.value=hex.toUpperCase();return hex;};
 const commit=from=>set(paint(from));
 const drag=(e0,fn)=>{e0.onpointerdown=e=>{e0.setPointerCapture(e.pointerId);fn(e);e0.onpointermove=fn;};
  e0.onpointerup=e0.onpointercancel=()=>{e0.onpointermove=null;remember();};};
 drag(sv,e=>{const r=sv.getBoundingClientRect();s=clamp((e.clientX-r.left)/r.width);v=1-clamp((e.clientY-r.top)/r.height);commit();});
 drag(hue,e=>{const r=hue.getBoundingClientRect();h=clamp((e.clientX-r.left)/r.width)*359.9;commit();});
 sv.onkeydown=e=>{const d={ArrowLeft:[-.03,0],ArrowRight:[.03,0],ArrowUp:[0,.03],ArrowDown:[0,-.03]}[e.key];if(!d)return;e.preventDefault();s=clamp(s+d[0]);v=clamp(v+d[1]);commit();};
 hue.onkeydown=e=>{const d={ArrowLeft:-4,ArrowRight:4}[e.key];if(!d)return;e.preventDefault();h=(h+d+360)%360;commit();};
 hexIn.onchange=()=>{let t=hexIn.value.trim();if(t[0]!=='#')t='#'+t;
  if(/^#[0-9a-f]{6}$/i.test(t)){[h,s,v]=rgb2hsv(hex2rgb(t));commit('hex');hexIn.value=t.toUpperCase();remember();}else paint();};
 const sw=el('div',{className:'swatches'},...[...new Set([...recentCols,...SWATCHES])].slice(0,18).map(c=>{
  const b=el('button',{type:'button',title:c.toUpperCase()});b.style.background=c;b.setAttribute('aria-label',c);
  b.onclick=()=>{[h,s,v]=rgb2hsv(hex2rgb(c));commit();remember();};return b;}));
 openPop(anchor,el('div',{className:'picker'},sv,hue,el('div',{className:'hexrow'},prev,hexIn),sw),label);
 paint();sv.focus({preventScroll:true});
}
function colorChip(i){
 const dot=el('i'),hex=el('em',{textContent:P[i.k].toUpperCase()});dot.style.background=P[i.k];
 const b=el('button',{type:'button',className:'chip'},dot,el('span',{},el('b',{textContent:i.label}),hex));
 const wrap=el('div',{className:'chipw'},b,lockBtn(i.k,i.label),el('span',{className:'ctools'},itemTools([i.k],i.label)));
 b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');
 b.onclick=()=>openColor(b,i.label,()=>P[i.k],x=>{P[i.k]=x;dot.style.background=x;hex.textContent=x.toUpperCase();invalidate();});
 return wrap;
}
function slider(id,label,value,show,oninput,onchange,onreset,key){
 const out=el('button',{type:'button',className:'val',textContent:show(value),title:'Click to reset'});
 out.setAttribute('aria-label',label+' reset');
 const r=el('input',{type:'range',min:0,max:100,value,id});
 const set=v=>{r.value=v;r.style.setProperty('--p',v+'%');out.textContent=show(v);oninput(v);};
 r.style.setProperty('--p',value+'%');
 r.oninput=()=>set(+r.value);if(onchange)r.onchange=onchange;
 out.onclick=()=>{set(onreset());onchange&&onchange();};
 const lab=el('div',{className:'lab'},el('label',{htmlFor:id,textContent:label}));if(key){lab.prepend(lockBtn(key,label));lab.append(itemTools([key],label));}
 return el('div',{className:'sl'},lab,r,out);
}
function seg(options,active,on,label){
 const g=el('div',{className:'seg'});g.setAttribute('role','group');label&&g.setAttribute('aria-label',label);
 options.forEach((o,n)=>g.append(pressed(el('button',{type:'button',textContent:o,onclick:()=>on(n)}),n===active)));
 return g;
}
function switchRow(i){
 const b=el('button',{type:'button',className:'switch'},el('span',{textContent:i.label}),el('i'));
 b.setAttribute('role','switch');b.setAttribute('aria-checked',P[i.k]===1);
 b.onclick=()=>{
  P[i.k]=P[i.k]?0:1;

  renderPanel();invalidate();};
 return el('div',{className:'swrow'},b,lockBtn(i.k,i.label),el('span',{className:'stools'},itemTools([i.k],i.label)));
}
const visSig=()=>ITEMS.filter(i=>i.when).map(i=>+i.when(P)).join('');
let lastSig='';
const relayout=()=>{if(visSig()!==lastSig)renderPanel();};
function renderPanel(){
 closePop();lockPaints=[];
 const box=$('controls'),keep=$('scroll').scrollTop;box.textContent='';
 $('library').hidden=mobile.matches&&tab!=='Presets';box.hidden=tab==='Presets';
 if(tab==='Presets')return;
 if(tab==='Vector'){renderVectorPanel(box);return;}
 if(tab==='Tools'){renderToolsPanel(box);return;}
 lastSig=visSig();
 let colors=null;
 const allItems=TABS.find(t=>t.name===tab).items,hasAdv=allItems.some(i=>i.adv&&(!i.when||i.when(P))&&i.type!=='head');
 const tabItems=allItems.filter(i=>!i.adv||advOpen);
 updLockAll();
 for(const [n,i] of tabItems.entries()){
  if(i.when&&!i.when(P))continue;
  if(i.type==='color'){if(!colors){colors=el('div',{className:'colors'});box.append(colors);}colors.append(colorChip(i));continue;}
  colors=null;
  if(i.type==='action'){
   const row=el('div',{className:'two'},el('button',{type:'button',className:'btn tbtn',textContent:envTex?'Change photo':'Upload photo',onclick:chooseEnvPhoto}));
   if(envTex)row.append(el('button',{type:'button',className:'btn tbtn',textContent:'Remove photo',onclick:()=>{clearEnvImage();renderPanel();invalidate();}}));
   else row.append(el('p',{className:'tnote',textContent:'The photo’s light and dark areas show up as reflections.'}));
   box.append(row);continue;}
  if(i.type==='head'){const ks=groupKeys(tabItems,n),h=el('h2',{className:'hd'},el('span',{textContent:i.label}));
   if(ks.length)h.append(el('span',{className:'gt'},itemTools(ks,i.label,'group'),lockGroup(ks,i.label,'lockgrp')));box.append(h);continue;}
  if(i.type==='colorway'){
   const g=el('div',{className:'ways'});
   for(const w of COLORWAYS){const [s,m,h,a]=w.c,dot=el('i');
    dot.style.background=`conic-gradient(${h} 0 33%,${m} 0 66%,${s} 0)`;   /* Highlight·Midtone·Shadow을 나눠 보여 준다 */
    g.append(el('button',{type:'button',title:w.name,onclick:()=>applyColorway(w.c)},dot,el('span',{textContent:w.name})));}
   box.append(el('h2',{textContent:i.label}),g);continue;
  }
  if(i.toggle){box.append(switchRow(i));continue;}
  const pickOpt=n=>{P[i.k]=n;if(i.k==='texType'&&n&&!P.texAmt)P.texAmt=50;if(i.k==='mapType'&&n&&!P.mapAmt)P.mapAmt=85;renderPanel();invalidate();};
  if(i.type==='select'){
   box.append(el('div',{className:'field'},el('div',{className:'lab'},lockBtn(i.k,i.label),el('span',{textContent:i.label}),itemTools([i.k],i.label)),
    i.opts.length>3?dropdown(i.opts,P[i.k],pickOpt,i.label):seg(i.opts,P[i.k],pickOpt,i.label)));continue;
  }
  const show=v=>i.zero&&v===0?i.zero:i.bi?(v>50?'+':'')+(v-50):String(v);
  const shapeKey=i.k==='weight'||i.k==='outline';
  box.append(slider('p_'+i.k,i.label,P[i.k],show,v=>{P[i.k]=v;invalidate();},
   shapeKey?()=>{syncField();relayout();}:relayout,()=>i.k==='weight'?baseWeight:i.k==='outline'?0:all()[cur].v[i.k],i.k));
 }
 if(tab==='Effects'&&P.spark>0)box.append(el('button',{type:'button',className:'btn ghost',textContent:'Move sparkles',onclick:()=>{sparkSeed++;placeSparks();invalidate();}}));
 if(tab==='Backdrop'&&P.embOn)box.prepend(el('p',{className:'note',textContent:'While embossing, background and logo are one metal plate, so the plate color follows the metal colors in the Color tab.'}));
 $('scroll').scrollTop=keep;
}

/* ───────── Vector 패널과 View ───────── */
function renderVectorPanel(box){
 if(source.kind==='svg'){
  box.append(el('p',{className:'note',textContent:'SVG is already vector, so it is used as is. Lines stay sharp at any export size.'}));
  box.append(el('button',{type:'button',className:'btn',textContent:'Show outline analysis',onclick:()=>{try{vectorize();renderPanel();setView('vector');}catch{say('No outline found.');}}}));
  if(!source.vec)return;
 }
 const v=source.vec,an=v.an;
 const stat=(k,val)=>el('div',{},el('dt',{textContent:k}),el('dd',{textContent:val}));
 box.append(el('dl',{className:'stats'},
  stat('Original',an.nw+' × '+an.nh),stat('Background',an.transparent?'Transparent':'Remove solid color'),
  stat('Shapes / holes',v.shapes+' / '+v.holes),stat('Anchors / corners',v.anchors+' / '+v.corners)));
 if(source.kind==='raster'){
  const redo=()=>{const old=source.vec;try{vectorize();prepare();showVector();renderPanel();}catch{source.vec=old;say('No outline would remain. Lower the value.');}};
  const T=(k,label,def)=>slider('v_'+k,label,trace[k],String,x=>{trace[k]=x;},redo,()=>def);
  box.append(el('h2',{textContent:'Conversion'}),T('threshold',an.transparent?'Alpha threshold':'Background threshold',50),T('smooth','Smooth curves',25),T('corner','Corner sensitivity',50),T('despeckle','Remove specks',15));
  if(!an.transparent)box.append(el('div',{className:'field'},el('span',{textContent:'Selection'}),seg(['Logo','Invert'],trace.invert?1:0,n=>{trace.invert=!!n;redo();})));
 }
 box.append(el('button',{type:'button',className:'btn',textContent:'Save vector SVG',onclick:saveSvg}));
}
const NS='http://www.w3.org/2000/svg';
function showVector(){
 const s=$('vec');s.textContent='';
 if(!source.vec){try{vectorize();}catch{return;}}
 const {d,nodes,bbox:[x,y,w,h]}=source.vec,side=Math.max(w,h)/FIT;
 s.setAttribute('viewBox',[x+w/2-side/2,y+h/2-side/2,side,side].join(' '));
 const path=document.createElementNS(NS,'path');path.setAttribute('d',d);path.setAttribute('class','shape');s.append(path);
 const r=side/420,dots=document.createElementNS(NS,'path');
 dots.setAttribute('d',nodes.map(p=>`M${p[0]-r} ${p[1]-r}h${2*r}v${2*r}h${-2*r}Z`).join(''));dots.setAttribute('class','nodes');s.append(dots);
}
function setView(v){
 view=v;
 document.querySelectorAll('#views button').forEach(b=>pressed(b,b.dataset.v===v));
 $('orig').hidden=v!=='orig';$('vec').toggleAttribute('hidden',v!=='vector');canvas.style.visibility=v==='result'?'':'hidden';
 if(v==='vector')showVector();pinShow();invalidate();
}
/* ───────── Before / after: 지금 모습을 고정해 두고 나눔선으로 비교 ───────── */
const pinImg=el('img',{id:'pinimg',alt:'Pinned look',hidden:true}),pinBar=el('div',{id:'pinbar',hidden:true,role:'slider',tabIndex:0},el('i'));
pinBar.setAttribute('aria-label','Compare before and after');
let pinX=.5,pinOn=false;
const pinned=()=>pinOn;
function pinShow(){const v=pinOn&&view==='result';pinImg.hidden=pinBar.hidden=!v;if(v){pinImg.style.clipPath=`inset(0 ${100-pinX*100}% 0 0)`;pinBar.style.left=pinX*100+'%';}}
function pinLook(){draw(2);pinImg.src=canvas.toDataURL();pinOn=true;pinX=.5;pinShow();say('Pinned. Drag the divider to compare.');}
function clearPin(){pinOn=false;pinImg.removeAttribute('src');pinShow();}
$('stage').append(pinImg,pinBar);
{let drag=false;const mv=e=>{if(!drag)return;const r=$('stage').getBoundingClientRect();pinX=Math.min(.98,Math.max(.02,(e.clientX-r.left)/r.width));pinShow();};
 pinBar.addEventListener('pointerdown',e=>{e.stopPropagation();drag=true;pinBar.setPointerCapture(e.pointerId);});
 pinBar.addEventListener('pointermove',mv);
 pinBar.addEventListener('pointerup',()=>{drag=false;});pinBar.addEventListener('pointercancel',()=>{drag=false;});
 pinBar.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){pinX=Math.max(.02,pinX-.05);pinShow();}if(e.key==='ArrowRight'){pinX=Math.min(.98,pinX+.05);pinShow();}});}
const IN_APP=/Instagram|FBAN|FBAV|KAKAOTALK|Line\/|NAVER\(inapp|DaumApps/i.test(navigator.userAgent);
/* when the host cannot save files: show the result so it can be pressed-and-held, and point to a real browser */
function showResult(name,blob){
 const url=URL.createObjectURL(blob),isVid=/\.(mp4|webm)$/i.test(name);
 const ov=el('div',{className:'resultov',role:'dialog'});ov.setAttribute('aria-label','Result');
 const media=isVid?el('video',{src:url,controls:true,loop:true,muted:true,autoplay:true,playsInline:true}):el('img',{src:url,alt:name});
 const close=()=>{ov.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const copy=el('button',{type:'button',className:'btn',textContent:'Copy page link',onclick:async()=>{try{await navigator.clipboard.writeText(location.href);copy.textContent='Link copied';}catch{copy.textContent='Copy failed';}}});
 ov.append(el('div',{className:'rtop'},el('b',{textContent:name}),el('button',{type:'button',className:'btn',textContent:'Close',onclick:close})),
  el('div',{className:'rbody'},media),
  el('p',{className:'rnote',textContent:isVid?'This app cannot save files. Open the page link in Chrome or Safari to download the video.':'This app cannot save files. Press and hold the image to save it, or open the page link in Chrome or Safari.'}),
  el('div',{className:'rbtn'},copy));
 document.body.append(ov);
}
async function saveFile(name,blob){
 const fallback=codes=>{try{showResult(name,blob);}catch{}throw Object.assign(new Error('nodl'),{code:'nodl',shown:true});};
 if(downloads){const d=await downloads;
  if(!d){if(IN_APP)return fallback();else throw Object.assign(new Error('nodl'),{code:'nodl'});}
  try{await d.save({filename:name,data:blob});}
  catch(e){if(['host_unavailable','unavailable','not_granted','capability_disabled','capability_removed','transform_error'].includes(e&&e.code))return fallback();throw e;}}
 else if(IN_APP){return fallback();}
 else{const url=URL.createObjectURL(blob);el('a',{href:url,download:name}).click();setTimeout(()=>URL.revokeObjectURL(url),8000);}
}
const saveError=e=>e.shown?'Saving is blocked in this app. Press and hold the image, or open the page in a browser.':e.code==='declined'?'Save cancelled.':e.code==='cancel'?'Export stopped.'
 :e.code==='host_unavailable'?'Saving is not available in this app. Open the page in a browser or on a computer.'
 :e.code==='too_large'?'File too large. Lower it to 4096px.'
 :e.code==='nodl'?'Saving is not available on this screen. Open the page on claude.ai.'
 :e.message==='size'?'This device does not have enough memory for this size. Try one step lower.':'Could not save. Please try again in a moment.';
async function saveSvg(){
 const {d,bbox:[x,y,w,h]}=source.vec,r=v=>Math.round(v*100)/100;
 const text=`<svg xmlns="${NS}" viewBox="${r(x)} ${r(y)} ${r(w)} ${r(h)}" width="${r(w)}" height="${r(h)}"><path fill="#000" fill-rule="evenodd" d="${d}"/></svg>`;
 try{await saveFile(source.name+'-vector.svg',new Blob([text],{type:'image/svg+xml'}));say('SVG saved.');}catch(e){say(saveError(e));}
}

const GEN=new Set('profile bevel depth soft wave waveSize env contrast rough detail rotate tilt flatGrad cShadow cMid cHigh cA cB cRim cEdge cSpark cGlow accent irid iridMode iridFreq iridShift disp texType texAmt texScale texAngle tex2Type tex2Amt tex2Scale rim glow spark grain glass weight outline size spin bgType bg1 bg2 bgAngle embOn embDir embPlate embHeight embSoft embSwell embAmt embLight embGloss'.split(' '));
/* scope가 있으면 그 키들만 랜덤 (force=true면 잠금 무시) */
function randomize(scope,label,force){
 if(!Array.isArray(scope))scope=null;
 const old={...P};
 const L=scope?new Set(Object.keys(P).filter(k=>!scope.includes(k)||!GEN.has(k)||(!force&&locked.has(k)))):locked;
 const r=(a,b)=>Math.round(a+Math.random()*(b-a));
 const hsl=(h,s,l)=>{h=(h+360)%360;const f=n=>{const k=(n+h/30)%12,a=s*Math.min(l,1-l);return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return '#'+f(0)+f(8)+f(4);};
 const h=Math.random()*360,h2=h+r(60,200);
 const base={...DEF};for(const k of [...LAYOUT,...BACKDROP,...EMBOSS,'embPlate'])base[k]=P[k];
 P={...base,profile:r(0,4),bevel:r(35,80),depth:r(40,70),soft:r(10,45),wave:r(0,40),waveSize:r(35,75),
  env:r(0,5),contrast:r(45,68),rough:r(0,30),detail:r(0,30),rotate:r(0,100),tilt:r(35,65),flatGrad:r(10,60),
  ...cols(hsl(h,.6,.05),hsl(h,.35+Math.random()*.4,.45),hsl(h2,.5,.95),hsl(h2,.95,.55),hsl(h+r(-40,40),.85,.6)),
  accent:r(0,70),irid:Math.random()<.4?r(40,95):0,iridMode:r(0,1),iridFreq:r(25,65),iridShift:r(0,100),disp:r(0,35),
  texType:Math.random()<.3?r(1,13):0,texAmt:r(25,55),texScale:r(30,70),texAngle:r(0,100),tex2Type:Math.random()<.15?r(1,13):0,tex2Amt:r(15,40),tex2Scale:r(30,70),
  rim:r(0,60),glow:r(0,45),spark:Math.random()<.35?r(10,40):0,grain:r(0,22),
  glass:Math.random()<.15?r(25,65):0};
 const U=k=>!L.has(k);
 if(U('weight'))P.weight=Math.round(Math.max(0,Math.min(100,baseWeight+r(-12,12))));
 if(U('outline'))P.outline=Math.random()<.25?r(15,60):0;
 if(U('size'))P.size=r(48,66);
 if(U('spin'))P.spin=r(35,65);
 if(U('bgType')){P.bgType=r(0,2);}
 if(U('bg1'))P.bg1=hsl(h,.3,.03);
 if(U('bg2'))P.bg2=hsl(h2,.4,.12);
 if(U('bgAngle'))P.bgAngle=r(0,100);
 if(U('embOn'))P.embOn=Math.random()<.5?1:0;
 if(U('embDir'))P.embDir=Math.random()<.2?1:0;
 if(U('embPlate'))P.embPlate=r(0,3);
 if(U('embHeight'))P.embHeight=r(35,70);
 if(U('embSoft'))P.embSoft=r(25,65);
 if(U('embSwell'))P.embSwell=r(15,75);
 if(U('embAmt'))P.embAmt=r(40,70);
 if(U('embLight'))P.embLight=r(30,90);
 if(U('embGloss'))P.embGloss=r(40,85);
 for(const k of L)if(!(k in{weight:1,outline:1,size:1,spin:1,bgType:1,bg1:1,bg2:1,bgAngle:1,embOn:1,embDir:1,embPlate:1,embHeight:1,embSoft:1,embSwell:1,embAmt:1,embLight:1,embGloss:1}))P[k]=old[k];
 syncField();
 renderPanel();invalidate();say(scope?`${label} randomized.`:locked.size?`Random mix created (${locked.size} locked kept)`:'Random mix created.');
}


/* Similar: stay close to an anchor look so repeated presses never drift away from it.
   Every press picks its own strength (subtle / medium / bold) and each value gets its own multiplier. */
let simAnchor=null,simSig='';
function nudge(){
 const sig=JSON.stringify(P);
 if(!simAnchor||sig!==simSig)simAnchor={...P};
 const before={weight:P.weight,outline:P.outline};
 const u=()=>Math.random()+Math.random()-1; /* triangular, -1..1 */
 const r=Math.random(),power=r<.34?.5:r<.7?1.3:2.4; /* subtle · medium · bold */
 const touch=power<1?.45:power<2?.7:.9; /* share of values that move */
 for(const t of TABS)for(const i of t.items){
  if(!i.k||i.type==='head'||locked.has(i.k))continue;
  const base=simAnchor[i.k];
  if(Math.random()>touch){P[i.k]=base;continue;}
  const own=.4+Math.random()*1.2; /* per-value multiplier */
  if(i.type==='range'){
   if(!base)continue; /* effects that are switched off stay off */
   const span=Math.max(3,Math.min(26,base*.2))*power*own;
   P[i.k]=Math.max(0,Math.min(100,Math.round(base+u()*span)));
  }else if(i.type==='color'){
   let [h,s,v]=rgb2hsv(hex2rgb(base));
   h=(h+u()*5*power*own+360)%360;s=clamp(s+u()*.03*power*own);v=clamp(v+u()*.03*power*own);P[i.k]=rgb2hex(hsv2rgb(h,s,v));
  }
 }
 simSig=JSON.stringify(P);
 if(P.weight!==before.weight||P.outline!==before.outline)syncField();
 renderPanel();invalidate();say(locked.size?`Similar look created (${locked.size} locked kept)`:'Similar look created.');
}

async function rememberLogo(name,url,isSvg,img){
 try{
  let data=url;
  if(!/^data:/.test(url)){const k=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   data=c.toDataURL('image/webp',.92);if(!/^data:image\/webp/.test(data))data=c.toDataURL('image/png');isSvg=false;}
  if(data.length>2400000){lsSet('chromor-logo',null);return;}
  lsSet('chromor-logo',{name,url:data,isSvg:!!isSvg});
 }catch{}
}
async function loadSource(name,url,isSvg,quiet,noRemember){
 const img=await loadImg(url);
 const next={name,url,img,kind:'raster',vec:null,isSvg:!!isSvg};
 if(isSvg){const info=inspectSvg(img);if(!info.opaque){next.kind='svg';next.bbox=info.bbox;}}
 const prev=source,prevP=P.weight,prevO=P.outline;
 try{source=next;P.weight=50;P.outline=0;Object.assign(trace,{threshold:50,smooth:25,corner:50,despeckle:15,invert:false});
  if(next.kind==='raster')vectorize();prepare();
  baseWeight=safeWeight(autoWeight(sdfData,FIELD));P.weight=baseWeight;if(baseWeight>50)prepare();}
 catch(e){source=prev;P.weight=prevP;P.outline=prevO;throw e;}
 $('orig').src=url;
 if(!noRemember)rememberLogo(name,url,isSvg,img);
 if(view==='vector')showVector();
 if(tab==='Vector')renderPanel();
 if(tab==='Shape')renderPanel();
 histReset();
 if(!quiet)say(P.weight>50?`Thin lines reinforced with line weight +${P.weight-50}`:next.vec?`Vectorized: ${next.vec.shapes} shapes, ${next.vec.anchors} anchors`:name+' loaded');
}
async function loadFile(file){
 if(!file||!ready||busy)return;
 const isSvg=/svg/i.test(file.type)||/\.svg$/i.test(file.name);
 if(!isSvg&&!/^image\//.test(file.type)&&!/\.(png|jpe?g|webp)$/i.test(file.name)){say('Only SVG, PNG, JPG and WebP files are supported.');return;}
 busyShow(isSvg?'Reading SVG':'Analyzing the image and vectorizing');await new Promise(r=>setTimeout(r,60));
 try{
  const url=isSvg?sizedSvg(await file.text()):URL.createObjectURL(file);
  await loadSource((file.name||'logo').replace(/\.\w+$/,''),url,isSvg);
  sampleDD.set(-1);
 }catch(e){
  say(e.message==='empty'?'No outline found. Choose an image with contrast against its background.':'Could not read the file. Check that it is not damaged.');
 }
 busyHide();
}
function busyShow(text,progress){
 busy=true;$('busy').hidden=false;$('busyText').textContent=text;
 $('bar').hidden=progress===undefined;$('cancel').hidden=progress===undefined;
 if(progress!==undefined)$('bar').value=progress;
}
function busyHide(){busy=false;$('busy').hidden=true;invalidate();}

const useSample=(i,quiet,boot)=>loadSource(SAMPLES[i][0].toLowerCase().replace(' ','-'),sizedSvg(SAMPLES[i][1]),true,quiet,true).then(()=>{if(!boot){lsSet('chromor-logo',null);lsSet('chromor-sample',i);}});
const sampleDD=dropdown([...SAMPLES.map(s=>s[0]),'Make from text…'],0,i=>{if(!ready||busy)return;if(i===SAMPLES.length){openTextPop(sampleDD);return;}sampleDD.set(i);useSample(i);},'Sample logo','small');
sampleDD.id='sample';$('sampleSlot').replaceWith(sampleDD);
const SIZES=[1024,2048,4096,8192];let exportRes=4096,exportClear=false,exportFmt=0;
const FMT=['PNG','Video · one loop','GIF · one loop'];
/* one Export popup: format, size, background and the extra exports */
function openExport(anchor){
 if(!ready||busy)return;
 const seg=(opts,get,set)=>{const w=el('div',{className:'xseg',role:'radiogroup'});
  const paint=()=>[...w.children].forEach((b,i)=>{const on=get()===i;b.classList.toggle('on',on);b.setAttribute('aria-checked',on);});
  opts.forEach((o,i)=>{const b=el('button',{type:'button',className:'segb',textContent:o,onclick:()=>{set(i);paint();upd();}});b.setAttribute('role','radio');w.append(b);});paint();return w;};
 const row=(l,c)=>el('div',{className:'xrow'},el('span',{className:'flab',textContent:l}),c);
 const go=el('button',{type:'button',className:'btn chrome xgo',onclick:()=>{closePop();doExport();}});
 const upd=()=>{go.textContent=['Export PNG','Export video','Export GIF'][exportFmt]+(exportFmt?'':' · '+(exportRes/1024)+'K');updInfo();};
 const note=el('p',{className:'tnote'});
 const sub=(t,fn)=>el('button',{type:'button',className:'btn tbtn',textContent:t,onclick:()=>{closePop();fn();}});

 const many=el('input',{type:'file',multiple:true,accept:'.svg,.png,.jpg,.jpeg,.webp,image/*',hidden:true});
 many.onchange=()=>{closePop();batchExport(many.files);many.value='';};
 const box=el('div',{className:'xpop'},
  row('Format',seg(['PNG','Video','GIF'],()=>exportFmt,i=>{exportFmt=i;note.textContent=i?'Saves one loop with the current motion settings, starting from the frame you see.':'';})),
  row('Size',seg(['1K','2K','4K','8K'],()=>SIZES.indexOf(exportRes),i=>{exportRes=SIZES[i];})),
  row('Background',seg(['With bg','Transparent'],()=>exportClear?1:0,i=>{exportClear=!!i;note.textContent=i&&P.embOn?'Emboss is one plate with the background, so a transparent export is saved with the background.':'';})),
  note,go,
  el('div',{className:'xmore'},el('b',{textContent:'More'}),
   sub('Layers ZIP',layersExport),sub('Contact sheet',sheetExport),el('button',{type:'button',className:'btn tbtn',textContent:'Batch convert',onclick:()=>many.click()}),many));
 upd();openPop(anchor,box,'Export');
}
$('open').onclick=()=>$('file').click();
$('textTool').onclick=e=>{if(ready&&!busy)openTextPop(e.currentTarget);};
const SUN='<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',MOON='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
function setTheme(t){document.documentElement.dataset.theme=t;lsSet('chromor-theme',t);const b=$('theme');b.innerHTML=t==='dark'?SUN:MOON;b.title=t==='dark'?'Switch to light mode':'Switch to dark mode';b.setAttribute('aria-label',b.title);}
setTheme(document.documentElement.dataset.theme==='dark'?'dark':'light');
$('theme').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
$('file').onchange=e=>{loadFile(e.target.files[0]);e.target.value='';};
addEventListener('paste',e=>{
 const f=[...e.clipboardData.files][0];if(f){loadFile(f);return;}
 const t=e.clipboardData.getData('text').trim();
 if(/<svg[\s>]/i.test(t))loadFile(new File([t],'pasted.svg',{type:'image/svg+xml'}));
});
let depth=0;
addEventListener('dragenter',e=>{e.preventDefault();depth++;document.body.classList.add('dragging');});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('dragleave',()=>{if(--depth<=0){depth=0;document.body.classList.remove('dragging');}});
addEventListener('drop',e=>{e.preventDefault();depth=0;document.body.classList.remove('dragging');loadFile(e.dataTransfer.files[0]);});
document.querySelectorAll('#views button').forEach(b=>b.onclick=()=>ready&&setView(b.dataset.v));
const ICON_PLAY='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 1.6v12.8L14.2 8z" fill="currentColor"/></svg>',ICON_PAUSE='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 1.8h3.6v12.4H3.2zM9.2 1.8h3.6v12.4H9.2z" fill="currentColor"/></svg>';
function setPlaying(on){playing=on;const b=$('anim');pressed(b,on);b.innerHTML=(on?ICON_PAUSE:ICON_PLAY)+'<span>'+(on?'Pause':'Play')+'</span>';b.setAttribute('aria-label',on?'Pause motion':'Play motion');b.title=on?'Pause motion':'Play motion';if(on&&time<.002)time=.002;invalidate();}
$('anim').onclick=()=>setPlaying(!playing);setPlaying(false);
$('undo').onclick=()=>histGo(-1);
$('redo').onclick=()=>histGo(1);
addEventListener('keydown',e=>{
 if(!(e.ctrlKey||e.metaKey)||e.altKey||/^(INPUT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='range')return;
 const k=e.key.toLowerCase();
 if(k==='z'){e.preventDefault();histGo(e.shiftKey?1:-1);}else if(k==='y'){e.preventDefault();histGo(1);}
});
$('random').onclick=randomize;
$('similar').onclick=nudge;
$('lockAll').onclick=()=>{const ks=ALLKEYS(),all=ks.every(k=>locked.has(k));ks.forEach(k=>all?locked.delete(k):locked.add(k));repaintLocks();say(all?'Everything unlocked for random.':'Everything locked against random.')};
$('reset').onclick=()=>{locked.clear();DEFAULT_LOCK.forEach(k=>locked.add(k));pick(cur,true);say(all()[cur].name+' reset to its defaults.');};
$('saveMine').onclick=()=>{
 let n=1;while(mine.some(m=>m.name==='Custom '+n))n++;
 mine.push({name:'Custom '+n,cat:'Custom',v:{...P}});const ok=store.set(mine);
 cur=all().length-1;renderLibrary();
 say(ok?'Custom '+n+' saved (see Custom presets)':'On this screen, saved presets disappear when you reload.');
};
$('delMine').onclick=()=>{
 const m=mine.splice(cur-PRESETS.length,1)[0];store.set(mine);cur=0;if(!mine.length&&category==='Custom')category='All';renderLibrary();pick(0);say(m.name+' deleted');
};
function place(){
 /* 좁은 화면에서는 Presets 목록이 탭 안으로 들어간다 */
 mobile.matches?$('scroll').prepend($('library')):$('side').append($('library'));
 {const sm=$('sample');if(sm&&sm.parentNode.id!=='actions'&&sm.parentNode!==$('save').parentNode)$('save').parentNode.insertBefore(sm,$('save'))}
 if(!mobile.matches&&tab==='Presets')tab='Shape';
 renderTabs();renderPanel();invalidate();
}
mobile.addEventListener('change',()=>source&&place());
new ResizeObserver(()=>invalidate()).observe($('stage'));

/* ───────── 내보내기 ───────── */
const downloads=window.claude&&window.claude.use?window.claude.use('downloads'):null;
let stop=false;
$('cancel').onclick=()=>{stop=true;$('busyText').textContent='Stopping';};
async function doExport(){
 if(!ready||busy)return;
 if(exportFmt){$('save').disabled=true;try{await motionExport();}finally{$('save').disabled=false;}return;}
 const res=exportRes,clear=exportClear&&!P.embOn,name=`${source.name}-chrome-${res}${clear?'-transparent':''}.png`;
 if(!window.CompressionStream){say('This browser does not support export. Please use an up-to-date browser.');return;}
 stop=false;busyShow(res+'px preparing',0);$('save').disabled=true;
 for(const k in frames){frames[k].free();delete frames[k];}
 try{
  await new Promise(r=>setTimeout(r,60));
  const run=()=>renderPNG(clear?{...P,bgType:3}:P,res,time,(p,text)=>{$('bar').value=p;if(!stop)$('busyText').textContent=text;},()=>stop);
  let blob;
  try{blob=await run();}
  catch(e){if(e.message==='size'&&window._T!==512&&!gl.isContextLost()){window._T=512;say('Low on graphics memory, retrying in smaller tiles.');blob=await run();}else throw e;}
  $('busyText').textContent='Saving';$('cancel').hidden=true;
  await saveFile(name,blob);
  say(`${name} saved (${(blob.size/1048576).toFixed(1)}MB)`);
 }catch(e){if(!['declined','cancel'].includes(e.code))console.error(e);say(saveError(e));}
 finally{busyHide();$('save').disabled=false;}
}
$('save').onclick=e=>openExport(e.currentTarget);

/* ───────── 시작 ───────── */
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;say('Graphics were interrupted. Please reload the page.');});
(async()=>{
 if(!floatOK){say('This browser lacks the required graphics support (WebGL2). Please use an up-to-date browser.');$('save').disabled=true;return;}
 try{
  logoTex=texture(gl.LINEAR_MIPMAP_LINEAR);fieldTex=texture(gl.NEAREST);dummyTex=texture();
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  main=shapeSet(FIELD);thumbShape=shapeSet(256);thumbFrame=frameSet(160,2);thumbOut=target(160,gl.RGBA8,gl.NEAREST);
  const savedLogo=lsGet('chromor-logo',null),savedSample=Math.min(SAMPLES.length-1,Math.max(0,+lsGet('chromor-sample',0)||0));
  let restored=false;
  if(savedLogo&&savedLogo.url){try{await loadSource(savedLogo.name||'logo',savedLogo.url,!!savedLogo.isSvg,true);restored=true;sampleDD.set(-1);}catch{lsSet('chromor-logo',null);}}
  if(!restored){await useSample(savedSample,true,true);sampleDD.set(savedSample);}
  renderLibrary();place();
  try{const s=lsGet('chromor-session',null);if(s&&s.p)applyLook(s,true);}catch{}
  ready=true;requestAnimationFrame(loop);
 }catch(e){console.error(e);say('Could not start the preview. Please reload the page.');}
})();

/* ---- canvas zoom & pan ---- */
(()=>{
 const box=document.querySelector('.stagebox'),st=$('stage'),V={z:1,x:0,y:0},pts=new Map();
 let pd=0,pm=0,rt;
 const clamp=()=>{const w=st.offsetWidth*V.z,b=st.offsetWidth,m=Math.max(0,(w-b)/2)+b*.35;V.x=Math.max(-m,Math.min(m,V.x));V.y=Math.max(-m,Math.min(m,V.y));};
 const apply=()=>{clamp();st.style.transform=V.z===1&&!V.x&&!V.y?'':`translate(${V.x}px,${V.y}px) scale(${V.z})`;
  const f=$('zfit');if(f)f.textContent=V.z===1?'1:1':Math.round(V.z*100)+'%';$('zoomctl').classList.toggle('zoomed',V.z>1);
  clearTimeout(rt);rt=setTimeout(()=>{window.__zoom=V.z;invalidate()},160)};
 const zoomAt=(nz,cx,cy)=>{nz=Math.max(1,Math.min(8,nz));const r=st.getBoundingClientRect(),ox=r.left+r.width/2-V.x,oy=r.top+r.height/2-V.y;
  /* keep the point under the cursor fixed */
  const k=nz/V.z;V.x=(cx-ox)-(cx-ox-V.x)*k;V.y=(cy-oy)-(cy-oy-V.y)*k;V.z=nz;if(nz===1){V.x=V.y=0}apply()};
 const mid=()=>{const r=box.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]};
 box.addEventListener('wheel',e=>{e.preventDefault();zoomAt(V.z*Math.exp(-e.deltaY*(e.ctrlKey?.01:.0018)),e.clientX,e.clientY)},{passive:false});
 box.addEventListener('pointerdown',e=>{if(e.target.closest('#busy,#zoomctl'))return;box.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(pts.size===2){const [p,q]=[...pts.values()];pd=Math.hypot(p[0]-q[0],p[1]-q[1]);pm=0}box.classList.add('pan')});
 box.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;const o=pts.get(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(pts.size===2){const [p,q]=[...pts.values()],d=Math.hypot(p[0]-q[0],p[1]-q[1]);if(pd)zoomAt(V.z*d/pd,(p[0]+q[0])/2,(p[1]+q[1])/2);pd=d}
  else if(pts.size===1&&V.z>1){V.x+=e.clientX-o[0];V.y+=e.clientY-o[1];apply()}});
 const up=e=>{pts.delete(e.pointerId);pd=0;if(!pts.size)box.classList.remove('pan')};
 box.addEventListener('pointerup',up);box.addEventListener('pointercancel',up);
 box.addEventListener('dblclick',e=>{if(e.target.closest('#zoomctl'))return;V.z>1?zoomAt(1,...mid()):zoomAt(2.5,e.clientX,e.clientY)});
 $('zin').onclick=()=>zoomAt(V.z*1.5,...mid());$('zout').onclick=()=>zoomAt(V.z/1.5,...mid());$('zfit').onclick=()=>zoomAt(1,...mid());
})();

