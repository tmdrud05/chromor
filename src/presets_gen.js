/* ───────── 생성 프리셋 ─────────
 손으로 만든 프리셋을 부모로 삼아 팔레트·구조·질감을 바꿔 가며 후보를 만들고,
 실제로 렌더해서 걸러 낸 것(GEN_OK)만 쓴다. 후보 번호가 같으면 항상 같은 결과가 나온다. */
const GEN_CATS = ['All','Chrome','Black','Metal','Blue','Pastel','Liquid','Holographic','Glass','Retro','Neon','Texture','Emboss','Experimental','Custom'];
function rng32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function hslHex(h,s,l){h=((h%360)+360)%360;s=Math.max(0,Math.min(1,s));l=Math.max(0,Math.min(1,l));const f=n=>{const k=(n+h/30)%12,a=s*Math.min(l,1-l);return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return '#'+f(0)+f(8)+f(4);}
const HUE_NAMES=['Ruby','Scarlet','Copper','Gold','Citrine','Lime','Peridot','Fern','Emerald','Jade','Mint','Teal','Aqua','Cyan','Azure','Cobalt','Sapphire','Indigo','Violet','Amethyst','Orchid','Magenta','Fuchsia','Rose'];
const NEUTRAL_NAMES=['Silver','Steel','Platinum','Graphite','Pewter','Nickel','Zinc','Titanium'];
const FINISH={
 Chrome:['Mirror','Mercury','Polish','Gleam','Sterling','Quicksilver','Lustre','Specular','Ingot','Flash','Glaze'],
 Black:['Noir','Obsidian','Eclipse','Midnight','Void','Umbra','Onyx','Shade','Abyss','Dusk'],
 Metal:['Alloy','Foundry','Forged','Cast','Bullion','Ingot','Gilt','Plate','Leaf','Ore'],
 Blue:['Tide','Glacier','Arctic','Lagoon','Deep','Ion','Fjord','Current','Frost','Marine'],
 Pastel:['Cloud','Candy','Milk','Cotton','Dew','Petal','Mist','Silk','Sorbet','Bloom'],
 Liquid:['Melt','Pool','Flow','Slick','Ripple','Drift','Syrup','Swell','Lava','Wave'],
 Holographic:['Prism','Halo','Iris','Aurora','Spectrum','Foil','Shift','Opal','Sheen','Refract'],
 Glass:['Crystal','Gel','Lens','Ice','Jelly','Pane','Bubble','Quartz','Resin','Gem'],
 Retro:['Horizon','Sunset','Drive','Arcade','Airbrush','Dusk','Cruiser','Reel','Marquee','Boulevard'],
 Neon:['Glow','Pulse','Beam','Flare','Laser','Arc','Signal','Buzz','Spark','Voltage'],
 Texture:['Grain','Etched','Weave','Pitted','Worn','Rough','Machined','Cut','Scored','Stipple'],
 Emboss:['Plate','Stamp','Relief','Seal','Crest','Deboss','Medal','Tablet','Signet','Badge'],
 Experimental:['Glitch','Rift','Warp','Static','Mirage','Fracture','Nova','Paradox','Echo','Flux','Cipher','Vortex']
};
const TEX_WORDS=['','Hairline','Hammered','Sandblast','Ripple','Fluted','Facet','Circular','Cross-brush','Engine','Checker','Scratch','Damascus','Cast'];

/* 팔레트: [shadow, mid, high, A, B] + 색 이름 */
function genPalette(r,kind,hueFix){
 const h=hueFix??r()*360,h2=h+60+r()*180,roman=(x)=>x;
 let sh,mid,hi,A,B,tone;
 if(kind==='silver'){const t=hueFix??(r()<.5?210:r()*360),s=.04+r()*.18;sh=hslHex(t,s*1.5,.03+r()*.05);mid=hslHex(t,s,.38+r()*.16);hi=hslHex(t,s*.6,.95);A=hslHex(t+r()*40,.4,.75);B=hslHex(t+180,.3,.85);tone=-1;}
 else if(kind==='metal'){const t=[8,18,30,42,48,352,28][Math.floor(r()*7)]+r()*8-4;sh=hslHex(t,.5,.04+r()*.04);mid=hslHex(t,.45+r()*.25,.36+r()*.14);hi=hslHex(t+8,.7,.86+r()*.08);A=hslHex(t+10,.95,.58);B=hslHex(t+30,.8,.75);tone=t;}
 else if(kind==='jewel'){sh=hslHex(h,.7,.04+r()*.05);mid=hslHex(h,.65+r()*.3,.38+r()*.14);hi=hslHex(h+r()*30-15,.7,.9);A=hslHex(h2,.9,.6);B=hslHex(h+30,.85,.72);tone=h;}
 else if(kind==='holo'){const t=r()*360;sh=hslHex(t,.4,.04+r()*.05);mid=hslHex(t+r()*60,.2+r()*.2,.5+r()*.1);hi=hslHex(t,.3,.95);A=hslHex(h,.95,.6);B=hslHex(h2,.95,.6);tone=h;}
 else if(kind==='pastel'){sh=hslHex(h,.35,.2+r()*.1);mid=hslHex(h,.4+r()*.2,.66+r()*.1);hi=hslHex(h2,.7,.95);A=hslHex(h2,.8,.78);B=hslHex(h+40,.7,.82);tone=h;}
 else if(kind==='dark'){sh=hslHex(h,.3,.01+r()*.02);mid=hslHex(h,.25+r()*.25,.14+r()*.1);hi=hslHex(h+10,.55,.8+r()*.12);A=hslHex(h2,.9,.6);B=hslHex(h+20,.9,.7);tone=h;}
 else{sh=hslHex(h,.65,.03+r()*.05);mid=hslHex(h+r()*30,.55+r()*.35,.4+r()*.12);hi=hslHex(h2,.55,.92);A=hslHex(h2,.95,.6);B=hslHex(h+r()*60,.9,.68);tone=h;}
 let name;
 if(tone<0)name=NEUTRAL_NAMES[Math.floor(r()*NEUTRAL_NAMES.length)];
 else name=HUE_NAMES[Math.floor(((tone%360)+360)%360/15)%24];
 return {c:[sh,mid,hi,A,B],name,tone};
}

const clampv=x=>Math.max(0,Math.min(100,Math.round(x)));
const CAT_W=[['Chrome',11],['Black',8],['Metal',10],['Blue',9],['Pastel',7],['Liquid',9],['Holographic',12],['Glass',8],['Retro',7],['Neon',7],['Texture',8],['Emboss',8],['Experimental',6]];
function genOne(i){
 const r=rng32((i+1)*2654435761>>>0),R=(a,b)=>Math.round(a+r()*(b-a)),pick=a=>a[Math.floor(r()*a.length)],chance=p=>r()<p;
 /* 분류를 먼저 정하고, 그 분류에 맞게 부모·팔레트·값을 만든다 */
 let t=r()*CAT_W.reduce((a,b)=>a+b[1],0),cat='Chrome';for(const [c,w] of CAT_W){if(t<w){cat=c;break;}t-=w;}
 const emb=cat==='Emboss';
 const pool=GEN_PARENTS.filter(p=>!!p.v.embOn===emb);
 const par=pool[Math.floor(r()*pool.length)];
 const v={...par.v};
 if(!emb){Object.assign(v,{texType:0,tex2Type:0,glass:0,mapType:0,irid:0,edgeIrid:0,aberr:0,disp:Math.min(v.disp,12),glow:Math.min(v.glow,30)});}
 /* 팔레트 */
 const kinds={Chrome:['silver','silver','metal','pastel'],Black:['dark'],Metal:['metal'],Blue:['jewel','jewel','silver'],Pastel:['pastel'],
  Liquid:['silver','metal','jewel','holo','dark'],Holographic:['holo','holo','jewel','duo'],Glass:['jewel','pastel','silver','duo'],Retro:['jewel','duo','holo'],
  Neon:['jewel','dark','duo'],Texture:['silver','metal','jewel','dark'],Emboss:['silver','metal','jewel','pastel','silver','metal'],Experimental:['holo','duo','jewel','dark','metal']};
 const kind=pick(kinds[cat]);
 const pal=genPalette(r,kind,cat==='Blue'?R(195,250):null);
 Object.assign(v,cols(...pal.c));
 const j=(k,d)=>{v[k]=clampv((v[k]??DEF[k])+R(-d,d));};
 j('bevel',14);j('depth',8);j('soft',10);j('waveSize',10);j('contrast',6);j('detail',8);j('rim',14);j('spec',14);j('exposure',5);
 v.accent=clampv(par.v.accent+R(-20,25));
 if(!emb){
  if(chance(.3))v.profile=R(0,4);
  if(chance(.38))v.env=R(0,5);
  v.wave=clampv(v.wave+R(-12,12));
  if(chance(.25))v.rough=R(5,34);
  v.spark=chance(.5)?R(12,64):0;if(v.spark)v.sparkSize=R(30,60);
  v.grain=chance(.5)?R(0,30):v.grain;
  if(chance(.15))v.disp=R(10,45);
  const holo=()=>{v.irid=R(55,98);v.iridMode=R(0,1);v.iridFreq=R(30,72);v.iridShift=R(0,100);};
  const retro=()=>{v.mapType=R(1,2);v.mapAmt=R(80,100);v.mapScale=R(28,50);v.mapPos=R(38,60);v.mapFacet=R(0,30);v.mapStreak=R(10,45);v.mapInset=R(20,40);v.grain=R(14,45);};
  const tex=()=>{v.texType=R(1,13);v.texAmt=R(25,58);v.texScale=R(28,72);v.texAngle=R(0,100);};
  if(cat==='Chrome'){v.wave=Math.min(v.wave,32);if(chance(.2)){v.irid=R(15,35);v.iridMode=1;}}
  else if(cat==='Black'){v.contrast=R(60,76);v.rim=Math.max(v.rim,35);v.exposure=R(44,52);}
  else if(cat==='Metal'){v.contrast=R(54,70);if(chance(.3)){v.irid=R(15,32);v.iridMode=1;}}
  else if(cat==='Blue'){v.contrast=R(56,72);if(chance(.35)){v.glow=R(25,50);}}
  else if(cat==='Pastel'){v.contrast=R(38,54);v.exposure=R(50,58);v.glow=R(10,36);v.rough=Math.max(v.rough,R(10,40));}
  else if(cat==='Liquid'){v.profile=0;v.bevel=R(62,100);v.soft=R(30,56);v.wave=R(38,62);v.waveSize=R(42,78);v.env=pick([0,3,3,2]);}
  else if(cat==='Holographic'){holo();if(chance(.3)){v.mapType=3;v.mapAmt=R(70,100);v.mapScale=R(24,44);v.mapFacet=R(0,35);v.mapInset=R(22,40);}v.contrast=Math.min(v.contrast,62);}
  else if(cat==='Glass'){v.glass=R(32,78);v.bevel=R(52,92);v.rim=R(40,86);v.spec=R(40,80);if(chance(.5))holo();v.irid=Math.min(v.irid,80);}
  else if(cat==='Retro'){retro();v.profile=pick([0,2,2]);v.env=pick([0,1,1]);}
  else if(cat==='Neon'){v.glow=R(42,70);v.glowTint=R(40,95);v.rim=R(48,92);v.spec=R(40,76);v.exposure=R(44,50);if(chance(.3))holo();v.irid=Math.min(v.irid,70);}
  else if(cat==='Texture'){tex();if(chance(.18)){v.tex2Type=R(1,13);v.tex2Amt=R(15,40);v.tex2Scale=R(30,70);}}
  else if(cat==='Experimental'){
   const m=R(0,5);
   if(m===0){v.profile=pick([3,4]);v.env=5;v.contrast=R(54,70);}
   else if(m===1){v.disp=R(34,60);v.aberr=R(18,38);v.env=pick([0,2,3]);}
   else if(m===2){holo();v.glass=R(20,60);v.mapType=3;v.mapAmt=R(55,90);v.mapScale=R(20,40);}
   else if(m===3){v.wave=R(46,64);holo();v.disp=R(20,48);}
   else if(m===4){v.profile=pick([3,4,2]);v.irid=R(40,90);v.env=pick([1,2,5]);v.spark=R(40,80);v.sparkSize=R(40,70);}
   else {retro();holo();v.irid=Math.min(v.irid,70);v.mapType=3;}
  }
  v.contrast=Math.max(38,Math.min(78,v.contrast));
 }else{
  v.embPlate=R(0,3);v.embHeight=R(45,66);v.embSoft=R(28,66);v.embSwell=chance(.5)?R(0,30):R(40,75);v.embAmt=R(50,68);v.embLight=R(30,90);v.embShadow=R(20,45);v.embGloss=R(18,96);
  v.embDir=chance(.15)?1:0;
  if(chance(.3)){v.texType=R(1,13);v.texAmt=R(18,52);v.texScale=R(30,70);}
  if(chance(.3)){v.irid=R(50,90);v.iridMode=R(0,1);v.iridFreq=R(30,60);}
  const [sh,mid,hi]=pal.c;
  v.bgType=pick([1,2,2]);v.bg1=mixHex(hi,mid,.18+r()*.3);v.bg2=mixHex(mid,sh,.2+r()*.5);v.bgAngle=R(0,100);
 }
 v.edge=0;v.inline=0;
 if(!emb){v.bgType=DEF.bgType;v.bg1=DEF.bg1;v.bg2=DEF.bg2;v.bgAngle=DEF.bgAngle;}
 const finish=pick(FINISH[cat]),texW=v.texType>0&&cat==='Texture'?TEX_WORDS[v.texType]+' ':'';
 return {base:`${texW}${pal.name} ${finish}`,color:pal.name,cat,v};
}
const GEN_PARENTS=PRESETS.slice();
/* 이름 중복은 후보 번호 순서대로 II, III… 으로 구분 */
function genBuild(list){
 const seen=new Map(PRESETS.map(p=>[p.name,1])),out=[];
 for(const i of list){
  const g=genOne(i);if(typeof GEN_RENAME!=='undefined'&&GEN_RENAME[i])g.base=g.base.replace(g.color,GEN_RENAME[i]);const n=(seen.get(g.base)||0)+1;seen.set(g.base,n);
  out.push({name:n>1?`${g.base} ${['','','II','III','IV','V','VI','VII','VIII','IX','X'][n]||n}`:g.base,cat:g.cat,v:{...DEF,...g.v}});
 }
 return out;
}
