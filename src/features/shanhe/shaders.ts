// 三支笔：地（绢面与水）、江河（流水）、山（公告板）。颜色全部在 sRGB 里直接调和，和画画一样。
const COMMON = /* glsl */`
precision highp float;
uniform float uTime; uniform vec4 uNight; uniform vec3 uFocus; uniform sampler2D uNoise; uniform float uDist; uniform vec3 uCam;
const vec3 SILK=vec3(.847,.769,.604), SILK_LT=vec3(.918,.875,.765), SILK_DK=vec3(.722,.624,.424), INK=vec3(.129,.114,.090), INK2=vec3(.310,.275,.212);
const vec3 AZ=vec3(.118,.306,.549), MA=vec3(.184,.498,.400), OC=vec3(.604,.329,.149), GOLD=vec3(.753,.573,.184), GOLD_LT=vec3(.910,.784,.455), NIGHT=vec3(.078,.137,.247), NIGHT2=vec3(.114,.192,.341);
// 夜色从被点的那座山向四周洇开；uNight = 中心 x、z、半径、边缘亮度
float nightAt(vec3 p){ vec2 d=(p.xz-uNight.xy)*vec2(1.,1.15); float n=texture2D(uNoise,p.xz*.017).r; return smoothstep(0.,9.,uNight.z-length(d)-p.y*.6-n*22.); }
float nightRim(float n){ return n*(1.-n)*4.*uNight.w; }
`
export const groundVert = /* glsl */`
${COMMON}
varying vec3 vP; varying vec2 vS; varying float vD;
void main(){ vP=position; vS=uv; vec4 mv=viewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`
export const groundFrag = /* glsl */`
${COMMON}
uniform sampler2D uSilk, uWater, uLand; uniform vec4 uLandBox; uniform float uUnroll, uSilkAmt; uniform vec2 uSpan;
varying vec3 vP; varying vec2 vS; varying float vD;
void main(){
  if(vP.x>uUnroll) discard;
  vec2 w=vS;                                    // x、沿绢面展开的长度
  vec3 weave=texture2D(uSilk,w/22.).rgb, avg=texture2D(uSilk,w/22.,16.).rgb;
  vec3 fine=texture2D(uSilk,w/6.3).rgb;
  vec3 k=mix(vec3(1.),(weave/max(avg,vec3(.05)))*mix(vec3(1.),fine/max(avg,vec3(.05)),.55),uSilkAmt);
  vec4 n1=texture2D(uNoise,w*.0135), n2=texture2D(uNoise,w*.061+.3);
  float stain=(n1.r-.5)*.9+(n1.a-.5)*.7;
  vec3 col=mix(SILK,SILK_LT,.36+stain*.75)*k;
  float back=smoothstep(-15.,-34.,vP.z);         // 绢面在远处向上卷起，成为天
  col=mix(col,mix(SILK_LT,SILK,.30+stain*.35)*mix(vec3(1.),k,.8),back);
  // 山脚的坡岸与水
  vec2 lu=(vP.xz-uLandBox.xy)/uLandBox.zw; vec2 wob=(n2.rg-.5)*.9/uLandBox.zw*2.2;
  vec4 L=texture2D(uLand,lu+wob); float in01=step(0.,lu.y)*step(lu.y,1.)*(1.-back);
  float land=(L.r+(n2.g-.5)*.10+(texture2D(uNoise,w*.19).g-.5)*.05)*in01, shore=smoothstep(.30,.36,land), px=fwidth(land)+.004;
  float line=(1.-smoothstep(px*.35,px*1.7,abs(land-.33)))*(.45+.75*n1.g);
  float rip=0.; for(int i=0;i<4;i++){ float lv=.265-float(i)*.058+sin(uTime*.35+float(i)*1.3)*.006; rip+=(1.-smoothstep(px*.5,px*1.9,abs(land-lv)))*(1.-float(i)*.23); }
  float open=smoothstep(.30,.0,land)*in01*smoothstep(17.,12.,abs(vP.z-.5));
  float patch_=smoothstep(.46,.66,texture2D(uNoise,w*.011+vec2(.3,.7)).r+n2.r*.12);
  float net=texture2D(uWater,vec2(w.x,w.y)/vec2(10.,8.)+vec2(uTime*.0035,(n2.r-.5)*.05)).r*open*patch_;
  float lod=smoothstep(105.,40.,vD);
  vec3 dayC=col;
  dayC=mix(dayC,dayC*mix(vec3(.90,.87,.80),vec3(1.),shore),open*.35);
  float wash=shore*smoothstep(.33,.9,land+n2.r*.2);
  dayC=mix(dayC,mix(dayC,INK2,.42),wash*(1.-L.g)*.55);
  float up=smoothstep(.36,.92,land+(n2.r-.5)*.42), dots=smoothstep(.60,.80,texture2D(uNoise,w*vec2(.30,.42)).b*.55+n2.g*.5);
  vec3 bank=mix(mix(OC*1.25,SILK,.42),mix(MA*1.15,SILK,.30),up); bank=mix(bank,MA*.62,dots*up*.38);
  dayC=mix(dayC,bank*k,shore*L.g*(.40+.28*up));
  dayC=mix(dayC,INK2,dots*wash*(1.-L.g)*.16);
  dayC=mix(dayC,mix(INK2,OC*.75,L.g),line*.40*lod);
  dayC=mix(dayC,INK2,rip*.14*lod*(1.-n1.b*.3));
  dayC=mix(dayC,INK2,net*.24*lod);
  // 磁青纸，洒金
  vec2 fg=w*1.7+n2.ga*2., fc=floor(fg); vec3 fr=fract(sin(vec3(dot(fc,vec2(127.1,311.7)),dot(fc,vec2(269.5,183.3)),dot(fc,vec2(419.2,371.9))))*43758.545);   // 洒金：疏密不匀的细金片
  vec2 fo=fract(fg)-.5-(fr.xy-.5)*.86; float fleck=(1.-smoothstep(.02,.03+.085*fr.x*fr.y,length(fo*vec2(1.,.6+fr.x))))*step(.55+.4*smoothstep(.62,.38,n1.a),fr.z);
  vec3 nk=mix(vec3(1.),k,.65);
  vec3 nightC=mix(NIGHT*.80,NIGHT2,.20+stain*.75)*nk;
  float pool=exp(-dot((vP.xz-uFocus.xy)*vec2(1.,1.5)/15.,(vP.xz-uFocus.xy)*vec2(1.,1.5)/15.))*uFocus.z; nightC=mix(nightC,mix(AZ,NIGHT2,.35)*nk,pool*.62)+GOLD*exp(-dot((vP.xz-uFocus.xy)*vec2(1.,2.2)/5.,(vP.xz-uFocus.xy)*vec2(1.,2.2)/5.))*uFocus.z*.20;
  nightC+=GOLD_LT*fleck*(.50+.40*sin(uTime*.9+fr.x*40.))*smoothstep(120.,45.,vD);
  nightC=mix(nightC,GOLD,(line*.30+rip*.06)*lod+net*.10*lod);
  float n=nightAt(vP); vec3 c=mix(dayC,nightC,n); c+=GOLD_LT*nightRim(n)*.55;
  // 近处边缘压暗一点，像卷子自己的重量
  float ex=(1.-smoothstep(uSpan.x,uSpan.x+7.,vP.x))+smoothstep(uSpan.y-7.,uSpan.y,vP.x);
  // 装裱：绢画下缘一道泥金细线、一条绫边，入夜才转磁青
  float m=smoothstep(20.9,21.,vP.z); float dam=texture2D(uWater,w/vec2(5.,4.)).r; vec3 mount=mix(mix(SILK_DK,INK2,.30)*(1.+.13*dam),NIGHT*(.92+.16*dam),n)*mix(vec3(1.),k,.7);
  c=mix(c,mount,m); c=mix(c,mix(GOLD,GOLD_LT,.35),smoothstep(20.72,20.78,vP.z)*(1.-smoothstep(20.95,21.01,vP.z)));
  c*=1.-.10*clamp(ex,0.,1.);
  c*=1.-.55*smoothstep(uUnroll-5.,uUnroll,vP.x);
  gl_FragColor=vec4(c,1.);
}`

export const riverVert = /* glsl */`
${COMMON}
attribute vec3 aC; attribute vec4 aN; attribute float aEdge;   // 中心 x、z、累计长；法线 xz、左右、总长
uniform sampler2D uEdge; uniform float uPx, uPass;
varying vec4 vE; varying float vU, vV, vLen, vN, vD, vW, vC;
void main(){ vC=1./(1.+.62*max(0.,position.x-1.));
  vE=texture2D(uEdge,vec2((aEdge+.5)/512.,.5));
  vU=aC.z; vV=aN.z; vLen=aN.w; vec3 p=vec3(aC.x,.02,aC.y); vN=nightAt(p);
  float taper=mix(smoothstep(0.,1.4,min(vU,vLen-vU))*.75+.25,1.,vN*.7);
  float w=mix(mix(.17,.30,vE.w),.66,max(vN*step(.001,vE.x),0.))*taper;
  float d=distance(uCam,p); w=max(w,uPx*d*(vE.x*vN>.01?4.2:1.35)); vW=w;
  float wave=vN*vE.x; p.y+=wave*(.10+.05*sin(vU*.8-uTime*2.));
  p.xz+=aN.xy*aN.z*w; vec4 mv=viewMatrix*vec4(p,1.); vD=-mv.z; gl_Position=projectionMatrix*mv;
}`
export const riverFrag = /* glsl */`
${COMMON}
uniform float uPass, uRiver;
varying vec4 vE; varying float vU, vV, vLen, vN, vD, vW, vC;
void main(){
  // vE: x 点亮程度（带方向的进度）、y 方向(1 逆推 0 顺推)、z 亮度、w 悬停强调
  float s=vU/vLen, a=abs(vV);
  float n1=texture2D(uNoise,vec2(vU*.07-uTime*.085,vV*.10+vLen)).g, n2=texture2D(uNoise,vec2(vU*.024-uTime*.05,vV*.05+vLen*.37)).r;
  // 白天：墨线双勾，中间几丝流纹
  float bank=smoothstep(.30,.62,a)*(1.-smoothstep(.72,1.,a)), silkL=smoothstep(.53,.68,n1)*(1.-a);
  float far=smoothstep(135.,35.,vD), ends=smoothstep(0.,.9,min(vU,vLen-vU));
  float dayA=min(.5,(bank*.20+silkL*.26)*far*ends*uRiver*vC);
  float emph=vE.w; vec3 dayCol=mix(INK2,mix(AZ,vec3(.16,.42,.56),smoothstep(.3,.7,n1)),emph);
  float run=smoothstep(0.,.10,emph*1.15-s), body=(1.-smoothstep(.35,1.,a))*(.40+.55*smoothstep(.28,.70,n2)), edgeP=smoothstep(.45,.8,a)*(1.-smoothstep(.85,1.,a))*.35;
  dayA=mix(dayA,clamp(body+edgeP+silkL*.25,0.,.92)*ends*(.35+.65*smoothstep(0.,3.,min(vU,vLen-vU))),run*step(.01,emph));
  // 夜里：金水
  float prog=vE.x, head=mix(prog*1.12,1.-prog*1.12,vE.y), dirS=mix(head-s,s-head,vE.y);
  float lit=smoothstep(0.,.05,dirS)*step(.001,prog); float front=exp(-pow(dirS*vLen*.55,2.))*step(.001,prog)*(1.-smoothstep(.93,1.,prog));
  float core=exp(-a*a*26.), glow=exp(-a*a*4.2)*(1.-smoothstep(.8,1.,a));
  float flow=.42+.95*smoothstep(.36,.74,n2)+.7*smoothstep(.60,.78,n1);
  float pulse=pow(.5+.5*sin((vU*.42-uTime*1.9)+vLen),18.)*1.1;
  vec3 gold=GOLD*glow*.34*flow+GOLD_LT*core*(.62*flow+pulse)+vec3(1.,.95,.78)*core*pulse*.45;
  float ends2=smoothstep(0.,.28,min(vU,vLen-vU)); vec3 nc=(gold*lit*vE.z+vec3(1.,.93,.70)*front*(core*1.6+glow*.7))*ends2;
  float na=clamp((core*.8+glow*.34)*lit*vE.z+front*glow,0.,1.)*ends2;
  float idle=(bank*.05)*far*ends*uRiver;
  if(uPass>.5){ gl_FragColor=vec4(nc*.42,na*.10)*vN; return; }
  vec4 day=vec4(dayCol*dayA,dayA), night=vec4(nc,na*.75)+vec4(GOLD*idle,idle)*(1.-lit);
  gl_FragColor=mix(day,night,vN);
}`

export const peakVert = /* glsl */`
${COMMON}
attribute vec4 aPos, aDim, aUv, aState, aMisc;  // xyz宽 | 高 层 类 翻转 | uv框 | 设色 立起 显隐 强调 | 种子 淡出 代亮度 染色中
uniform vec2 uRight; uniform float uTilt;
varying vec2 vUv, vQ; varying vec3 vWorld; varying vec4 vState, vMisc; varying float vLayer, vKind, vD, vAsp;
void main(){
  vec2 q=position.xy; float g=aState.y;
  float th=(1.-g)*1.5708+uTilt; vec3 fwd=vec3(uRight.y,0.,-uRight.x);
  vec3 up=fwd*sin(th)+vec3(0.,cos(th),0.);
  vec3 p=aPos.xyz+vec3(uRight.x,0.,uRight.y)*q.x*aPos.w+up*q.y*aDim.x;
  if(aDim.z>3.5&&aDim.z<5.5){ p.y+=sin(uTime*2.2+aMisc.x*9.+q.x*5.)*.10*abs(q.x)*step(4.5,aDim.z); }
  vWorld=p; vQ=vec2(q.x+.5,q.y); vUv=vec2(mix(aUv.x,aUv.z,mix(vQ.x,1.-vQ.x,aDim.w)),mix(aUv.y,aUv.w,q.y));
  vState=aState; vMisc=aMisc; vLayer=aDim.y; vKind=aDim.z; vAsp=aPos.w/aDim.x;
  vec4 mv=viewMatrix*vec4(p,1.); vD=-mv.z; gl_Position=projectionMatrix*mv;
}`
export const peakFrag = /* glsl */`
${COMMON}
uniform sampler2DArray uPeaks, uDeco; uniform sampler2D uText; uniform float uHaze;
varying vec2 vUv, vQ; varying vec3 vWorld; varying vec4 vState, vMisc; varying float vLayer, vKind, vD, vAsp; float vN;
vec4 tap(vec2 uv,float b){ return vKind<1.5?texture(uPeaks,vec3(uv,vLayer),b):texture(uDeco,vec3(uv,vLayer),b); }
void main(){
  vN=nightAt(vec3(vWorld.x,vWorld.y*.5,vWorld.z));
  if(vKind>6.5){ vec2 q=vQ*vec2(vAsp,1.); float n=texture2D(uNoise,q*vec2(.11,.19)+vec2(vMisc.x*7.-uTime*.004,vMisc.x)).r; // 薄雾，留白用
    float e=smoothstep(0.,.32,vQ.x)*smoothstep(1.,.68,vQ.x)*smoothstep(0.,.35,vQ.y)*smoothstep(1.,.45,vQ.y); float t=e*smoothstep(.30,.72,n+.12)*vMisc.z; if(t<.004) discard;
    vec3 mc=mix(mix(SILK_LT,SILK,.22),NIGHT2*.92,vN); t*=mix(1.,.55,vN); gl_FragColor=vec4(mc*t,t); return; }
  if(vKind>5.5){ float t=texture2D(uText,vUv).a; if(t<.01) discard; vec4 k=texture2D(uNoise,vUv*3.);   // 题字
    float hz=smoothstep(uDist*1.6,uDist*3.2+30.,vD); t*=(.66+.34*smoothstep(.22,.55,k.g))*mix(.80,.34,vN)*(1.-hz*.6)*vState.z; vec3 tc=mix(INK,GOLD,vN); gl_FragColor=vec4(tc*t,t); return; }
  vec4 c=tap(vUv,-.35); if(c.a<.012) discard;
  float a=c.a, h=vQ.y, m=vState.x, seed=vMisc.x;
  vec3 rgb=c.rgb/max(a,.001);
  vec4 s1=texture2D(uNoise,vec2(vQ.x*vAsp,vQ.y)*.55+seed*3.1), s2=texture2D(uNoise,vec2(vQ.x*vAsp,vQ.y)*2.1+seed);
  float haze=smoothstep(uDist*1.02,uDist*2.0+18.,vD)*uHaze;
  vec3 air=mix(SILK_LT,SILK,.34);

  if(vKind>.5&&vKind<1.5){                      // 远山：只有一层淡墨或淡青，越往下越化进绢里
    vec3 r2=tap(vUv,2.6).rgb/max(a,.2); float L=dot(r2,vec3(.3,.5,.2));
    float t=smoothstep(.02,.95,h+(s1.r-.5)*.35)*(.55+.75*(1.-L));
    vec3 ink=mix(vec3(.45,.42,.35),INK2,.25), pig=mix(vec3(.33,.50,.60),vec3(.38,.58,.52),s1.a);
    vec3 dayC=mix(ink,pig,clamp(m*1.6,0.,1.)); float al=a*t*vMisc.z;
    vec4 day=vec4(dayC,1.)*al, night=vec4(NIGHT2*1.15+GOLD*.12*smoothstep(.75,1.,h),1.)*al*.55;
    vec4 o=mix(day,night,vN)*vState.z; gl_FragColor=o; return; }
  if(vKind>2.5&&vKind<3.5){                     // 云
    float al=a*vMisc.z*vState.z; vec3 dc=mix(SILK_LT*1.05,rgb,.38); 
    vec4 day=vec4(dc,1.)*al, night=vec4(mix(NIGHT2*1.25,GOLD_LT,.16*smoothstep(.6,.9,dot(rgb,vec3(.33)))),1.)*al*.34;
    gl_FragColor=mix(day,night,vN); return; }

  vec4 b3=tap(vUv,3.2); vec3 rb=b3.rgb/max(b3.a,.05);
  vec4 b1=tap(vUv,1.5); vec3 r1=b1.rgb/max(b1.a,.05); float g1=r1.r*.62+r1.g*.38-r1.b*.82, L1=dot(r1,vec3(.30,.52,.18));
  float gd=rgb.r*.62+rgb.g*.38-rgb.b*.82, gb=rb.r*.62+rb.g*.38-rb.b*.82;
  float L=dot(rgb,vec3(.30,.52,.18)), Lb=dot(rb,vec3(.30,.52,.18));
  float isPeak=step(vKind,.5);
  float line=max(smoothstep(.05,.24,gd-gb)*smoothstep(-.02,.10,L-Lb*.92),smoothstep(.028,.12,g1-gb)*smoothstep(-.03,.06,L1-Lb*.94)*.9)*isPeak;
  float dark=smoothstep(.02,.20,Lb-L);           // 皴笔
  float rim=smoothstep(.10,.42,1.-b3.a)*isPeak;

  // —— 水墨稿：蓝处为重墨，绿处为淡墨，山脚留白，金线改作墨线
  float body=clamp((.84-L)*1.20,0.,1.), cool=clamp((rgb.b-rgb.r)*1.35,0.,1.);
  float nearK=1.-smoothstep(uDist*.80,uDist*1.25,vD); float tone=(body*.56+cool*.44)*(.86+.34*nearK); tone*=mix(.14,1.,smoothstep(.04,.66,h+(s1.r-.5)*.30));
  tone+=dark*.20*(.35+.65*h); tone=mix(tone,tone*(.68+.64*s2.g),.62);
  vec3 paper=mix(air,SILK_LT,.45);
  vec3 ink=mix(paper,mix(INK2,INK,.35),clamp(tone,0.,.90));
  ink=mix(ink,INK*.8,clamp(line*(.34+.50*h)*(.50+.7*s2.r)*(.8+.35*nearK),0.,.95));
  ink=mix(ink,INK,rim*.42*smoothstep(.05,.4,h)*(.4+.9*s1.g));
  if(isPeak<.5) ink=mix(paper,INK,clamp((.86-L)*1.15,0.,.86));

  // —— 设色：石青石绿罩染，脊线勾金
  vec3 pig=mix(vec3(L),rgb,1.14); pig*=.97+.10*s2.g;
  float glint=.55+.45*sin(vWorld.x*1.7+vWorld.y*2.3+uCam.x*.55+uTime*.35);
  pig=mix(pig,mix(GOLD,GOLD_LT,.55+.45*glint)*(1.02+.22*glint),line*.72*smoothstep(.75,1.,m));
  pig=mix(pig,GOLD_LT*(.86+.2*glint),rim*.5*smoothstep(.8,1.,m)*smoothstep(.02,.2,h));
  float y=1.-h, f=m*1.42, e=y+(s1.r-.5)*.42+(s2.r-.5)*.08;
  float cov=smoothstep(f,f-.26,e)*smoothstep(0.,.10,m);
  float wet=vMisc.w*exp(-pow((e-f+.10)/.055,2.))*step(.02,m);
  vec3 day=mix(ink,pig,cov); day=mix(day,mix(AZ,MA,s1.g)*.62,wet*.62);
  float foot=smoothstep(-.02,mix(.30,.21,cov*isPeak),h+(s1.a-.5)*.13);
  if(isPeak<.5) foot=1.;
  day=mix(day,air,clamp(haze*(.80-.22*cov),0.,.88));
  day=mix(day,mix(SILK_LT,GOLD_LT,.5),rim*vState.w*.75);  day=mix(day,day*1.10+.03,vState.w*.6);
  float dayA=a*foot;

  // —— 泥金：磁青底上只剩金线；相关的山亮起，无关的沉下去
  float rel=vState.z, lum=vMisc.z, foc=step(.985,lum)*isPeak;
  vec3 nb=mix(NIGHT*.86,NIGHT2*1.28,clamp(tone*1.0+.12*h,0.,1.));
  vec3 lit=mix(nb,mix(nb,pig,.62),cov*.8);
  float gl=clamp(line*1.05+rim*.85+dark*.10,0.,1.);
  lit=mix(lit,mix(GOLD,GOLD_LT,.35+.5*glint)*(.80+.55*lum),gl*(.55+.45*lum));
  lit+=GOLD*(.10+.16*vState.w)*lum*smoothstep(.2,1.,h)*(.5+.5*s1.g);
  lit=mix(lit,mix(nb*1.15,pig*vec3(.80,.86,1.),.50)+GOLD_LT*gl*.55,foc*.62*smoothstep(0.,.5,h));
  vec3 sunk=mix(NIGHT*.92,NIGHT2*.95,.35*h)+GOLD*gl*.20;
  vec3 nightC=mix(sunk,lit,rel); float nightA=a*foot*mix(.62,1.,rel);
  vec3 col=mix(day,nightC,vN); float al=mix(dayA,nightA,vN);
  col+=GOLD_LT*nightRim(vN)*.35;
  al*=mix(1.,.20,vMisc.y);                        // 主题筛选时让位
  gl_FragColor=vec4(col*al,al);
}`

export const rollerFrag = /* glsl */`
${COMMON}
varying vec2 vT; varying vec3 vNr;
void main(){ float l=.35+.75*max(0.,dot(normalize(vNr),normalize(vec3(-.35,.8,.5)))); vec3 k=texture2D(uNoise,vT*vec2(1.,6.)).rgb;
  float cap=step(vT.y,.035)+step(.965,vT.y); vec3 body=mix(NIGHT2*1.3,GOLD_LT,step(.5,fract(vT.y*3.))*0.+.05*k.g); vec3 c=mix(body,vec3(.30,.16,.09)*1.5,cap);
  c=mix(c,GOLD,(1.-smoothstep(.002,.006,abs(vT.y-.045)))+(1.-smoothstep(.002,.006,abs(vT.y-.955)))); gl_FragColor=vec4(c*l,1.); }`
export const rollerVert = /* glsl */`
varying vec2 vT; varying vec3 vNr; void main(){ vT=uv; vNr=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`
