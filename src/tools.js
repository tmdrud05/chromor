/* ───────── Tools: 공유 · 일괄 변환 · 시트 · Motion ───────── */
const TL={sheetN:6,sheetSrc:0};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* ── Make a logo from text ── */
/* [family, label, weight] — Google fonts load from the stylesheet; uploaded fonts are added at runtime */
const FONTS=[['Archivo Black','Archivo',400],['Anton','Anton',400],['Unbounded','Unbounded',800],['Rubik Mono One','Rubik Mono',400],['Playfair Display','Playfair',900],['Syne','Syne',800],['Pacifico','Pacifico',400],['Black Han Sans','Black Han Sans',400],
 ['DM Serif Display','DM Serif',400],['Abril Fatface','Abril',400],['Cormorant Garamond','Cormorant',700],['Bebas Neue','Bebas',400],['Montserrat','Montserrat',800],['Alfa Slab One','Alfa Slab',400],['Righteous','Righteous',400],['Bungee','Bungee',400],['Dela Gothic One','Dela Gothic',400],['Dancing Script','Dancing',700],['Space Mono','Space Mono',700],['Noto Serif KR','Noto Serif KR',900],['Nanum Myeongjo','Nanum Myeongjo',800]];
let textState={text:'Chromor',font:0};
async function makeTextLogo(text,fi){
 text=text.replace(/\r/g,'').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,3).join('\n').slice(0,40);
 if(!text)return;
 const fam=FONTS[fi][0],stack=`"${fam}",system-ui,sans-serif`,size=360;
 try{await Promise.race([document.fonts.load(`${FONTS[fi][2]} ${size}px "${fam}"`,text),sleep(2500)]);}catch{}
 const lines=text.split('\n'),c=document.createElement('canvas'),x=c.getContext('2d');
 const wt=FONTS[fi][2],font=`${wt} ${size}px ${stack}`;x.font=font;
 const lh=size*1.12,pad=size*.18,w=Math.ceil(Math.max(...lines.map(l=>x.measureText(l).width))+pad*2),h=Math.ceil(lines.length*lh+pad*2);
 c.width=Math.min(w,6000);c.height=h;
 x.font=font;x.fillStyle='#000';x.textBaseline='middle';x.textAlign='center';
 lines.forEach((l,i)=>x.fillText(l,c.width/2,pad+lh*(i+.5)));
 const url=c.toDataURL('image/png');
 await loadSource('text-'+text.slice(0,12).replace(/\s+/g,'-').toLowerCase(),url,false,true);
 say('Text logo created. See the conversion in the Vector view.');
}
function openTextPop(anchor){
 const ta=el('textarea',{className:'txtin',rows:2,value:textState.text,placeholder:'Type your text (up to 3 lines)',maxLength:60});ta.setAttribute('aria-label','Logo text');
 const list=el('div',{className:'fontlist'});
 const paint=()=>[...list.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===textState.font));
 FONTS.forEach((f,i)=>{const b=el('button',{type:'button',textContent:f[1],title:f[0]});b.style.fontFamily=`"${f[0]}",system-ui,sans-serif`;
  b.style.fontWeight=f[2];b.onclick=()=>{textState.font=i;paint();};list.append(b);});
 paint();
 const fin=el('input',{type:'file',accept:'.ttf,.otf,.woff,.woff2,font/*',hidden:true});
 fin.onchange=async()=>{const file=fin.files[0];fin.value='';if(!file)return;
  try{const nm='Custom'+(FONTS.length+1),ff=new FontFace(nm,await file.arrayBuffer());await ff.load();document.fonts.add(ff);
   FONTS.push([nm,file.name.replace(/\.\w+$/,'').slice(0,18),400]);textState.font=FONTS.length-1;
   const i=FONTS.length-1,b=el('button',{type:'button',textContent:FONTS[i][1],title:file.name});b.style.fontFamily=`"${nm}",system-ui,sans-serif`;b.onclick=()=>{textState.font=i;paint();};list.append(b);paint();list.scrollTop=list.scrollHeight;}
  catch{say('Could not read that font file. Try a .ttf, .otf or .woff2 file.');}};
 const upl=el('button',{type:'button',className:'btn tbtn',textContent:'Add your own font',onclick:()=>fin.click()});
 const go=el('button',{type:'button',className:'btn tbtn',textContent:'Create logo',onclick:async()=>{textState.text=ta.value;closePop();await makeTextLogo(ta.value,textState.font);}});
 const box=el('div',{className:'textpop'},ta,list,upl,fin,go);
 openPop(anchor,box,'Make a logo from text');if(!matchMedia('(pointer:coarse)').matches)setTimeout(()=>ta.focus({preventScroll:true}),30);
}

/* ── Share code · 파일 ── */
const b64=s=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/'))));
const diffOf=v=>{const d={};for(const k in DEF)if(v[k]!==DEF[k])d[k]=v[k];return d;};
const shareCode=(name,v)=>'CS1.'+b64(JSON.stringify({n:name,v:diffOf(v)}));
function readCode(t){
 const old=/CHR1\.([A-Za-z0-9+\/=]+)/.exec(t||'');
 if(old){try{const o=JSON.parse(decodeURIComponent(escape(atob(old[1]))));return {name:String(o.c||'Shared').slice(0,24),v:clean(o.p||{})};}catch{throw new Error('code');}}
 const m=/CS1\.([\w-]+)/.exec(t||'');if(!m)throw new Error('code');
 let o;try{o=JSON.parse(unb64(m[1]));}catch{throw new Error('code');}
 return {name:String(o.n||'Shared').slice(0,24),v:clean(o.v)};
}
function addMine(name,v){
 let n=name,k=2;while(mine.some(m=>m.name===n)||PRESETS.some(p=>p.name===n))n=name+' '+k++;
 mine.push({name:n,cat:'Custom',v:clean(v)});const ok=store.set(mine);
 renderLibrary();pick(all().length-1);
 return ok;
}
async function copyText(t){
 try{await navigator.clipboard.writeText(t);return true;}catch{return false;}
}

/* ── ZIP (압축 없이 묶기) ── */
function makeZip(entries){
 const enc=new TextEncoder(),parts=[],cen=[];let off=0;
 const crc32=u=>{let c=0xffffffff;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;};
 for(const e of entries){
  const nm=enc.encode(e.name),crc=crc32(e.data),sz=e.data.length;
  const lh=new DataView(new ArrayBuffer(30));
  lh.setUint32(0,0x04034b50,true);lh.setUint16(4,20,true);lh.setUint16(6,0x0800,true);lh.setUint16(12,0x21,true);
  lh.setUint32(14,crc,true);lh.setUint32(18,sz,true);lh.setUint32(22,sz,true);lh.setUint16(26,nm.length,true);
  parts.push(lh.buffer,nm,e.data);
  const ch=new DataView(new ArrayBuffer(46));
  ch.setUint32(0,0x02014b50,true);ch.setUint16(4,20,true);ch.setUint16(6,20,true);ch.setUint16(8,0x0800,true);ch.setUint16(14,0x21,true);
  ch.setUint32(16,crc,true);ch.setUint32(20,sz,true);ch.setUint32(24,sz,true);ch.setUint16(28,nm.length,true);ch.setUint32(42,off,true);
  cen.push(ch.buffer,nm);off+=30+nm.length+sz;
 }
 const cs=cen.reduce((a,b)=>a+b.byteLength,0),end=new DataView(new ArrayBuffer(22));
 end.setUint32(0,0x06054b50,true);end.setUint16(8,entries.length,true);end.setUint16(10,entries.length,true);end.setUint32(12,cs,true);end.setUint32(16,off,true);
 return new Blob([...parts,...cen,end.buffer],{type:'application/zip'});
}

/* ── 일괄 변환 ── */
async function batchExport(fileList){
 if(!ready||busy)return;
 const files=[...fileList].filter(f=>/^image\//.test(f.type)||/\.(svg|png|jpe?g|webp)$/i.test(f.name));
 if(!files.length){say('Choose an SVG, PNG, JPG or WebP file.');return;}
 if(!window.CompressionStream){say('This browser does not support export.');return;}
 const saved={...P},prev={name:source.name,url:source.url,svg:source.isSvg};
 const res=exportRes,clear=exportClear&&!P.embOn;
 stop=false;busyShow('Preparing batch',0);for(const k in frames){frames[k].free();delete frames[k];}
 const entries=[],names=new Set(),failed=[];
 try{
  await sleep(60);
  for(let n=0;n<files.length;n++){
   if(stop)throw Object.assign(new Error('cancel'),{code:'cancel'});
   const f=files[n],isSvg=/svg/i.test(f.type)||/\.svg$/i.test(f.name),base=f.name.replace(/\.\w+$/,'');
   $('busyText').textContent=`${n+1}/${files.length} · ${f.name}`;$('bar').value=n/files.length;
   try{await loadSource(base,isSvg?sizedSvg(await f.text()):URL.createObjectURL(f),isSvg,true,true);}
   catch{failed.push(f.name);continue;}
   P={...saved,weight:baseWeight,outline:saved.outline};syncField();
   const blob=await renderPNG(clear?{...P,bgType:3}:P,res,0,(p)=>{$('bar').value=(n+p)/files.length;},()=>stop);
   let nm=base;for(let k=2;names.has(nm);k++)nm=base+'-'+k;names.add(nm);
   entries.push({name:`${nm}-chrome-${res}${clear?'-transparent':''}.png`,data:new Uint8Array(await blob.arrayBuffer())});
  }
  if(!entries.length)throw new Error('none');
  $('busyText').textContent='Zipping and saving';$('cancel').hidden=true;
  await saveFile('chrome-batch.zip',makeZip(entries));
  say(`Saved ${entries.length} logos to chrome-batch.zip`+(failed.length?` (${failed.length} could not be read)`:''));
 }catch(e){if(e.message==='none')say('None of the logos could be read.');else{if(!['declined','cancel'].includes(e.code))console.error(e);say(saveError(e));}}
 finally{
  try{await loadSource(prev.name,prev.url,prev.svg,true,true);}catch{}
  P=saved;syncField();busyHide();renderPanel();
 }
}

/* ── Contact sheet ── */
async function sheetExport(){
 if(!ready||busy)return;
 const n=TL.sheetN,L=all();
 let list;
 if(TL.sheetSrc===0){
  const pool=L.filter(p=>inCat(p));
  list=pool.length<=n?pool.slice():Array.from({length:n},(_,i)=>pool[Math.floor(i*pool.length/n)]);
 }else{
  const pool=L.filter(p=>p.cat!=='Custom').sort(()=>Math.random()-.5);list=pool.slice(0,n);
 }
 const cols=n<=4?2:n<=9?3:4,rows=Math.ceil(list.length/cols),cell=n<=6?1024:768,gap=36,cap=70;
 const W=cols*cell+(cols+1)*gap,H=rows*(cell+cap)+(rows+1)*gap;
 stop=false;busyShow('Preparing sheet',0);for(const k in frames){frames[k].free();delete frames[k];}
 let f=null;
 try{
  await sleep(60);
  const c2=document.createElement('canvas');c2.width=W;c2.height=H;const x=c2.getContext('2d');
  x.fillStyle='#0b0b0b';x.fillRect(0,0,W,H);
  f=frameSet(cell,2);
  for(let i=0;i<list.length;i++){
   if(stop)throw Object.assign(new Error('cancel'),{code:'cancel'});
   const p=list[i],v={...p.v};for(const k of LAYOUT)v[k]=P[k];
   $('busyText').textContent=`${i+1}/${list.length} · ${p.name}`;$('bar').value=i/list.length;
   render(v,f,main,0);
   const cx=gap+(i%cols)*(cell+gap),cy=gap+Math.floor(i/cols)*(cell+cap+gap);
   x.drawImage(canvas,cx,cy,cell,cell);
   x.fillStyle='#d8d8d8';x.font=`500 ${Math.round(cell/30)}px 'Space Grotesk',system-ui,sans-serif`;x.textBaseline='middle';
   x.fillText(p.name,cx+4,cy+cell+cap/2);
   await sleep(0);
  }
  $('busyText').textContent='Saving';$('cancel').hidden=true;
  const blob=await new Promise(r=>c2.toBlob(r,'image/png'));
  const name=`${source.name}-sheet-${list.length}.png`;
  await saveFile(name,blob);say(`${name} saved (${(blob.size/1048576).toFixed(1)}MB)`);
 }catch(e){if(!['declined','cancel'].includes(e.code))console.error(e);say(saveError(e));}
 finally{f&&f.free();busyHide();}
}

/* ── GIF ── */
function gifPalette(frames,px){
 const hist=new Uint32Array(32768);
 for(const d of frames)for(let i=0;i<d.length;i+=16)hist[(d[i]>>3)<<10|(d[i+1]>>3)<<5|d[i+2]>>3]++;
 let boxes=[{c:[...hist.keys()].filter(k=>hist[k])}];
 const ch=(k,a)=>a===0?(k>>10)<<3:a===1?((k>>5)&31)<<3:(k&31)<<3;
 while(boxes.length<256){
  let bi=-1,bs=0;
  boxes.forEach((b,i)=>{if(b.c.length>1&&b.c.length>bs){bs=b.c.length;bi=i;}});
  if(bi<0)break;
  const b=boxes[bi];let ax=0,best=-1;
  for(let a=0;a<3;a++){let lo=255,hi=0;for(const k of b.c){const v=ch(k,a);lo=Math.min(lo,v);hi=Math.max(hi,v);}if(hi-lo>best){best=hi-lo;ax=a;}}
  b.c.sort((p,q)=>ch(p,ax)-ch(q,ax));
  let tot=0;for(const k of b.c)tot+=hist[k];let acc=0,m=0;
  for(;m<b.c.length-1;m++){acc+=hist[b.c[m]];if(acc>=tot/2)break;}
  boxes.splice(bi,1,{c:b.c.slice(0,m+1)},{c:b.c.slice(m+1)});
 }
 const pal=new Uint8Array(768);
 boxes.forEach((b,i)=>{let r=0,g=0,bl=0,w=0;for(const k of b.c){const h=hist[k];r+=ch(k,0)*h;g+=ch(k,1)*h;bl+=ch(k,2)*h;w+=h;}
  w=w||1;pal[i*3]=Math.min(255,r/w+4);pal[i*3+1]=Math.min(255,g/w+4);pal[i*3+2]=Math.min(255,bl/w+4);});
 const lut=new Uint8Array(32768),np=boxes.length;
 for(let k=0;k<32768;k++){const r=ch(k,0)+4,g=ch(k,1)+4,b=ch(k,2)+4;let bd=1e9,bj=0;
  for(let j=0;j<np;j++){const d=(r-pal[j*3])**2+(g-pal[j*3+1])**2+(b-pal[j*3+2])**2;if(d<bd){bd=d;bj=j;}}lut[k]=bj;}
 return {pal,lut};
}
function lzw(idx,minCode){
 const clear=1<<minCode,eoi=clear+1,out=[];let size=minCode+1,next=eoi+1,cur=0,bits=0;const dict=new Map();
 const emit=c=>{cur|=c<<bits;bits+=size;while(bits>=8){out.push(cur&255);cur>>=8;bits-=8;}};
 emit(clear);let prefix=idx[0];
 for(let i=1;i<idx.length;i++){
  const k=idx[i],key=prefix<<8|k,hit=dict.get(key);
  if(hit!==undefined)prefix=hit;
  else{emit(prefix);
   if(next<4096){dict.set(key,next++);if(next>(1<<size)&&size<12)size++;}
   else{emit(clear);dict.clear();next=eoi+1;size=minCode+1;}
   prefix=k;}
 }
 emit(prefix);emit(eoi);if(bits>0)out.push(cur&255);
 return out;
}
function gifEncode(frames,w,h,fps){
 const {pal,lut}=gifPalette(frames),out=[],push=(...a)=>out.push(...a),u16=v=>[v&255,v>>8&255];
 push(...[..."GIF89a"].map(c=>c.charCodeAt(0)),...u16(w),...u16(h),0xf7,0,0);
 for(let i=0;i<768;i++)out.push(pal[i]);
 push(0x21,0xff,11,...[..."NETSCAPE2.0"].map(c=>c.charCodeAt(0)),3,1,0,0,0);
 const bay=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
 for(const d of frames){
  const idx=new Uint8Array(w*h);
  for(let y=0,o=0,p=0;y<h;y++)for(let x=0;x<w;x++,o++,p+=4){
   const t=(bay[(y&3)<<2|(x&3)]-7.5)*1.6;
   const r=Math.max(0,Math.min(255,d[p]+t)),g=Math.max(0,Math.min(255,d[p+1]+t)),b=Math.max(0,Math.min(255,d[p+2]+t));
   idx[o]=lut[(r>>3)<<10|(g>>3)<<5|b>>3];
  }
  push(0x21,0xf9,4,0,...u16(Math.round(100/fps)),0,0);
  push(0x2c,0,0,0,0,...u16(w),...u16(h),0,8);
  const data=lzw(idx,8);
  for(let i=0;i<data.length;i+=255){const n=Math.min(255,data.length-i);out.push(n);for(let j=0;j<n;j++)out.push(data[i+j]);}
  out.push(0);
 }
 out.push(0x3b);
 return new Blob([new Uint8Array(out)],{type:'image/gif'});
}

/* ── Motion 내보내기: 정확히 한 바퀴(루프)만 저장. 보고 있던 장면에서 시작 ── */
async function motionExport(){
 if(!ready||busy)return;
 const gif=exportFmt===2,big=exportRes>1024,res=gif?(big?720:480):(big?1080:720),fps=gif?15:30,secs=loopSec(),total=Math.max(8,Math.round(secs*fps));
 if(!P.mvFlow&&!P.mvLight&&!P.mvIrid&&!P.mvSpark){say('Nothing is set to move. Turn on at least one option under Motion in the Effects tab.');return;}
 if(!gif&&!(window.MediaRecorder&&HTMLCanvasElement.prototype.captureStream)){say('This browser cannot save video. Choose GIF instead.');return;}
 const wasPlaying=playing;setPlaying(false);
 stop=false;busyShow(gif?'Building GIF':'Recording video',0);for(const k in frames){frames[k].free();delete frames[k];}
 let f=null;const t0=Math.max(.002,time),th=i=>t0+i/total*6.2832;
 try{
  await sleep(60);
  f=frameSet(res,gif?1.5:2);
  const c2=document.createElement('canvas');c2.width=c2.height=res;const x=c2.getContext('2d',{willReadFrequently:gif});
  if(gif){
   const fr=[];
   for(let i=0;i<total;i++){
    if(stop)throw Object.assign(new Error('cancel'),{code:'cancel'});
    render(P,f,main,th(i));x.drawImage(canvas,0,0,res,res);fr.push(new Uint8ClampedArray(x.getImageData(0,0,res,res).data));
    $('bar').value=i/total*.8;await sleep(0);
   }
   $('busyText').textContent='Encoding GIF';$('cancel').hidden=true;await sleep(30);
   const blob=gifEncode(fr,res,res,fps),name=`${source.name}-loop.gif`;
   await saveFile(name,blob);say(`${name} saved · ${secs.toFixed(1)}s loop (${(blob.size/1048576).toFixed(1)}MB)`);
  }else{
   const mime=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
   const stream=c2.captureStream(0),track=stream.getVideoTracks()[0],chunks=[];
   const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:res>800?16e6:9e6});
   rec.ondataavailable=e=>e.data&&e.data.size&&chunks.push(e.data);
   const done=new Promise(r=>rec.onstop=r);rec.start();
   const start=performance.now();
   for(let i=0;i<total;i++){
    if(stop){rec.stop();throw Object.assign(new Error('cancel'),{code:'cancel'});}
    render(P,f,main,th(i));x.drawImage(canvas,0,0,res,res);track.requestFrame&&track.requestFrame();
    $('bar').value=i/total;
    const wait=start+(i+1)*1000/fps-performance.now();if(wait>0)await sleep(wait);else await sleep(0);
   }
   await sleep(120);rec.stop();await done;
   const ext=/mp4/.test(mime)?'mp4':'webm',blob=new Blob(chunks,{type:mime.split(';')[0]}),name=`${source.name}-loop.${ext}`;
   $('busyText').textContent='Saving';$('cancel').hidden=true;
   await saveFile(name,blob);say(`${name} saved · ${secs.toFixed(1)}s loop (${(blob.size/1048576).toFixed(1)}MB)`);
  }
 }catch(e){if(!['declined','cancel'].includes(e.code))console.error(e);say(saveError(e));}
 finally{f&&f.free();busyHide();if(wasPlaying)setPlaying(true);else invalidate();}
}

/* ── Save project · 열기 (Logo + 설정을 한 파일로) ── */
const toDataURL=b=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(b);});
async function projectSave(){
 if(!ready||busy)return;
 try{
  const blob=await (await fetch(source.url)).blob();
  const doc={app:'chromor',v:1,name:source.name,svg:!!source.isSvg,logo:await toDataURL(blob),p:diffOf(P),preset:all()[cur]?.name||''};
  await saveFile(source.name+'.chromor.json',new Blob([JSON.stringify(doc)],{type:'application/json'}));
  say('Project saved. Use Open project to load it again.');
 }catch(e){say(saveError(e));}
}
async function projectOpen(file){
 if(!ready||busy)return;
 try{
  const o=JSON.parse(await file.text());
  if(o.app!=='chromor'||typeof o.logo!=='string')throw new Error('bad');
  const url=o.svg?o.logo:o.logo;
  await loadSource(String(o.name||'project').slice(0,40),url,!!o.svg,true);
  P=clean(o.p);const i=all().findIndex(p=>p.name===o.preset);if(i>=0)cur=i;
  syncField();markPreset();renderPanel();invalidate();histReset();say('Project opened.');
 }catch{say('Could not read the project file.');}
}

/* ── Layer export: Transparency Logo · Mask · 법선Map · HeightMap ── */
function maskCanvas(S){
 const sc=logoScaleJS(P),K=Math.round(S*sc),t=document.createElement('canvas');t.width=t.height=K;
 drawLogo(t.getContext('2d'),0,0,K);
 const c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');
 x.translate(S*(.5+(P.posX/100-.5)*.7),S*(.5+(P.posY/100-.5)*.7));x.rotate((P.spin/100-.5)*6.2832);
 x.imageSmoothingQuality='high';x.drawImage(t,-K/2,-K/2,K,K);
 return c;
}
async function rgbaToPNG(S,getRow){           /* getRow(y)→ S×4 바이트 (위에서부터) */
 const w=pngWriter(S,S,false),band=new Uint8Array(S*64*4);
 for(let y=0;y<S;y+=64){
  const rows=Math.min(64,S-y);for(let r=0;r<rows;r++)band.set(getRow(y+r),r*S*4);
  await w.rows(band,rows);if(y%512===0)await sleep(0);
 }
 const b=await w.finish();return new Uint8Array(await b.arrayBuffer());
}
async function layersExport(){
 if(!ready||busy)return;
 const res=exportRes,S=Math.min(res,4096);
 stop=false;busyShow('Preparing layers',0);for(const k in frames){frames[k].free();delete frames[k];}
 const frees=[],entries=[],base=source.name;
 try{
  await sleep(60);
  /* 1) Transparent Logo (최종 모양 그대로) */
  const v=P.embOn?P:{...P,bgType:3};
  const logoBlob=await renderPNG(v,res,time,(p,t)=>{$('bar').value=p*.6;if(t)$('busyText').textContent='Logo '+t;},()=>stop);
  entries.push({name:`${base}-logo${P.embOn?'':'-transparent'}-${res}.png`,data:new Uint8Array(await logoBlob.arrayBuffer())});
  /* 2) Mask */
  $('busyText').textContent='Mask';$('bar').value=.65;await sleep(30);
  const mc=maskCanvas(S),md=mc.getContext('2d').getImageData(0,0,S,S).data,row=new Uint8Array(S*4);
  entries.push({name:`${base}-mask-${S}.png`,data:await rgbaToPNG(S,y=>{for(let x=0,o=y*S*4+3;x<S;x++,o+=4){const a=md[o];row[x*4]=row[x*4+1]=row[x*4+2]=a;row[x*4+3]=255;}return row;})});
  /* 3) 법선Map · HeightMap */
  $('busyText').textContent='Normal · height';$('bar').value=.8;await sleep(30);
  let shape=main;
  if(S>=2048&&gl.getParameter(gl.MAX_TEXTURE_SIZE)>=2048){
   const tex=texture(gl.NEAREST);uploadField(tex,computeField(FIELD*2).data,FIELD*2);shape=shapeSet(FIELD*2,tex);frees.push({free(){gl.deleteTexture(tex);}},shape);
  }
  buildShape(shape,P);
  /* Logo 안쪽 Height의 최댓값으로 0..1에 맞춘다 (작은 해상도로 먼저 재 본다) */
  let hmax=1e-5;
  {const pr=target(256,gl.RGBA16F,gl.LINEAR),pb=new Float32Array(256*256*4);frees.push(pr);
   pass('layer',pr,{uNrm:shape.n.tex,uHt:shape.h.tex},l=>{setParams(l,P);gl.uniform1i(l('uMode'),3);gl.uniform1f(l('uSize'),256);gl.uniform1f(l('uHmax'),1);gl.uniform1f(l('uRes'),256);gl.uniform3fv(l('uRect'),[0,0,1]);});
   gl.bindFramebuffer(gl.FRAMEBUFFER,pr.fb);gl.readPixels(0,0,256,256,gl.RGBA,gl.FLOAT,pb);
   for(let i=0;i<pb.length;i+=4)hmax=Math.max(hmax,pb[i]);}
  const out=target(S,gl.RGBA8,gl.LINEAR);frees.push(out);const buf=new Uint8Array(S*S*4);
  for(const [mode,nm] of [[1,'normal'],[2,'height']]){
   if(stop)throw Object.assign(new Error('cancel'),{code:'cancel'});
   pass('layer',out,{uNrm:shape.n.tex,uHt:shape.h.tex},l=>{setParams(l,P);gl.uniform1i(l('uMode'),mode);gl.uniform1f(l('uSize'),S);gl.uniform1f(l('uHmax'),hmax);gl.uniform1f(l('uRes'),S);gl.uniform3fv(l('uRect'),[0,0,1]);});
   gl.bindFramebuffer(gl.FRAMEBUFFER,out.fb);gl.readPixels(0,0,S,S,gl.RGBA,gl.UNSIGNED_BYTE,buf);
   entries.push({name:`${base}-${nm}-${S}.png`,data:await rgbaToPNG(S,y=>buf.subarray((S-1-y)*S*4,(S-y)*S*4))});
   $('bar').value=mode===1?.88:.96;
  }
  $('busyText').textContent='Zipping and saving';$('cancel').hidden=true;
  await saveFile(`${base}-layers.zip`,makeZip(entries));
  say('Saved 4 layers as a ZIP');
 }catch(e){if(!['declined','cancel'].includes(e.code))console.error(e);say(saveError(e));}
 finally{for(const f of frees)f.free();busyHide();}
}

/* ── Tools tab: grouped into Create · Save & share · Export ── */
function renderToolsPanel(box){
 const btn=(t,fn,cls='')=>el('button',{type:'button',className:'btn tbtn '+cls,textContent:t,onclick:fn});
 const note=t=>el('p',{className:'tnote',textContent:t});
 const field=(label,dd)=>el('div',{className:'field'},el('span',{className:'flab',textContent:label}),dd);
 const group=(title,sub)=>box.append(el('div',{className:'tgroup'},el('b',{textContent:title}),el('span',{textContent:sub})));
 const card=(title,desc,...kids)=>box.append(el('section',{className:'tcard'},el('h3',{textContent:title}),desc?note(desc):'',...kids));
 const two=(...k)=>el('div',{className:'two'},...k);

 group('Create','Start from text instead of a file');
 card('Text logo','Type a word and turn it into chrome type.',btn('Make a logo from text',e=>openTextPop(e.currentTarget)));

 group('Compare','Pin this look, then change settings to see before and after');
 card('Before / after','Pins a snapshot of the preview. Drag the divider to compare it with the live result.',two(btn(pinned()?'Pin again':'Pin this look',()=>{pinLook();renderPanel();}),pinned()?btn('Clear pin',()=>{clearPin();renderPanel();}):''));

 group('Save & share','Keep your work or send it to someone');
 const pf=el('input',{type:'file',accept:'.json,application/json',hidden:true});pf.onchange=()=>{pf.files[0]&&projectOpen(pf.files[0]);pf.value='';};
 card('Project','Logo and settings in one file, so you can pick up where you left off.',two(btn('Save project',projectSave),btn('Open project',()=>pf.click())),pf);

 const ta=el('textarea',{className:'code',rows:3,placeholder:'Paste a share code',spellcheck:false});
 ta.setAttribute('aria-label','Share code');
 card('Share code','Turn the current settings into a short code for another device or person.',ta,
  two(btn('Make share code',async()=>{const code=shareCode(all()[cur]?.name||'Shared',P);ta.value=code;ta.select();
     say(await copyText(code)?'Code copied':'Code created. Please copy it manually.');}),
   btn('Load from code',()=>{try{const r=readCode(ta.value);addMine(r.name,r.v);say(r.name+' loaded (see Custom presets)');}catch{say('That is not a valid share code.');}})));

 const file=el('input',{type:'file',accept:'.json,application/json',hidden:true});
 file.onchange=async()=>{
  try{const o=JSON.parse(await file.files[0].text());const arr=Array.isArray(o.presets)?o.presets:[];
   if(!arr.length)throw 0;arr.slice(0,40).forEach(p=>addMine(String(p.name||'Shared').slice(0,24),p.v));say(`Loaded ${Math.min(arr.length,40)} presets`);}
  catch{say('Could not read the presets file.');}
  file.value='';
 };
 card('Preset file','Back up your saved presets, or load someone else’s.',two(
   btn('Save my presets',async()=>{
     if(!mine.length){say('No saved presets yet. Press Save first.');return;}
     try{await saveFile('chrome-presets.json',new Blob([JSON.stringify({app:'chrome-studio',presets:mine.map(m=>({name:m.name,v:diffOf(m.v)}))})],{type:'application/json'}));say('Saved your presets to a file.');}
     catch(e){say(saveError(e));}}),
   btn('Load presets',()=>file.click())),file);

}
