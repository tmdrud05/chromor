/* ───────── Chrome 렌더 엔진 ───────── */
const FIELD = 1024, TEX = 2048, FIT = 0.72;

const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 O;
#define S(a,b,x) smoothstep(a,b,x)
float sat(float x){return clamp(x,0.,1.);}
`;

/* 1) 거리장·두께 → Height. 얇은 부분은 베벨 폭이 자동으로 줄어든다 */
const F_HEIGHT = HEAD + `
uniform sampler2D uSrc;uniform int uScale,u_profile,u_embOn,u_embDir;uniform float u_bevel,u_depth,u_embHeight,u_embSoft,u_embSwell;
void main(){
 vec3 f=texelFetch(uSrc,ivec2(gl_FragCoord.xy)*uScale,0).rgb;
 float d=f.r,g=f.g,R=max(f.b,.0012),w0=mix(.006,.13,pow(u_bevel,1.3)),z;
 float w=w0*R/pow(pow(w0,4.)+pow(R,4.),.25);
 float t=clamp(d/w,0.,1.);
 if(u_profile==0)      z=w*1.5*tanh(g/(w*1.5));
 else if(u_profile==1) z=w*sqrt(max(0.,t*(2.-t)));
 else if(u_profile==2) z=min(d,w*1.3)*.85;
 else if(u_profile==3) z=w*1.25*pow(t,1.9)+min(d,.004)*.6;
 else{
  float lw=w*.55,q=clamp(d/lw,0.,1.);
  float rimz=lw*.46*exp(-pow((d-lw*.55)/(lw*.42),2.))*S(0.,.45,q);
  z=rimz+w*.8*tanh(max(g-lw*.9,0.)/(w*1.2))*S(lw*.4,lw*2.,d);
 }
 z*=mix(.25,2.1,u_depth);
 if(u_embOn==1){
  /* 프레스: Logo Mask를 흐린 것이 곧 판의 Height → 깨짐·직선 연결 없이 매끈 */
  float m=S(-.0009,.0009,d),H=mix(.004,.03,u_embHeight)*(u_embDir==1?-1.:1.);
  O=vec4(m*H,m*H*u_embSwell*1.1,0,1);return;
 }
 if(d<0.) z=d*1.2;
 O=vec4(z,0,0,1);
}`;

/* 2) 부드럽게 (두께에 맞춰 반경이 변하는 분리형 가우시안) */
const F_BLUR = HEAD + `
uniform sampler2D uSrc,uField;uniform ivec2 uDir;uniform float uSigma,uMinSig,uSigma2;uniform int uScale,uEmb;
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(uSrc,0)-1;
 if(uEmb==1){
  int r=min(int(ceil(max(uSigma,uSigma2)*2.6)),175);vec2 s=vec2(0),n=vec2(0);
  for(int i=-r;i<=r;i++){float x=float(i*i);vec2 k=exp(-.5*x/vec2(uSigma*uSigma,uSigma2*uSigma2));
   s+=k*texelFetch(uSrc,clamp(p+uDir*i,ivec2(0),m),0).rg;n+=k;}
  O=vec4(s/n,0,1);return;
 }
 float R=texelFetch(uField,p*uScale,0).b*float(m.x+1);
 float sg=min(uSigma,max(uMinSig,R*.42));
 int r=int(ceil(sg*2.5));float s=0.,n=0.;
 for(int i=-r;i<=r;i++){float k=exp(-.5*float(i*i)/(sg*sg));
  s+=k*texelFetch(uSrc,clamp(p+uDir*i,ivec2(0),m),0).r;n+=k;}
 O=vec4(s/n,0,0,1);
}`;

/* 3) Height → 법선 xy, 두께, 거리 */
const F_NORMAL = HEAD + `
uniform sampler2D uSrc,uField;uniform int uScale;
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),m=textureSize(uSrc,0)-1;
 #define HT(q) dot(texelFetch(uSrc,q,0).rg,vec2(1))
 float l=HT(max(p-ivec2(1,0),ivec2(0))),r=HT(min(p+ivec2(1,0),m));
 float a=HT(max(p-ivec2(0,1),ivec2(0))),b=HT(min(p+ivec2(0,1),m));
 float k=float(textureSize(uSrc,0).x)*.5;
 vec3 n=normalize(vec3((l-r)*k,(a-b)*k,1.));
 vec3 f=texelFetch(uField,p*uScale,0).rgb;
 O=vec4(n.xy,f.b,f.r);
}`;

/* 공통: Logo 좌표 변환과 Background */
const F_COMMON = `
uniform float uRes,uTime;      /* uTime = 루프 Angle(라디안, 0이면 Pause) */
float mvf(int f){return float(f)*step(.001,uTime);}
uniform vec3 uRect;            /* 금속 레이어가 덮는 화면 영역 */
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float logoScale(){return mix(.45,1.35,u_size);}
float spinAngle(){return (u_spin-.5)*6.2832;}
vec2 offset(){return vec2(u_posX-.5,u_posY-.5)*.7;}
vec2 toLogo(vec2 u){return rot(-spinAngle())*(u-.5-offset())/logoScale()+.5;}
vec2 toScreen(vec2 p){return rot(spinAngle())*(p-.5)*logoScale()+.5+offset();}
vec3 bgColor(vec2 u){
 if(u_bgType==1){vec2 d=vec2(cos(u_bgAngle*6.2832),sin(u_bgAngle*6.2832));
  return mix(u_bg1,u_bg2,smoothstep(0.,1.,dot(u-.5,d)/(abs(d.x)+abs(d.y))+.5));}
 if(u_bgType==2)return mix(u_bg1,u_bg2,smoothstep(0.,.75,length(u-vec2(.5,.45))));
 return u_bg1;
}
`;

/* 3D·후Finish용 레이어: 법선Map(모드 1) · HeightMap(모드 2) */
const F_LAYER = `
uniform sampler2D uNrm,uHt;uniform int uMode;uniform float uSize,uHmax;
vec4 nrm(vec2 u){
 vec2 sz=vec2(textureSize(uNrm,0)),p=clamp(u,0.,1.)*sz-.5,i=floor(p),f=p-i,f2=f*f,f3=f2*f;
 vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
 vec2 g0=w0+w1,g1=w2+w3,h0=(i-.5+w1/g0)/sz,h1=(i+1.5+w3/g1)/sz;
 return g0.y*(g0.x*textureLod(uNrm,h0,0.)+g1.x*textureLod(uNrm,vec2(h1.x,h0.y),0.))
       +g1.y*(g0.x*textureLod(uNrm,vec2(h0.x,h1.y),0.)+g1.x*textureLod(uNrm,h1,0.));
}
float height(vec2 u){
 ivec2 m=textureSize(uHt,0);vec2 p=clamp(u,0.,1.)*vec2(m)-.5,f=fract(p);ivec2 i=ivec2(floor(p)),hi=m-1;
 #define H(o) dot(texelFetch(uHt,clamp(i+o,ivec2(0),hi),0).rg,vec2(1))
 return mix(mix(H(ivec2(0,0)),H(ivec2(1,0)),f.x),mix(H(ivec2(0,1)),H(ivec2(1,1)),f.x),f.y);
}
void main(){
 vec2 u=vec2(gl_FragCoord.x,uSize-gl_FragCoord.y)/uSize,p=toLogo(u);
 bool out_=p.x<0.||p.y<0.||p.x>1.||p.y>1.;
 float m=out_?0.:(u_embOn==1?1.:S(-.0009,.0009,nrm(p).a));      /* Logo 안쪽만 (Emboss은 판 All) */
 if(uMode==1){
  vec3 n=vec3(0,0,1);
  if(m>0.){vec4 t=nrm(p);n=normalize(vec3(t.xy,sqrt(max(.0016,1.-dot(t.xy,t.xy)))));n.xy=rot(spinAngle())*n.xy;n=normalize(mix(vec3(0,0,1),n,m));}
  O=vec4(n.x*.5+.5,.5-n.y*.5,n.z*.5+.5,1);          /* 초록 = 위쪽 (OpenGL 규약) */
 }else{
  float h=m>0.?height(p)*m/max(uHmax,1e-5):0.;
  O=vec4(vec3(uMode==3?h:clamp(h,0.,1.)),1);
 }
}`;

/* 4) 금속 Material → Logo 레이어 */
const F_METAL = `
uniform sampler2D uLogo,uHi,uNrm,uEnvTex;uniform int uHasEnv;
uniform vec4 uHiRect;          /* 고해상도 Mask가 덮는 Logo 영역 (내보내기) */
uniform float uSize;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
vec4 logo(vec2 p){
 if(uHiRect.z>0.){vec2 q=(p-uHiRect.xy)/uHiRect.zw;
  if(q.x>=0.&&q.y>=0.&&q.x<=1.&&q.y<=1.)return textureLod(uHi,q,0.);}
 if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return vec4(0);
 return textureLod(uLogo,p,max(0.,log2(${TEX}./(uRes*logoScale()))));
}
/* 바이큐빅: 8K로 키워도 Reflection에 격자 무늬가 생기지 않는다 */
vec4 nrm(vec2 u){
 vec2 sz=vec2(textureSize(uNrm,0)),p=clamp(u,0.,1.)*sz-.5,i=floor(p),f=p-i,f2=f*f,f3=f2*f;
 vec2 w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w2=(1.+3.*f+3.*f2-3.*f3)/6.,w3=f3/6.;
 vec2 g0=w0+w1,g1=w2+w3,h0=(i-.5+w1/g0)/sz,h1=(i+1.5+w3/g1)/sz;
 return g0.y*(g0.x*textureLod(uNrm,h0,0.)+g1.x*textureLod(uNrm,vec2(h1.x,h0.y),0.))
       +g1.y*(g0.x*textureLod(uNrm,vec2(h0.x,h1.y),0.)+g1.x*textureLod(uNrm,h1,0.));
}

/* Reflection되는 가상의 Studio: Exposure 0..1+ */
float gRough=0.,gStreak=0.;
float studio(vec3 r){
 float a=(u_rotate-.5)*6.2832+sin(uTime)*.35*mvf(u_mvLight);
 mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
 vec2 q=R*r.xy;
 float x=q.x, y=-q.y+(u_tilt-.5)*1.2, k=(u_rough*u_rough+gRough)*.45;
 float v;int E=(u_env==6&&uHasEnv==0)?0:u_env;
 if(E==0){
  v=mix(.10,.58,S(-1.-k,-.18+k,y));
  v=mix(v,.02,S(-.28-k,-.04+k,y));
  v=mix(v,.97,S(-.015-k,.05+k,y));
  v=mix(v,.30,S(.10-k,.55+k,y));
  v=mix(v,1.08,S(.60-k,.74+k,y));
  v+=.75*S(.14+k,0.,abs(x+.64))*S(-.6,.2,y);
  v+=.50*S(.07+k,0.,abs(x-.76));
  v-=.45*S(.16+k,0.,abs(x-.36))*S(.5+k,.3-k,y);
 }else if(E==1){
  v=y<0.?mix(.04,.82,S(0.,-.85-k,y)):mix(1.08,.14,S(.0,.75+k,y));
  v=mix(v,.03,S(.07+k,.0,abs(y+.03)));
  v+=.3*S(.2+k,0.,abs(x+.7));
 }else if(E==2){
  float s=sin((y+x*.4+.22*sin(x*3.1))*(4.+u_detail*9.));
  v=.5+.55*s;v=S(.5-.42-k,.5+.42+k,v);
  v=mix(v*.9,1.1,S(.16+k,0.,abs(x+.6)));
 }else if(E==3){
  v=.46+.40*sin(y*2.4+.6)+.18*sin(x*3.+y*1.3);
  v+=.35*pow(sat(dot(r,normalize(vec3(-.5,-.7,.5)))),3.);
 }else if(E==4){                     /* Darkroom: 검은 공간의 긴 조명 */
  v=.03+.10*S(.1,-1.,y);
  v+=1.15*S(.13+k,.02,abs(y-.52+x*.08));
  v+=.85*S(.055+k,.008,abs(y+.30-x*.35))*S(1.,.2,abs(x));
  v+=.9*S(.12+k,.02,abs(x+.74))*S(-.5,.2,y);
  v+=.55*S(.04+k,.006,abs(x-.80));
 }else if(E==6){                          /* My photo: Exposure만 가져와 Material 색으로 칠한다 */
  vec2 uv=vec2(.5+.5*x,.5-.5*y);
  v=dot(textureLod(uEnvTex,uv,k*9.).rgb,vec3(.3,.59,.11))*1.1;
 }else{                                   /* Contour: 겹겹의 가는 띠 */
  float s=length(vec2(x*.9,y-.15))*(3.+u_detail*7.)+x*.6;
  v=.5+.5*cos(s*3.14159);v=S(.12-k,.88+k,v);
  v=mix(v,1.1,S(.2+k,0.,abs(y-.62)));
 }
 float f=3.+u_detail*14.;
 v+=u_detail*.30*sin(y*f+sin(x*f*.55)*1.8)*S(1.,.3,u_rough);
 float c=mix(.35,2.1,u_contrast);
 return (v-.5)*c+.5;
}
vec3 ramp(float v){
 vec3 c=v<.5?mix(u_cShadow,u_cMid,sat(v*2.)):mix(u_cMid,u_cHigh,sat(v*2.-1.));
 return c+max(v-1.,0.)*.7;
}
vec3 cycle(float t){
 t=fract(t)*4.;float f=S(0.,1.,fract(t));
 if(t<1.)return mix(u_cA,u_cHigh,f);
 if(t<2.)return mix(u_cHigh,u_cB,f);
 if(t<3.)return mix(u_cB,u_cShadow,f);
 return mix(u_cShadow,u_cA,f);
}
vec3 spectrum(float t){return .5+.5*cos(6.2832*(t+vec3(0.,.33,.67)));}
vec3 grade(vec3 c,vec2 u){
 c=clamp(c,0.,1.)*exp2((u_exposure-.5)*2.4);
 c=(c-.5)*exp2((u_gContrast-.5)*1.8)+.5;
 float t=(u_temp-.5)*2.;c*=vec3(1.+t*.28,1.+t*.03,1.-t*.28);
 float a=(u_hue-.5)*6.2832;vec3 k=vec3(.57735);
 c=c*cos(a)+cross(k,c)*sin(a)+k*dot(k,c)*(1.-cos(a));
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=clamp(mix(vec3(l),c,u_sat*2.),0.,1.);
 l=dot(c,vec3(.2126,.7152,.0722));
 vec3 tn=l<.5?u_cTint*l*2.:mix(u_cTint,vec3(1),l*2.-1.);
 c=mix(c,tn,u_tint);
 if(u_gradAmt>0.){
  vec2 d=vec2(cos(u_gradAngle*6.2832),sin(u_gradAngle*6.2832));
  vec3 g=mix(u_cG1,u_cG2,S(.18,.82,dot(u-.5,d)+.5)),b;
  if(u_gradMode==0)b=c*g;
  else if(u_gradMode==1)b=1.-(1.-c)*(1.-g);
  else if(u_gradMode==2)b=mix(2.*c*g,1.-2.*(1.-c)*(1.-g),step(.5,c));
  else{b=g+(dot(c,vec3(.2126,.7152,.0722))-dot(g,vec3(.2126,.7152,.0722)));}
  c=mix(c,clamp(b,0.,1.),u_gradAmt);
 }
 return clamp(c,0.,1.);
}
vec3 metal(vec3 n,vec2 p,vec2 u,float flow){
 vec3 V=normalize(vec3((.5-u)*.55,1.));
 vec3 r=2.*dot(n,V)*n-V;
 r.xy+=(p-.5)*vec2(1.,1.3)*u_flatGrad*1.6*S(.55,1.,n.z);
 float v=studio(r);
 vec3 col=ramp(v)*(1.+gStreak);
 if(u_disp>0.){                       /* 색 분산: 채널마다 살짝 다른 Reflection */
  vec2 o=(n.xy+vec2(.25,-.15))*u_disp*.22;
  col.r=ramp(studio(vec3(r.xy+o,r.z))).r;
  col.b=ramp(studio(vec3(r.xy-o,r.z))).b;
 }
 /* 색 조명 두 개 */
 float aa=u_angleA*6.2832,ab=u_angleB*6.2832,pw=mix(9.,1.2,u_spread);
 float la=pow(sat(dot(r,normalize(vec3(cos(aa)*.96,sin(aa)*.96,.3)))),pw);
 float lb=pow(sat(dot(r,normalize(vec3(cos(ab)*.93,sin(ab)*.93,.38)))),pw);
 col=mix(col,u_cA*(.55+.65*sat(v)),sat(la*u_accent*1.7));
 col=mix(col,u_cB*(.55+.65*sat(v)),sat(lb*u_accent*1.7));
 /* 무지개 */
 if(u_irid>0.){
  float ph=((1.-n.z)*1.25+r.x*.36+r.y*.50+flow*.35)*mix(.35,2.6,u_iridFreq)+u_iridShift-.5+uTime*.15915*mvf(u_mvIrid);
  vec3 ir=u_iridMode==0?spectrum(ph):cycle(ph);
  float lum=u_iridMode==0?.10+.95*S(-.05,.75,v):.62+.48*S(-.05,.75,v);
  vec3 tinted=ir*lum+pow(sat((v-.85)*2.2),2.)*.22;
  col=mix(col,tinted,u_irid);
 }
 return col;
}
/* 서피스 Map: Position를 따라 칠해지는 Reflection 밴드 */
vec3 surfaceMap(vec3 c,vec3 n,vec2 p,float d,float R){
 float a=u_mapAngle*6.2832;vec2 dir=vec2(cos(a),sin(a)),q=p-.5;
 float t=dot(q,dir)*mix(.6,4.,u_mapScale)+.5-(u_mapPos-.5)*1.4;
 t+=(n.x*.55+n.y*.85)*u_mapFacet*.9;
 if(u_mapStreak>0.){
  vec2 s=vec2(dot(q,vec2(dir.y,-dir.x)),dot(q,dir));
  t+=((noise(vec2(s.x*5.,s.y*110.))-.5)*.16+(noise(vec2(s.x*3.+7.,s.y*26.))-.5)*.22)*u_mapStreak;
 }
 vec3 m;
 if(u_mapType==1){
  t=fract(t);
  m=mix(u_cHigh,u_cB,S(.28,.49,t));m=mix(m,u_cShadow,S(.52,.56,t));
  m=mix(m,u_cA,S(.565,.62,t));m=mix(m,u_cHigh,S(.66,.90,t));
 }else if(u_mapType==2){
  m=mix(u_cShadow,u_cMid,S(.95,.0,t)*.75);
  float band=S(.27,.50,t)*S(.76,.61,t);
  m=mix(m,mix(u_cB,u_cA,S(.40,.57,t)),band);
  m=mix(m,u_cHigh,pow(sat(1.-abs(t-.585)*8.),2.)*.45);
 }else{
  float ph=t*.85+uTime*.15915*mvf(u_mvIrid);
  m=u_iridMode==0?.52+.48*cos(6.2832*(ph+vec3(0.,.33,.67))):cycle(ph);
 }
 float w=min(u_mapInset*.045,R*.5);
 float face=u_mapInset>0.?S(w,w+.0035,d):1.;
 float v=studio(2.*n.z*n-vec3(0,0,1));
 float shade=mix(1.,.72+.45*sat(v),1.-n.z*n.z);
 return mix(c,m*shade,u_mapAmt*face);
}
/* Surface finish: 법선에 미세한 요철을 더한다 */

#define AA(freq) S(1.2,.35,px*(freq))
float hair(vec2 q,float f,float px){
 float a=(noise(vec2(q.x*14.*f,q.y*3000.*f))-.5)*AA(3000.*f),b=(noise(vec2(q.x*6.*f+5.,q.y*900.*f))-.5)*AA(900.*f),c=(noise(vec2(q.x*2.2*f+9.,q.y*240.*f))-.5);
 return a*.5+b*.5+c*.22;
}
float fine(vec2 q,float fq,float px){return (noise(q*fq)-.5)*AA(fq);}
/* 한 층의 금속 Finish: xy=법선 기울기(고주파만 · 큰 Waves 없이), z=Exposure 결.
   해상도에 못 미치는 미세한 결은 사라지는 대신 거칠기로 바뀐다 */
vec3 texLayer(int ty,vec2 p,float scl,float ang,float amt){
 float f=mix(2.2,.45,scl),px=1./(uRes*logoScale());
 mat2 T=rot(ang*6.2832);vec2 q=rot(-ang*6.2832)*(p-.5),g=vec2(0);float st=0.,lost=0.;
 if(ty==1){float v=hair(q,f,px);st=v*.5;g.y=v*.13;lost=1.-AA(3000.*f);gRough+=.05*amt;}   /* Hairline */
 else if(ty==2){                                                              /* Hammered: 부드럽게 겹친 오목 자국 (경계가 갈라지지 않는다) */
  float sc=24.*f;vec2 s=q*sc,i=floor(s);
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 c=i+vec2(x,y),o=c+.5+.45*(vec2(hash(c),hash(c+19.7))*2.-1.),d=s-o;
   float k=6.+6.*hash(c+4.),A=.45+.8*hash(c+3.1);g-=d*2.*k*A*exp(-k*dot(d,d));}
  g*=.042*AA(sc*2.);
  g+=vec2(fine(q,900.*f,px),fine(q+9.,900.*f,px))*.04;st=(noise(q*sc*.5+3.)-.5)*.08;
 }else if(ty==3){float fq=700.*f;g=vec2(fine(q,fq,px),fine(q+31.,fq,px))*.11;st=fine(q+7.,fq*.5,px)*.2;lost=1.-AA(fq);gRough+=.5*amt;}  /* Sandblast */
 else if(ty==4){                                                              /* Ripple: 잔잔한 물결 */
  vec2 w=q+(vec2(noise(q*2.*f),noise(q*2.*f+4.))-.5)*.25;
  vec2 c=w-vec2(-1.1,-1.3);float l=length(c);vec2 c2=w-vec2(1.3,-.5);float l2=length(c2);
  g=(c/l*sin(l*46.*f)*.2/(1.+l*.4)+c2/l2*sin(l2*38.*f+1.3)*.12/(1.+l2*.4))*AA(46.*f/6.28);st=sin(l*46.*f)*.05;}
 else if(ty==5){float ph=q.x*24.*f*6.2832;g.x=sin(ph)*.32*AA(24.*f*3.);st=cos(ph)*.06;}   /* Fluted */
 else if(ty==6){vec2 s=q*34.*f;vec2 u=vec2(s.x-s.y*.57735,s.y*1.1547);vec2 i=floor(u),fr=fract(u);float up=step(1.,fr.x+fr.y);  /* Facet */
  vec2 c=i+up*.5;float a=hash(c)*6.2832;g=vec2(cos(a),sin(a))*(.07+.1*hash(c+7.3))*AA(34.*f*2.);st=(hash(c+2.)-.5)*.1;}
 else if(ty==7){                                                              /* Circular brush: 판을 돌려 깎은 동심원 결 */
  vec2 c=p-.5;float r=length(c)+1e-4,an=atan(c.y,c.x);
  float v=(noise(vec2(r*2000.*f,an*2.))-.5)*AA(2000.*f)*.55+(noise(vec2(r*520.*f+3.,an*1.3))-.5)*.4;
  st=v*.5+.1*cos(2.*an-1.2);g=c/r*v*.12;gRough+=.05*amt;
 }else if(ty==8){                                                             /* Cross brush */
  vec2 a1=rot(.785)*q,a2=rot(-.785)*q;float v1=hair(a1,f,px),v2=hair(a2,f,px);
  st=(v1+v2)*.32;g=rot(-.785)*vec2(0,v1*.1)+rot(.785)*vec2(0,v2*.1);gRough+=.07*amt;
 }else if(ty==9){                                                             /* Engine turn: 육각 배열로 겹친 Radial 결 */
  float sc=13.*f;vec2 s=q*sc,i=floor(s);vec2 best=vec2(9);float bd=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y)+vec2(.5*mod(i.y+float(y),2.),.5),d=s-c;float l=dot(d,d);if(l<bd){bd=l;best=d;}}
  float r=length(best)+1e-4,an=atan(best.y,best.x),ring=r*95.;
  float fade=S(.75,.5,r);
  st=(.55*cos(2.*an+.6)+.25*cos(4.*an))*.32*fade*AA(sc*6.)+(noise(vec2(ring,an*2.))-.5)*.1;
  g=best/r*cos(ring)*.045*fade*AA(sc*20.);
 }else if(ty==10){                                                            /* Checker plate: 줄무늬 돌기 */
  float sc=17.*f;vec2 s=q*sc,i=floor(s),l=fract(s)-.5;float par=mod(i.x+i.y,2.)*2.-1.;
  mat2 Rq=rot(.785*par);vec2 a=Rq*l;vec2 cp=vec2(clamp(a.x,-.2,.2),0.),dd=a-cp;float dist=length(dd);
  float slope=S(.17,.11,dist)*S(.03,.1,dist)*.8;g=-(transpose(Rq)*(dd/max(dist,1e-4)))*slope*AA(sc*4.);
 }else if(ty==11){                                                            /* Scratch: 가늘고 드문 긁힘 */
  for(int k=0;k<5;k++){float a=float(k)*1.37+.3;vec2 qq=rot(a)*q+float(k)*3.7;
   float line=pow(noise(vec2(qq.x*3.2*f,qq.y*900.*f)),16.)*S(.5,.78,noise(qq*vec2(2.4,7.)*f+float(k)))*AA(900.*f*.3);
   st+=line*.4;g+=rot(-a)*vec2(0,line*.2);}
 }else if(ty==12){                                                            /* Damascus: 접어 두드린 강철의 층 무늬 */
  vec2 w=q+(vec2(noise(q*2.4*f),noise(q*2.4*f+8.))-.5)*.4;
  float wv=w.y*30.*f+(noise(w*6.*f)-.5)*3.;
  st=sin(wv*6.2832)*.17*AA(34.*f*2.)+(noise(w*60.*f)-.5)*.1;gRough+=.05*amt;
 }else if(ty==13){                                                            /* Cast: 곱게 패인 표면 */
  float pit=pow(noise(q*210.*f),14.)*AA(210.*f);
  g=(vec2(noise(q*170.*f),noise(q*170.*f+7.))-.5)*.14*AA(170.*f)+(vec2(noise(q*520.*f),noise(q*520.*f+3.))-.5)*.07*AA(520.*f);
  st=(noise(q*12.*f+2.)-.5)*.08-pit*.2;gRough+=.25*amt;
 }
 gRough+=lost*.06*amt;
 return vec3(T*g,st)*amt*1.5;
}
vec3 applyTex(vec3 n,vec2 p){
 vec3 t=vec3(0);
 if(u_texType>0&&u_texAmt>0.)t+=texLayer(u_texType,p,u_texScale,u_texAngle,u_texAmt);
 if(u_tex2Type>0&&u_tex2Amt>0.)t+=texLayer(u_tex2Type,p,u_tex2Scale,u_tex2Angle,u_tex2Amt);
 gStreak+=t.z;
 return normalize(n+vec3(t.xy,0.));
}
vec3 shadeLogo(vec2 p,vec2 u,vec4 t,vec4 lg,mat2 M);
void main(){
 vec2 u=uRect.xy+vec2(gl_FragCoord.x,uSize-gl_FragCoord.y)/uSize*uRect.z;
 vec2 p=toLogo(u);
 mat2 M=rot(spinAngle());
 vec4 col=vec4(0);
 vec4 lg=logo(p);float m=lg.a;
 if(u_embOn==1){
  /* 판과 Logo는 한 장의 금속: 색은 Material(Color 탭)에서, Exposure는 Plate light + 굴곡 */
  vec4 t=nrm(p);float d=t.a;
  vec3 n=normalize(vec3(t.xy,sqrt(max(.0016,1.-dot(t.xy,t.xy)))));
  n=applyTex(n,p);
  n.xy=M*n.xy;
  float la=u_embLight*6.2832;vec2 L2=vec2(cos(la),sin(la));
  vec3 L=normalize(vec3(L2,mix(2.2,.7,u_embAmt)));
  vec2 q=u-.5;float pv;
  if(u_embPlate==0)pv=mix(.28,.8,S(1.3,0.,length(q-L2*.65)));                                   /* Corner light */
  else if(u_embPlate==1){float b=dot(q,vec2(-L2.y,L2.x));
   pv=.32+.12*dot(q,L2)+.4*exp(-b*b/.02)+.14*exp(-pow(b-.24,2.)/.004)+.1*exp(-pow(b+.3,2.)/.003);} /* Diagonal beam */
  else if(u_embPlate==2)pv=.52+.45*dot(q,L2);                                                    /* 부드러운 Gradient */
  else{gRough+=.35;vec3 V=normalize(vec3(-q*.55,1.));pv=studio(2.*V.z*vec3(0,0,1)-V)*.75+.1;}   /* Studio Reflection */
  pv=(pv-.5)*mix(.5,1.5,u_contrast)+.5;
  float x=(dot(n,L)-L.z)*mix(1.4,3.,u_embAmt);
  float rel=x>0.?x*.5:x*.7/(1.+abs(x)*.5);
  float slope=S(0.,.2,1.-n.z),gl=u_embGloss;
  vec3 V=normalize(vec3(-q*.55,1.)),r=2.*dot(n,V)*n-V;
  gRough+=.15;float ev=(studio(r)-studio(2.*V.z*vec3(0,0,1)-V))*.45*gl*slope;
  vec2 ld=rot(-spinAngle())*L2;
  float off=mix(.003,.02,u_embHeight),sf=mix(.003,.02,u_embSoft);
  float sd=nrm(p+ld*off).a,shd=u_embDir==0?S(-sf,sf*.5,sd)*S(.002,-.004,d):S(sf,-sf*.5,sd)*S(-.002,.004,d);
  float v=pv+rel*.55+ev-shd*u_embShadow*.3;
  vec3 c=ramp(v)*(1.+gStreak);
  vec3 Hh=normalize(L+vec3(0,0,1));float nh=sat(dot(n,Hh)),fh=Hh.z,ex=mix(30.,150.,gl);
  float sp=max(0.,pow(nh,ex)-pow(fh,ex))*1.3+max(0.,pow(nh,8.)-pow(fh,8.))*.3;
  c+=sp*gl*mix(u_cHigh,vec3(1),.4)*(.5+u_spec);
  if(u_irid>0.){float ph=((1.-n.z)*1.6+r.x*.4+r.y*.5)*mix(.35,2.6,u_iridFreq)+u_iridShift+uTime*.15915*mvf(u_mvIrid);
   vec3 ir=u_iridMode==0?spectrum(ph):cycle(ph);c=mix(c,ir*(.3+.9*sat(v)),slope*u_irid*.9);}
  c+=u_rim*pow(1.-sat(n.z),2.)*u_cRim*.3*gl;
  c=grade(c,u);
  O=vec4(c,sat(slope*gl));return;
 }
 if(m>0.){
  vec4 t=nrm(p);
  vec3 c=shadeLogo(p,u,t,lg,M);
  float a=m;
  if(u_bgType==3) a*=1.-u_glass*.45*(1.-sat(max(c.r,max(c.g,c.b))));
  col=vec4(c*a,a);
 }
 O=col;
}
vec3 shadeLogo(vec2 p,vec2 u,vec4 t,vec4 lg,mat2 M){
  float m=lg.a;
  vec3 n=vec3(t.xy,sqrt(max(.0016,1.-dot(t.xy,t.xy))));n=normalize(n);
  float R=max(t.b,.0012),d=t.a;
  /* Waves: 얇은 부분은 약하게 */
  float fq=mix(2.5,13.,1.-u_waveSize);
  vec2 q=p*fq+vec2(noise(p*fq*.6+3.),noise(p*fq*.6+9.))*1.4;
  q+=vec2(sin(uTime),cos(uTime)-1.)*.8*mvf(u_mvFlow);
  float e=.08,h0=noise(q);
  vec2 g=vec2(noise(q+vec2(e,0))-h0,noise(q+vec2(0,e))-h0)/e;
  n=normalize(n+vec3(-g*u_wave*.62*mix(.35,1.,S(.004,.03,R)),0.));
  n=applyTex(n,p);
  n.xy=M*n.xy;
  vec3 c=metal(n,p,u,h0-.5);
  if(u_mapType>0)c=surfaceMap(c,n,p,d,R);
  if(u_edgeIrid>0.){                  /* 가장자리를 따라 흐르는 홀로 라인 */
   float wd=min(mix(.004,.05,u_edgeWidth),R*.8+.0008),band=S(wd,wd*.4,d);
   float ph=d/wd*.55+dot(p-.5,vec2(.9,1.5))+(n.x-n.y)*.4+uTime*.15915*mvf(u_mvIrid);
   vec3 ec=u_iridMode==0?spectrum(ph):cycle(ph);
   float line=.55+.65*pow(.5+.5*cos(d/wd*13.),2.);
   c=mix(c,c*u_cMid*.9+u_cShadow*.5,u_edgeCore*(1.-band));
   c=mix(c,ec*line,band*u_edgeIrid);
  }
  float fres=pow(1.-sat(n.z),2.2);
  c+=u_rim*fres*u_cRim*.95;
  float se=exp2(mix(8.,3.,u_specSize));
  float sp=pow(sat(dot(n,normalize(vec3(-.45,-.65,.62)))),se)+.6*pow(sat(dot(n,normalize(vec3(.7,.25,.55)))),se*1.3);
  c+=sp*u_spec*1.3*u_cSpec;
  if(u_glass>0.){                     /* Glass: 굴절된 Background, 두께만큼 물드는 색, 가장자리 Reflection */
   float ed=pow(1.-sat(n.z),1.4),F=.05+.95*pow(1.-sat(n.z),3.);
   vec3 base=u_bgType==3?vec3(0):bgColor(u+n.xy*.1);
   float th=S(0.,.05,d);
   vec3 tint=mix(vec3(1),u_cMid*1.9,.6);
   vec3 body=base*tint*mix(1.,.7,th)+u_cMid*(.04+.5*ed)+u_cHigh*.05*th;
   vec3 Lc=normalize(vec3(.3,.5,.8));float caus=pow(sat(dot(normalize(vec3(-n.xy*1.6,1.)),Lc)),24.)*th;
   float back=exp(-pow((d-min(.014,R*.55))/(min(.007,R*.3)+.0005),2.));      /* 안쪽 면에 비친 두 번째 테두리 */
   float glowIn=(.06+.22*S(.0,.08,d))*(1.-th*.4);                              /* 몸체를 지나는 Light */
   vec3 see=body+c*F*1.15+caus*u_cHigh*.55+back*mix(u_cHigh,u_cMid,.4)*.35+tint*glowIn*.25
     +u_rim*fres*.8*u_cRim+sp*u_spec*1.2*u_cSpec;
   c=mix(c,see,u_glass);
  }
  if(u_logoColor>0.&&m>0.) c=mix(c,c*(lg.rgb/m)*1.7,u_logoColor);
  c=grade(c,u);
  float lw=min(.0056,R*.38);
  c=mix(c,u_cEdge,sat(u_edge*1.25*S(lw,lw*.2,d)*(u_edge>.6?1.:.5+.5*sat(.5-(n.x+n.y)))));
  if(u_inline>0.){float at=min(mix(.006,.065,u_inlinePos),R*.62),iw=min(.0022,R*.18);
   c=mix(c,u_cEdge,u_inline*S(iw,iw*.25,abs(d-at)));}
  return c;
}`;

/* 5) 번짐용 밝은 부분 추출 + Blur */
const F_BRIGHT = HEAD + `
uniform sampler2D uSrc;uniform vec2 uRes2;uniform int uEmb;
void main(){
 vec2 u=gl_FragCoord.xy/uRes2;vec3 s=vec3(0);
 for(int i=0;i<16;i++){vec2 o=(vec2(i%4,i/4)-1.5)*.25/uRes2;vec4 c=texture(uSrc,u+o);
  float l=max(c.r,max(c.g,c.b));s+=c.rgb*S(.55,1.,l)*(uEmb==1?c.a:1.);}
 O=vec4(s/16.,1);
}`;
const F_GAUSS = HEAD + `
uniform sampler2D uSrc;uniform vec2 uStep,uRes2;
void main(){
 vec2 u=gl_FragCoord.xy/uRes2;vec3 s=vec3(0);float n=0.;
 for(int i=-8;i<=8;i++){float k=exp(-float(i*i)/28.);s+=texture(uSrc,u+uStep*float(i)).rgb*k;n+=k;}
 O=vec4(s/n,1);
}`;

/* 6) 합성: Background·그림자·번짐·Twinkle·입자 */
const F_COMP = `
uniform sampler2D uFg,uB1,uB2,uNrm;
uniform vec3 uOut;uniform float uOutSize,uFull;
uniform vec4 uSpark[16];uniform int uSparkN;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float star(vec2 d,float s){
 float r=length(d)/s;
 float rays=exp(-abs(d.y)/(s*.018))*exp(-abs(d.x)/(s*.32))+exp(-abs(d.x)/(s*.018))*exp(-abs(d.y)/(s*.32));
 vec2 e=vec2(d.x+d.y,d.x-d.y)*.7071;
 rays+=.35*(exp(-abs(e.y)/(s*.012))*exp(-abs(e.x)/(s*.13))+exp(-abs(e.x)/(s*.012))*exp(-abs(e.y)/(s*.13)));
 return (rays+exp(-r*r*70.)*1.2+exp(-r*5.)*.18)*S(1.15,.5,r);
}
vec4 fgAt(vec2 u){vec2 q=(u-uRect.xy)/uRect.z;return texture(uFg,vec2(q.x,1.-q.y));}
void main(){
 vec2 u=uOut.xy+vec2(gl_FragCoord.x,uOutSize-gl_FragCoord.y)/uOutSize*uOut.z;
 vec2 st=vec2(u.x,1.-u.y);
 vec4 f=fgAt(u);
 if(u_aberr>0.){
  vec2 o=((u-.5)*.022+vec2(.0035,0.))*u_aberr;
  vec4 a=fgAt(u+o),b=fgAt(u-o);
  f=vec4(a.r,f.g,b.b,max(f.a,max(a.a,b.a)));
 }
 if(u_embOn==1)f.a=1.;
 vec3 bloom=(texture(uB1,st).rgb*.9+texture(uB2,st).rgb*1.3)*u_glow*1.35;
 if(u_streak>0.){
  vec3 s=vec3(0);
  for(int i=-24;i<=24;i++){float x=float(i);s+=texture(uB2,st+vec2(x*.012,0.)).rgb*exp(-abs(x)/8.);}
  bloom+=s*u_streak*.17;
 }
 bloom=mix(bloom,dot(bloom,vec3(.33))*u_cGlow*1.7,u_glowTint);
 vec2 p=toLogo(u);
 float soft=mix(.004,.09,u_shadowSoft);
 vec2 sp=p-rot(-spinAngle())*vec2(.012,.012+soft*.6);
 float sh=smoothstep(-soft,soft*.45,texture(uNrm,clamp(sp,0.,1.)).a)*u_shadow*.8;
 vec3 add=bloom;
 for(int i=0;i<16;i++){if(i>=uSparkN)break;
  vec4 s=uSpark[i];vec2 c=toScreen(s.xy);
  float tw=mix(1.,.55+.45*sin(uTime*2.+s.w*40.),mvf(u_mvSpark));
  float size=s.z*mix(.03,.24,u_sparkSize)*(.7+.3*tw);
  add+=vec3(star(u-c,size))*tw*u_cSpark;
 }
 /* 입자 Size는 해상도와 무관하게 일정 */
 float gn=min(uFull,1800.);
 vec2 cell=u*gn,ci=floor(cell),cf=smoothstep(.25,.75,fract(cell-.5));ci=floor(cell-.5);
 float gr=(mix(mix(hash(ci),hash(ci+vec2(1,0)),cf.x),mix(hash(ci+vec2(0,1)),hash(ci+1.),cf.x),cf.y)-.5)*u_grain*.38;
 float dither=(hash(u*uFull+.37)+hash(u*uFull+7.13)-1.)/255.;
 if(u_bgType==3&&u_embOn==0){
  vec3 rgb=f.rgb+add;
  float a=f.a+sh*(1.-f.a);
  a=clamp(max(a,max(rgb.r,max(rgb.g,rgb.b))),0.,1.);
  rgb=clamp(rgb+gr*f.a,0.,a);
  O=vec4(rgb,a);return;
 }
 vec3 b=bgColor(u);
 vec3 c=f.rgb+b*(1.-sh)*(1.-f.a);
 c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(add,0.,1.));
 c+=gr+dither;
 O=vec4(c,1);
}`;
