/* ───────── 비트Map → Vector ─────────
   1) 잉크 필드 만들기  2) 등치선(서브픽셀)  3) 코너 검출  4) 베지어 피팅 */
const Vector = (() => {

 /* 이미지를 분석해 0..1 '잉크' 필드를 만든다. 0.5 가 외곽선 */
 function analyze(img, opt){
  const nw=img.naturalWidth||img.width, nh=img.naturalHeight||img.height;
  const up=Math.min(8,Math.max(.05,1600/Math.max(nw,nh)));
  const k=nw>2048||nh>2048?2048/Math.max(nw,nh):Math.max(1,up);
  const pad=8, w=Math.max(1,Math.round(nw*k)), h=Math.max(1,Math.round(nh*k)), W=w+pad*2, H=h+pad*2;
  const c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d',{willReadFrequently:true});x.imageSmoothingQuality='high';x.drawImage(img,pad,pad,w,h);
  const id=x.getImageData(0,0,W,H),d=id.data,F=new Float32Array(W*H);
  let clear=0;
  for(let y=pad;y<pad+h;y++)for(let px=pad;px<pad+w;px++)if(d[(y*W+px)*4+3]<250)clear++;
  const transparent=clear>w*h*.003;
  /* 계단형(반Transparency 가장자리가 거의 없는) 저해상도 Original은 더 매끈하게 */
  let soft=0,solid=0;for(let i=3;i<d.length;i+=4){if(d[i]>12&&d[i]<243)soft++;else if(d[i]>=243)solid++;}
  const jagged=transparent&&k>2&&soft<solid*.12*k;
  let bg=null,threshold=.5;
  if(transparent){
   const t=Math.min(.92,Math.max(.08,opt.threshold/100));
   for(let i=0;i<F.length;i++){const a=d[i*4+3]/255;F[i]=a<t?.5*a/t:.5+.5*(a-t)/(1-t);}
   threshold=t;
  }else{
   /* 테두리 픽셀의 중앙값을 Background색으로 */
   const edge=[[],[],[]];
   const take=(px,py)=>{const i=(py*W+px)*4;for(let j=0;j<3;j++)edge[j].push(d[i+j]);};
   for(let t=0;t<200;t++){const fx=pad+1+Math.floor(t/200*(w-2)),fy=pad+1+Math.floor(t/200*(h-2));
    take(fx,pad+1);take(fx,pad+h-2);take(pad+1,fy);take(pad+w-2,fy);}
   bg=edge.map(a=>a.sort((p,q)=>p-q)[a.length>>1]);
   const dist=new Float32Array(W*H),hist=new Float64Array(443);
   for(let y=pad;y<pad+h;y++)for(let px=pad;px<pad+w;px++){
    const o=y*W+px,i=o*4,v=Math.hypot(d[i]-bg[0],d[i+1]-bg[1],d[i+2]-bg[2]);dist[o]=v;hist[v|0]++;}
   /* 오츠 임계값 */
   let total=0,sum=0;for(let i=0;i<443;i++){total+=hist[i];sum+=i*hist[i];}
   let wb=0,sb=0,best=0,lo=60,hi=60;
   for(let i=0;i<443;i++){wb+=hist[i];if(!wb)continue;const wf=total-wb;if(!wf)break;sb+=i*hist[i];
    const v=wb*wf*(sb/wb-(sum-sb)/wf)**2;
    if(v>best*1.0000001){best=v;lo=hi=i;}else if(v>=best*.9999999)hi=i;}
   const T=Math.max(10,Math.min(400,((lo+hi)/2+.5)*Math.pow(2,(opt.threshold-50)/32)));
   const soft=Math.max(8,T*.8);
   for(let y=0;y<H;y++)for(let px=0;px<W;px++){
    const o=y*W+px;
    if(px<pad||y<pad||px>=pad+w||y>=pad+h){F[o]=0;continue;}
    let v=Math.min(1,Math.max(0,.5+(dist[o]-T)/(2*soft)));
    if(opt.invert)v=1-v;
    F[o]=v;
    const i=o*4;d[i+3]=Math.round(255*Math.min(1,Math.max(0,(opt.invert?1-(dist[o]-T*.5)/T:(dist[o]-T*.5)/T))));
   }
   x.putImageData(id,0,0);
   threshold=T;
  }
  /* 계단 현상을 없애는 가우시안: 확대 배율이 클수록 조금 더 */
  const sigma=.55+(jagged?Math.min(4.6,(k-1)*.62):Math.min(2.6,Math.max(0,k-1)*.36))+opt.smooth/100*1.1;
  return {F:blur(F,W,H,sigma),W,H,pad,w,h,nw,nh,scale:k,transparent,jagged,bg,threshold,color:c};
 }

 function blur(F,W,H,s){
  const r=Math.ceil(s*2.5),kn=[];let n=0;
  for(let i=-r;i<=r;i++){const v=Math.exp(-.5*i*i/(s*s));kn.push(v);n+=v;}
  for(let i=0;i<kn.length;i++)kn[i]/=n;
  const t=new Float32Array(W*H),out=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0;for(let i=-r;i<=r;i++){const xx=x+i<0?0:x+i>=W?W-1:x+i;v+=F[y*W+xx]*kn[i+r];}t[y*W+x]=v;}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=0;for(let i=-r;i<=r;i++){const yy=y+i<0?0:y+i>=H?H-1:y+i;v+=t[yy*W+x]*kn[i+r];}out[y*W+x]=v;}
  return out;
 }

 /* 마칭 스퀘어: 닫힌 Contour선들 */
 function contours(F,W,H){
  const next=new Map(),pts=new Map();
  const point=(id)=>{
   if(pts.has(id))return;
   const o=id>>1,x=o%W,y=(o/W)|0,a=F[o],b=F[(id&1)?o+W:o+1],t=(.5-a)/(b-a||1e-9);
   pts.set(id,(id&1)?[x,y+t]:[x+t,y]);
  };
  const seg=(a,b)=>{point(a);point(b);next.set(a,b);};
  for(let y=0;y<H-1;y++)for(let x=0;x<W-1;x++){
   const o=y*W+x,tl=F[o],tr=F[o+1],br=F[o+W+1],bl=F[o+W];
   const c=(tl>=.5?1:0)|(tr>=.5?2:0)|(br>=.5?4:0)|(bl>=.5?8:0);
   if(c===0||c===15)continue;
   const T=o*2,L=o*2+1,B=(o+W)*2,R=(o+1)*2+1,mid=(tl+tr+br+bl)/4>=.5;
   switch(c){
    case 1:seg(L,T);break;case 2:seg(T,R);break;case 3:seg(L,R);break;case 4:seg(R,B);break;
    case 5:if(mid){seg(R,T);seg(L,B);}else{seg(L,T);seg(R,B);}break;
    case 6:seg(T,B);break;case 7:seg(L,B);break;case 8:seg(B,L);break;case 9:seg(B,T);break;
    case 10:if(mid){seg(T,L);seg(B,R);}else{seg(T,R);seg(B,L);}break;
    case 11:seg(B,R);break;case 12:seg(R,L);break;case 13:seg(R,T);break;case 14:seg(T,L);break;
   }
  }
  const loops=[];
  for(const start of next.keys()){
   if(!next.has(start))continue;
   const loop=[];let id=start;
   while(next.has(id)){loop.push(pts.get(id));const n=next.get(id);next.delete(id);id=n;}
   if(loop.length>5)loops.push(loop);
  }
  return loops;
 }

 const area=l=>{let a=0;for(let i=0;i<l.length;i++){const p=l[i],q=l[(i+1)%l.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;};
 function resample(l,step){
  let len=0;const cum=[0];
  for(let i=0;i<l.length;i++){const p=l[i],q=l[(i+1)%l.length];len+=Math.hypot(q[0]-p[0],q[1]-p[1]);cum.push(len);}
  const n=Math.max(8,Math.round(len/step)),out=[];let j=0;
  for(let i=0;i<n;i++){const s=i*len/n;while(cum[j+1]<s)j++;
   const p=l[j],q=l[(j+1)%l.length],t=(s-cum[j])/(cum[j+1]-cum[j]||1);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);}
  return out;
 }

 /* 코너: 창 Size를 키워도 꺾임 각이 유지되면 모서리, 같이 커지면 곡선 */
 function corners(p,k,limit){
  const n=p.length;if(n<k*6)return [];
  const turn=(i,s)=>{const a=p[(i-s+n)%n],b=p[i],c=p[(i+s)%n];
   let t=Math.atan2(c[1]-b[1],c[0]-b[0])-Math.atan2(b[1]-a[1],b[0]-a[0]);
   while(t>Math.PI)t-=2*Math.PI;while(t<-Math.PI)t+=2*Math.PI;return Math.abs(t);};
  const A=new Float32Array(n);for(let i=0;i<n;i++)A[i]=turn(i,k);
  const found=[];
  for(let i=0;i<n;i++){
   if(A[i]<limit)continue;
   let peak=true;for(let j=-k;j<=k;j++){const q=A[(i+j+n)%n];if(q>A[i]||(q===A[i]&&j<0)){peak=false;break;}}
   if(peak&&turn(i,k*2)<A[i]*1.42)found.push(i);
  }
  return found;
 }
 /* 둥글어진 모서리를 양옆 접선의 교점으로 복원 */
 function line(points){
  let mx=0,my=0;for(const q of points){mx+=q[0];my+=q[1];}mx/=points.length;my/=points.length;
  let xx=0,xy=0,yy=0;for(const q of points){const a=q[0]-mx,b=q[1]-my;xx+=a*a;xy+=a*b;yy+=b*b;}
  const t=.5*Math.atan2(2*xy,xx-yy);return [mx,my,Math.cos(t),Math.sin(t)];
 }
 function sharpen(p,i,k){
  const n=p.length,a=[],b=[],skip=Math.max(2,Math.round(k*.6));
  for(let j=skip;j<=skip+k*1.3;j++){a.push(p[(i-j+n)%n]);b.push(p[(i+j)%n]);}
  const [x1,y1,dx1,dy1]=line(a),[x2,y2,dx2,dy2]=line(b),den=dx1*dy2-dy1*dx2;
  if(Math.abs(den)<.12)return p[i];
  const t=((x2-x1)*dy2-(y2-y1)*dx2)/den,q=[x1+dx1*t,y1+dy1*t];
  return Math.hypot(q[0]-p[i][0],q[1]-p[i][1])<k*1.2?q:p[i];
 }

 /* 베지어 피팅 (Schneider) */
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,s)=>[a[0]*s,a[1]*s];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=a=>{const l=Math.hypot(a[0],a[1])||1;return [a[0]/l,a[1]/l];};
 const bez=(c,t)=>{const u=1-t,a=u*u*u,b=3*u*u*t,d=3*u*t*t,e=t*t*t;
  return [a*c[0][0]+b*c[1][0]+d*c[2][0]+e*c[3][0],a*c[0][1]+b*c[1][1]+d*c[2][1]+e*c[3][1]];};
 function generate(pts,u,t1,t2){
  const a=pts[0],b=pts[pts.length-1];let c00=0,c01=0,c11=0,x0=0,x1=0;
  for(let i=0;i<pts.length;i++){
   const t=u[i],s=1-t,A1=mul(t1,3*s*s*t),A2=mul(t2,3*s*t*t);
   c00+=dot(A1,A1);c01+=dot(A1,A2);c11+=dot(A2,A2);
   const tmp=sub(pts[i],add(mul(a,s*s*s+3*s*s*t),mul(b,3*s*t*t+t*t*t)));
   x0+=dot(A1,tmp);x1+=dot(A2,tmp);
  }
  const det=c00*c11-c01*c01;let l=det?(x0*c11-x1*c01)/det:0,r=det?(c00*x1-c01*x0)/det:0;
  const seg=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(l<seg*1e-4||r<seg*1e-4||l>seg*3||r>seg*3)l=r=seg/3;
  return [a,add(a,mul(t1,l)),add(b,mul(t2,r)),b];
 }
 function reparam(c,pts,u){
  return u.map((t,i)=>{
   const s=1-t,q=bez(c,t);
   const d1=[0,1].map(j=>3*s*s*(c[1][j]-c[0][j])+6*s*t*(c[2][j]-c[1][j])+3*t*t*(c[3][j]-c[2][j]));
   const d2=[0,1].map(j=>6*s*(c[2][j]-2*c[1][j]+c[0][j])+6*t*(c[3][j]-2*c[2][j]+c[1][j]));
   const e=sub(q,pts[i]),den=dot(d1,d1)+dot(e,d2);
   return Math.abs(den)<1e-9?t:Math.min(1,Math.max(0,t-dot(e,d1)/den));
  });
 }
 function fit(pts,t1,t2,tol,out,depth){
  const n=pts.length,a=pts[0],b=pts[n-1];
  if(n<4){const s=Math.hypot(b[0]-a[0],b[1]-a[1])/3;out.push([a,add(a,mul(t1,s)),add(b,mul(t2,s)),b]);return;}
  let u=[0];for(let i=1;i<n;i++)u.push(u[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  u=u.map(v=>v/u[n-1]);
  let c,worst,split;
  for(let it=0;it<5;it++){
   c=generate(pts,u,t1,t2);worst=0;split=n>>1;
   for(let i=1;i<n-1;i++){const e=sub(bez(c,u[i]),pts[i]),d=dot(e,e);if(d>worst){worst=d;split=i;}}
   if(worst<=tol*tol){out.push(c);return;}
   if(worst>tol*tol*16)break;
   u=reparam(c,pts,u);
  }
  if(depth>24){out.push(c);return;}
  split=Math.min(n-3,Math.max(2,split));
  const m=norm(sub(pts[Math.max(0,split-2)],pts[Math.min(n-1,split+2)]));
  fit(pts.slice(0,split+1),t1,m,tol,out,depth+1);
  fit(pts.slice(split),mul(m,-1),t2,tol,out,depth+1);
 }
 function trace(an,opt){
  const loops=contours(an.F,an.W,an.H);
  const unit=Math.max(1,Math.max(an.w,an.h)/1600);
  const minArea=(2+Math.pow(opt.despeckle/100,2)*900)*unit*unit;
  const k=Math.round((5+Math.min(6,Math.max(0,an.scale-1))+(an.jagged?Math.min(10,an.scale*1.3):0))*unit);
  const limit=(58-opt.corner*.42)*Math.PI/180;
  const tol=(.45+opt.smooth/100*1.7+Math.min(1.2,Math.max(0,an.scale-1)*.16)+(an.jagged?Math.min(2.2,an.scale*.28):0))*unit;
  const passes=Math.round(1+opt.smooth/100*10+Math.min(8,Math.max(0,an.scale-1)*1.4)+(an.jagged?an.scale*3:0));
  const out=[];let anchors=0,cornerCount=0,holes=0,x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const raw of loops){
   const ar=area(raw);if(Math.abs(ar)<minArea)continue;
   const p=resample(raw,unit);
   const n=p.length;let cs=corners(p,k,limit);
   const moved=cs.map(i=>sharpen(p,i,k));cs.forEach((i,t)=>p[i]=moved[t]);
   cornerCount+=cs.length;
   const sharp=new Set(cs);
   /* 분할점: 모서리 + (모서리가 2개 미만이면) 매끄럽게 이어지는 보조점 */
   if(cs.length<2){
    const base=cs.length?cs[0]:0,m=cs.length?3:Math.max(2,Math.min(4,Math.floor(n/12)));
    cs=Array.from({length:m},(_,i)=>(base+Math.floor(i*n/m))%n).sort((u,v)=>u-v);
   }
   let q=p;
   for(let t=0;t<passes;t++){const b=q;q=b.map((v,i)=>{if(sharp.has(i))return v;
    const a=b[(i-1+n)%n],c=b[(i+1)%n];return [(a[0]+2*v[0]+c[0])/4,(a[1]+2*v[1]+c[1])/4];});}
   const curves=[],trim=Math.max(1,Math.round(k*.55));
   const tan=idx=>norm(sub(q[(idx+2)%n],q[(idx-2+n)%n]));
   for(let s=0;s<cs.length;s++){
    const i=cs[s],j=cs[(s+1)%cs.length],len=((j-i-1+n)%n)+1,c1=sharp.has(i),c2=sharp.has(j);
    const part=[];
    for(let t=0;t<=len;t++)if(t===0||t===len||((!c1||t>trim)&&(!c2||t<len-trim)))part.push(q[(i+t)%n]);
    const a=part[0],b=part[part.length-1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy);
    if(c1&&c2&&L>2*unit){
     let dev=0;for(const v of part)dev=Math.max(dev,Math.abs((v[0]-a[0])*dy-(v[1]-a[1])*dx)/L);
     if(dev<tol*1.15){curves.push([a,b]);continue;}
    }
    const m=Math.min(part.length-1,Math.max(2,Math.round(k*.9)));
    const t1=c1?norm(sub(part[m],a)):tan(i);
    const t2=c2?norm(sub(part[part.length-1-m],b)):mul(tan(j),-1);
    fit(part,t1,t2,tol,curves,0);
   }
   if(!curves.length)continue;
   anchors+=curves.length;if(ar>0)holes++;
   for(const v of p){x0=Math.min(x0,v[0]);y0=Math.min(y0,v[1]);x1=Math.max(x1,v[0]);y1=Math.max(y1,v[1]);}
   out.push(curves);
  }
  if(!out.length)return null;
  const f=v=>(Math.round(v[0]*100)/100)+' '+(Math.round(v[1]*100)/100);
  const d=out.map(l=>'M'+f(l[0][0])+l.map(c=>c.length===2?'L'+f(c[1]):'C'+f(c[1])+' '+f(c[2])+' '+f(c[3])).join('')+'Z').join('');
  return {d,bbox:[x0,y0,x1-x0,y1-y0],shapes:out.length-holes,holes,anchors,corners:cornerCount,
   nodes:out.flatMap(l=>l.map(c=>c[0]))};
 }
 return {analyze,trace};
})();
