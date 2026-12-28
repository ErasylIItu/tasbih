/* Графика для прыжков (js/jump.js): шейдеры WebGL2, текстуры, которые считаются на телефоне, и волны на воде.
   Картинок нет: шум, рябь и карта берегов создаются при открытии сцены. */

const JUMP_SST = `
    float sst(float a,float b,float x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }
    vec2 sst(vec2 a,vec2 b,vec2 x){ x=clamp((x-a)/(b-a),0.,1.); return x*x*(3.-2.*x); }`;
const JUMP_GLSL = {
  none: `#version 300 es
    precision mediump float; void main(){}`,
  /* общее: туман, свет неба, перевод яркости в цвет экрана */
  ver: '#version 300 es\n',
  head: `
    precision highp float; precision highp int;${JUMP_SST}
    uniform vec3 uCam,uSun,uSunC,uAmb,uGnd,uFog; uniform vec4 uMist; uniform float uDens,uPlane,uT,uPass,uFront;
    uniform sampler2D uDet,uWav,uMap; uniform vec4 uMapB;
    #ifdef GARDEN
    /* тени от солнца для сада */
    uniform highp sampler2DShadow uShM; uniform mat4 uSVP; uniform float uShE;
    float sun(vec3 w){ vec3 q=(uSVP*vec4(w,1.)).xyz*.5+.5; vec2 e=min(q.xy,1.-q.xy); float s=0.; for(int i=0;i<4;i++) s+=texture(uShM,vec3(q.xy+vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)*uShE,q.z)); return mix(1.,s*.25,sst(0.,.06,min(e.x,e.y))); }
    #endif
    vec3 fogc(vec3 d){ float s=max(dot(d,uSun),0.); return uFog + uSunC*(pow(s,5.)*.10+pow(s,24.)*.16); }
    vec3 haze(vec3 c, vec3 w){
      vec3 d=w-uCam; float l=length(d); d/=l; float k=l*uDens; k=1.-exp(-k*k*1.25);
      float m=uMist.x*exp(-max(w.y-uPlane,0.)*uMist.y)*(1.-exp(-l*uMist.z)); return mix(c,fogc(d),clamp(max(k,m),0.,1.)); }
    vec3 enc(vec3 c){ if(uPass>.5) return sqrt(clamp(c*.4,0.,1.)); c*=.86; c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); return pow(c,vec3(.4545)); }
    vec2 ground(vec2 p){ return texture(uMap,(p-uMapB.xy)/uMapB.zw).rg; }
  `,
  meshV: `#version 300 es
    precision highp float; precision highp int;${JUMP_SST}
    layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aB;
    layout(location=4) in vec4 i0; layout(location=5) in vec4 i1; layout(location=6) in vec4 i2; layout(location=7) in vec4 i3;
    uniform mat4 uVP; uniform float uScale,uBud,uT,uWind,uFront,uFish,uRad,uPalm;
    out vec3 vW,vN,vO; out vec4 vC,vT; out float vL,vA;
    void main(){
      /* пальма: цветы и финики растут отдельно от дерева */
      float g=max(uPalm>.5 && aC.a>.45 ? min(i3.w*2.,1.) : i1.z,.001); vA=i3.w; vec3 a=aB.xyz*uBud, p=(a+(aP.xyz-a)*g)*uScale; vO=p;
      p*=i1.xyx; vec3 n=normalize(aN.xyz/i1.xyx);
      if(uFish>.5) p.x+=sin(uT*7.+i1.w*9.+aN.w*7.)*aN.w*.11;
      float c=cos(i0.w), s=sin(i0.w); p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); n=vec3(c*n.x+s*n.z,n.y,c*n.z-s*n.x);
      p.y+=dot(p.xz,i3.xy); n=normalize(n-vec3(i3.x,0.,i3.y)*n.y);
      vec3 w=p+i0.xyz;
      if(uFish<.5){ float k=aN.w*uWind*i1.y, f=uT*1.25+w.x*.35+w.z*.22; w.x+=k*(sin(f)*.09+sin(f*2.7+aP.x*.002+i1.w*6.)*.035); w.z+=k*(cos(f*.8)*.05+sin(f*3.1+aP.z*.002)*.03); w.y-=k*sin(f*2.3+aP.y*.003)*.018; }
      vL=uRad>0. ? sst(uRad+2.5,uRad-2.5,length(w.xz)) : sst(0.,14.,uFront+w.z); vW=w; vN=n; vC=aC; vT=i2; gl_Position=uVP*vec4(w,1.);
    }`,
  /* ноги: каждая вершина держится за одну-две кости */
  legV: `#version 300 es
    precision highp float; precision highp int;${JUMP_SST}
    layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aB;
    uniform mat4 uVP,uM,uB[6]; uniform float uScale;
    out vec3 vW,vN,vO; out vec4 vC,vT; out float vL,vA;
    void main(){
      float k=aB.z/255.; mat4 b=uB[int(aB.x+.5)]*k+uB[int(aB.y+.5)]*(1.-k); vO=aP.xyz*uScale;
      vec4 w=uM*(b*vec4(vO,1.)); vN=(uM*(b*vec4(aN.xyz,0.))).xyz; vW=w.xyz; vC=aC; vT=vec4(1.); vL=1.; vA=0.; gl_Position=uVP*w;
    }`,
  /* материалы: 0 обычный, 1 лист кувшинки, 2 лепесток, 3 листва, 4 камень, 5 дерево, 6 лёд, 7 земля, 8 ноги, 9 финиковая пальма и цветы, 10 мрамор */
  meshF: `
    in vec3 vW,vN,vO; in vec4 vC,vT; in float vL,vA; out vec4 o;
    uniform int uMat; uniform vec4 uDead,uCover,uFoot[2]; uniform vec3 uGrass,uGrass2,uSoil,uBed,uRock; uniform float uClip,uLava,uCovL,uField,uRad;
    vec3 tri(vec3 p, vec3 n){ vec3 b=abs(n); b*=b; b/=b.x+b.y+b.z; return texture(uDet,p.zy).rgb*b.x+texture(uDet,p.xz).rgb*b.y+texture(uDet,p.xy).rgb*b.z; }
    vec3 bump(vec3 n, vec3 w, float h, float k){ vec3 dx=dFdx(w),dy=dFdy(w),r1=cross(dy,n),r2=cross(n,dx); float d=dot(dx,r1); vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(d)*n-k*g+n*1e-9); }
    void main(){
      if(uClip>.5 && vW.y<uPlane-.015) discard;
      vec3 V=uCam-vW; float dist=length(V); V/=dist; vec3 n=normalize(vN); vec4 col=vC; col.rgb*=col.rgb; vec3 c=col.rgb*((uMat==3 && (col.r>col.g||max(vT.r,vT.b)>1.6)) || uMat==9 ? vec3(1.) : vT.rgb); if(uMat==3 && max(vT.r,vT.b)>1.6 && col.g>=col.r) c=mix(c,vT.rgb*.32,sst(.50,.60,texture(uDet,vO.xz*.55+vO.y*.41).r)); float gloss=col.a, back=0., near=exp(-dist*.09), glow=0.;
      if(uMat==1){
        float r=length(vO.xz), a=atan(vO.z,vO.x), k=11., q=abs(fract(a*k/6.2832)-.5)*2., w1=q*r*.28, fork=abs(fract(a*k/3.1416+.5)-.5)*r*.28;
        float v=sst(.022*(1.2-r),.004,.28*r-w1)+.7*sst(.014,.003,.14*r-fork)*sst(.35,.6,r);
        vec3 d=texture(uDet,vO.xz*1.7+vT.w*7.).rgb, f=texture(uDet,vO.xz*5.3).rgb; float up=step(gloss,.9); v*=sst(.35,.7,n.y);
        c*=mix(1.,.62+.50*d.r,up); c=mix(c,c*vec3(1.35,1.05,.55),sst(.55,.8,d.b)*.55*up); c=mix(c,vec3(.34,.50,.16),v*.55*up*near*min(1.,r*6.)); c*=.90+.22*f.g;
        n=bump(n,vW,(v*.45+f.b*.14+d.r*.8)*up,.006*near); back=.35; gloss=up>.5?.34+.2*f.r:1.;
      } else if(uMat==2){
        if(!gl_FrontFacing) n=-n; vec3 tip=vT.rgb, root=mix(vec3(1.,.94,.88),tip,.12);
        c=col.b>.5?vec3(.95,.62,.10):mix(root,tip,vC.r); c*=vC.g*vC.g*1.1; c*=.93+.14*texture(uDet,vO.xz*vec2(3.,3.)+vO.y).g; n=normalize(n+vec3(0.,.55,0.)); back=.75; gloss=.12;
      } else if(uMat==3){
        c*=.8+.4*texture(uDet,vW.xz*.6+vW.y*.4).r; back=.8; gloss=.16; c=mix(c,uCover.rgb,sst(.15,.75,n.y+texture(uDet,vO.xz*1.3+vO.y).r*.7-.35)*uCover.a*uCovL);
      } else if(uMat==4){
        vec3 d=tri(vW*.42,n), f=tri(vW*1.9,n); c*=(.55+.9*d.r)*(.86+.28*f.r)*mix(1.,.86+.28*f.g,near); float cr=sst(.10,.0,d.b*.75+f.b*.2-.03); c*=1.-cr*.55; c=mix(c,c*vec3(1.25,1.05,.8),sst(.45,.7,d.g)*.6);
        n=bump(n,vW,d.r*.13+f.r*.022+f.g*.0028-cr*.02,near); gloss=.20+.15*f.r;
        float m=sst(.55,.86,n.y+(d.r-.5)*.8)*uCover.a*mix(1.,vL,uCovL<.5?1.:0.); c=mix(c,uCover.rgb*(.55+.6*f.r+.35*f.g),m); gloss=mix(gloss,.08,m);
      } else if(uMat==5){
        vec3 d=tri(vO*vec3(1.6,.5,1.6),n), f=tri(vO*vec3(6.,2.,6.),n); float cut=sst(.6,.85,n.y); c*=mix((.66+.68*d.r)*(.84+.32*f.r),.88+.24*d.r,cut); n=bump(n,vW,(f.r*.012+d.b*.012)*(1.-cut*.8),near); gloss=.12;
        float m=sst(.58,.78,d.r)*uCover.a*sst(.3,.7,n.y); c=mix(c,uCover.rgb*(.6+.8*f.g),m*.65);
      } else if(uMat==6){
        float ice=sst(.3,.7,gloss); vec3 d=tri(vW*.5,n), f=tri(vW*2.6,n); n=bump(n,vW,mix(d.r*.11+f.r*.016+f.g*.0012,d.b*.10+f.b*.012,ice),near);
        c=mix(vec3(.80,.87,.95)*(.88+.18*d.r),c*(.75+.6*d.b),ice); float cr=sst(.12,.0,d.b)*ice; c=mix(c,vec3(.75,.92,1.),cr*.5); back=.35*ice; gloss=mix(.10,.9,ice);
        c+=(1.-ice)*sst(.93,.99,texture(uDet,vW.xz*5.+floor(V.xz*30.)*.13).g)*near*.5*vec3(1.);
        glow=ice*.22;
      } else if(uMat==7){
        vec3 d=tri(vW*.11,n), f=tri(vW*.63,n), g=tri(vW*2.3,n); float y=vW.y-uPlane, sl=sst(.90,.72,n.y+(d.r-.5)*.22);
        vec3 gr=mix(uGrass,uGrass2,sst(.35,.65,d.r*.6+f.r*.4)); gr*=.72+.40*g.r+.16*g.g; gr=mix(gr,gr*vec3(1.25,1.1,.7),sst(.5,.75,f.b)*.5);
        if(uField>0.) gr=mix(gr,mix(gr,vec3(.62,.60,.16),step(.5,fract(vC.r*1.01)))*(.92+.14*sin(vW.x*9.+f.r*3.)),uField*vC.g);
        vec3 so=uSoil*(.6+.8*f.r)*(.8+.4*g.r); c=mix(so,gr,sst(.06,.42,y+(f.r-.5)*.5)*(1.-sl)); c=mix(c,uRock*(.5+f.r)*(.7+.6*g.g),sl*sst(.3,1.2,y));
        if(y<.0){ float ca=texture(uWav,vW.xz*.35+uT*.02).b*texture(uWav,vW.xz*.31-uT*.017+.4).b; c=mix(c,uBed*(.55+.9*f.r)*(.7+.6*g.g),sst(.0,-.12,y))*(.7+3.2*ca*ca); }
        float wet=sst(.16,.0,y); c*=1.-.45*wet; n=bump(n,vW,f.r*.14+g.r*.02,near); gloss=.06+.5*wet;
        gloss*=step(0.,y);
        #ifdef GARDEN
        /* песок с рябью → трава; вокруг бассейна плитка */
        { float q=length(vW.xz)+(f.r-.5)*4.+(d.r-.5)*3., lush=sst(uRad+1.6,uRad-1.6,q), ph=dot(vW.xz,vec2(1.3,3.1))*2.6+d.r*24., kk=exp(-dist*.05); vec3 sd=uSoil*(.70+.55*d.r)*(.93+.07*sin(ph)*kk)*(.86+.28*g.g); vec3 sn=normalize(normalize(vN)-vec3(1.3,0.,3.1)*cos(ph)*.055*kk);
          gr=mix(gr,gr*vec3(1.35,1.18,.62),sst(.52,.8,d.g)*.5); c=mix(sd,gr,lush); n=normalize(mix(sn,n,lush)); gloss=.05;
          vec2 p=abs(vW.xz), r=abs(vec2(vW.x+vW.z,vW.x-vW.z))*.7071; float st=min(max(p.x,p.y),max(r.x,r.y))-2.84, rr=length(vW.xz), th=atan(vW.x,vW.z), sq=(rr-11.5)/13.5-(th<0.?th+6.2831853:th)/6.2831853, si=floor(sq+.5), ax=si<-.5?9.:abs(sq-si)*13.5; if(vW.z>0.&&vW.z<12.5) ax=min(ax,abs(vW.x)); float al=max(sst(1.55,1.50,st),sst(1.06+(f.g-.5)*.10,.99+(f.g-.5)*.10,ax)*sst(uRad+10.,uRad+3.,rr)), pv=al;
          if(pv>0.){ vec2 a=abs(fract(vW.xz*.9)-.5), b=abs(fract(vec2(vW.x+vW.z,vW.x-vW.z)*.6364)-.5); float ln=min(min(a.x,a.y),min(b.x,b.y)), e=.012+dist*.0011; vec3 tl=mix(vec3(.52,.43,.31),vec3(.62,.54,.42),step(.25,max(a.x,a.y)-.0)*step(max(b.x,b.y),.36))*(.72+.5*f.r)*(.85+.3*g.r); tl=mix(tl,vec3(.12,.27,.27),st>1.55?sst(.06,.03,abs(ax-.84)):max(sst(.10,.05,abs(st-1.32))*step(1.02,ax),0.)); tl*=mix(.62,1.,sst(e*.4,e*1.6,ln)); c=mix(c,tl,pv); n=normalize(mix(n,vec3(0.,1.,0.),pv*.8)); gloss=mix(gloss,.22,pv); } }
        #endif
      } else if(uMat==8){
        float cloth=1.-step(.2,gloss); vec3 d=texture(uDet,vO.xz*1.3+vO.y*.9).rgb, f=texture(uDet,vec2(vO.x+vO.z,vO.y-vO.z)*7.).rgb;
        float tw=sin((vO.x*1.1+vO.y+vO.z*.8)*900.)*exp(-dist*.9); c*=mix(.97+.04*f.r,(.78+.40*d.r)*(.90+.20*f.g)*(1.+.07*tw),cloth); n=bump(n,vW,d.r*.022*cloth+f.r*.0012,1.);
        gloss=mix(.30,.05,cloth);
      } else if(uMat==10){
        vec3 d=tri(vO*.35,n), f=tri(vO*1.1,n); float v=sst(.13,.0,d.b*.7+f.b*.3); c*=(.88+.20*d.r)*(.94+.10*f.r); c=mix(c,c*vec3(.72,.68,.62),v*.45); gloss=.42;
      } else if(uMat==9){
        if(gloss<.2){ c*=vT.rgb*(.80+.4*texture(uDet,vO.xz*.5+vO.y*.3).r); back=.95; gloss=.24; if(dot(n,V)<0.) n=normalize(n+V*.6); }
        else if(gloss<.45){ vec3 d=tri(vO*vec3(2.2,.9,2.2),n), f=tri(vO*vec3(7.,3.,7.),n); c*=(.55+.9*d.r)*(.75+.5*f.r); n=bump(n,vW,f.r*.02+d.b*.02,near); gloss=.10; }
        else if(gloss<.7){ back=.8; gloss=.12; c*=1.08; }
        else { float rp=sst(.1,1.,vA*2.-1.); c=mix(vec3(.24,.30,.05),c,rp)*(.85+.3*vT.w); back=.30; gloss=.62; }
      } else c*=.8+.4*tri(vO*3.,n).r;
      if(uDead.a>0. && uMat!=8 && uRad<=0.){ float l=dot(c,vec3(.33,.5,.17)); c=mix(mix(c,l*uDead.rgb,uDead.a),c,vL); }
      float shade=ground(vW.xz).g; shade=mix(1.,shade,step(vW.y,ground(vW.xz).x+1.2)*(uMat==3?.5:1.));
      #ifdef GARDEN
      shade*=uMat==9 && vC.a<.2 ? mix(1.,sun(vW+uSun*.45),.65) : uMat==3 ? mix(1.,sun(vW+uSun*.15),.8) : sun(vW+uSun*.10+normalize(vN)*.05);
      #endif
      for(int i=0;i<2;i++){ vec3 q=vW-uFoot[i].xyz; float h=max(-q.y,0.), r=.115+h*.22; q.z*=.62; if(uMat!=8 && q.y<.06) shade*=1.-uFoot[i].w*.62/(1.+h*3.2)*exp(-dot(q.xz,q.xz)/(r*r)); }
      float ao=mix(.55+.45*shade,1.,.15);
      float nl=dot(n,uSun), dif=mix(max(nl,0.),max(nl*.6+.4,0.),back*.5), nv=max(dot(n,V),0.);
      vec3 L=(mix(uGnd,uAmb,n.y*.5+.5)*ao+uSunC*dif*shade), r=c*L;
      r+=c*uSunC*back*pow(max(dot(-V,uSun),0.),3.)*.75*shade*(1.-max(nl,0.)*.5);
      vec3 H=normalize(V+uSun); float sp=pow(max(dot(n,H),0.),mix(10.,220.,gloss))*gloss*mix(.6,5.,gloss*gloss); r+=uSunC*sp*shade;
      r+=mix(uFog,uAmb*1.4,clamp(reflect(-V,n).y,0.,1.))*(.03+.75*pow(1.-nv,5.))*gloss*ao+c*glow*uAmb;
      if(uLava>0.) r+=uLava*(1.-vL)*vec3(1.7,.36,.05)*(.12+c)*clamp(.72-n.y*.72,0.,1.)*exp(-max(vW.y-uPlane,0.)*.6)*2.2;
      o=vec4(enc(haze(r,vW)),1.);
    }`,
  /* снимок дерева: цвет и направление поверхности */
  shotF: `
    in vec3 vW,vN,vO; in vec4 vC,vT; in float vL,vA; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform int uMat;
    void main(){ vec3 n=normalize(vN), c=vC.rgb*vC.rgb; float leaf=uMat==3||vC.a<.2?1.:0.; if(n.z<0.) n=leaf>.5?normalize(n+vec3(0.,0.,.7)):n; c*=.80+.4*texture(uDet,vO.xz*.5+vO.y*.3).r; if(vC.a>.45&&uMat==9) c*=.95; o0=vec4(sqrt(clamp(c,0.,1.)),1.); o1=vec4(n*.5+.5,1.); }`,
  cardV: `#version 300 es
    precision highp float; layout(location=0) in vec2 aP; layout(location=4) in vec4 i0; layout(location=5) in vec4 i1; layout(location=6) in vec4 i2; layout(location=7) in vec4 i3; uniform mat4 uVP; uniform float uT;
    out vec3 vW; out vec2 vU; flat out vec4 vT,vD;
    void main(){ vec3 r=vec3(i3.y,0.,-i3.x), w=i0.xyz+r*aP.x*i1.x; w.y+=mix(i1.y,i1.z,aP.y); w+=r*sin(uT*1.1+i0.x*.35+i0.z*.22)*.05*aP.y*aP.y; vW=w; vU=vec2((i0.w+(aP.x*.5+.5)*.975+.0125)/8.,(i1.w+aP.y*.975+.0125)/i2.w); vT=vec4(i2.rgb,i3.z); vD=vec4(i3.xy,0.,0.); gl_Position=uVP*vec4(w,1.); }`,
  cardF: `
    in vec3 vW; in vec2 vU; flat in vec4 vT,vD; out vec4 o; uniform sampler2D uShA,uShN;
    void main(){
      vec4 a=texture(uShA,vU); if(a.a<.28) discard; vec3 c=a.rgb/a.a, m=texture(uShN,vU).rgb/a.a*2.-1.; c*=c; float leaf=step(c.r,c.g*1.02); if(max(vT.r,vT.b)>1.6) c=mix(c,vT.rgb*.30,leaf*sst(.50,.60,texture(uDet,vU*vec2(9.,7.)).r)); else c*=mix(vec3(1.),vT.rgb,leaf);
      vec3 n=normalize(vec3(m.x*vD.y+m.z*vD.x,m.y,m.z*vD.y-m.x*vD.x)), V=normalize(uCam-vW); float sh=mix(1.,sun(vW+uSun*.8),.6), nl=dot(n,uSun), dif=mix(max(nl,0.),max(nl*.6+.4,0.),.42);
      vec3 r=c*(mix(uGnd,uAmb,n.y*.5+.5)*(.6+.4*sh)+uSunC*dif*sh); r+=c*uSunC*.8*pow(max(dot(-V,uSun),0.),3.)*sh*.8; o=vec4(enc(haze(r,vW)),sst(.22,.62,a.a));
    }`,
  skyV: `#version 300 es
    layout(location=0) in vec2 aP; out vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP,1.,1.); }`,
  skyF: `
    in vec2 vP; out vec4 o; uniform vec3 uF,uR,uU,uTop,uMid,uCloudC; uniform vec2 uTan; uniform vec4 uRidge; uniform float uCloud,uStar,uAur,uDisc,uSnow;
    float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
    void main(){
      vec3 d=normalize(uF+uR*vP.x*uTan.x+uU*vP.y*uTan.y); float y=max(d.y,0.), s=max(dot(d,uSun),0.);
      vec3 c=mix(fogc(d),uMid,sst(0.,.24,y)); c=mix(c,uTop,sst(.12,.62,y));
      if(uStar>0.){ vec2 q=d.xz/(y+.35)*46., i=floor(q); float r=h2(i); vec2 f=fract(q)-.5-(vec2(h2(i+7.),h2(i+3.))-.5)*.6; c+=uStar*step(.80,r)*sst(.09,.0,length(f))*(r-.78)*7.*(.7+.3*sin(uT*2.+r*90.))*sst(.04,.3,y); }
      if(uAur>0.){ vec3 A=vec3(0.); for(int i=0;i<12;i++){ float h=float(i)/11.; vec2 p=d.xz/(y+.06)*(.30+h*.13); float w=texture(uDet,p*.11+vec2(uT*.0016,0.)).r, b=texture(uDet,p*vec2(.23,.09)+w*.55+vec2(uT*.0022,.3)).r; b=pow(max(1.-abs(b-.5)*5.5,0.),3.); A+=b*mix(vec3(.05,.95,.42),vec3(.42,.16,.80),h)*exp(-h*1.7); } c+=A*uAur*.17*sst(.03,.25,y); }
      c+=uSunC*(pow(s,40.)*.18+pow(s,400.)*.6)*uDisc+(uSunC/max(uSunC.r,.01)*.6+.4)*sst(.99960,.99978,s)*7.*uDisc;
      if(uCloud>0.){ vec2 q=d.xz/(y+.13)*.075+vec2(uT*.0007,0.); float a=texture(uDet,q).r*.62+texture(uDet,q*2.9+.3).r*.26+texture(uDet,q*8.1).r*.12, b=texture(uDet,q+uSun.xz*.02).r*.62+texture(uDet,q*2.9+.3+uSun.xz*.03).r*.26+.06;
        float k=sst(.60-uCloud*.22,.84-uCloud*.22,a)*sst(.0,.14,y); vec3 w=mix(uMid*.9+uAmb*.25,uCloudC,clamp(.5+(a-b)*4.,0.,1.)); c=mix(c,w+uSunC*pow(s,8.)*.35,k*.85); }
      /* в саду камера обходит круг: горы замкнуты, чтобы на горизонте не было шва */
      #ifdef GARDEN
      #define RU(k) (a/6.2831853*(2.+step(1.5,k))+k*.37)
      #define RT(v) textureLod(uDet,v,0.)
      #define R2 4.
      #else
      #define RU(k) (a*(.26+.09*k)+k*.37)
      #define RT(v) texture(uDet,v)
      #define R2 4.1
      #endif
      if(uRidge.a>0.){ float a=atan(d.x,-d.z); for(int i=0;i<3;i++){ float k=float(i), u=RU(k); float h=(RT(vec2(u,.13+k*.21)).r*.8+RT(vec2(u*R2,.5+k*.2)).r*.17+RT(vec2(u*13.,.7)).r*.05-.30)*uRidge.a*(1.15-k*.30);
        float e=sst(-.0016,.0016,h-d.y); vec3 r=mix(uRidge.rgb,fogc(d),min(1.,.80-.13*k+.6*(1.-sst(.0,max(h,.001),d.y)))); float sn=uSnow*sst(.0,.05,texture(uDet,vec2(u*9.,d.y*5.+k)).r*.16-(h-d.y)+.03); r=mix(r,r*.4+uCloudC*.55,sn); c=mix(c,r,e); } }
      o=vec4(enc(c),1.);
    }`,
  planeV: `#version 300 es
    layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec3 uCam; uniform float uPlane; out vec3 vW;
    void main(){ vW=vec3(uCam.x+aP.x*220.,uPlane,uCam.z+aP.y*220.); gl_Position=uVP*vec4(vW,1.); }`,
  /* KIND: 0 вода, 1 лава, 2 песок, 3 облака; лава и песок к концу пути становятся водой */
  planeF: `
    in vec3 vW; out vec4 o; uniform sampler2D uSim,uRef; uniform vec4 uSimB,uFoot[2]; uniform vec3 uWater,uMid,uSand; uniform vec2 uRes,uRx,uFx; uniform float uHasRef,uChop,uClear;
    float puff(vec2 p){ return texture(uDet,p*.011+vec2(uT*.0009,0.)).r*.62+texture(uDet,p*.034-vec2(0.,uT*.0014)).r*.27+texture(uDet,p*.11).r*.11; }
    void main(){
      vec2 p=vW.xz; vec3 V=uCam-vW; float dist=length(V); V/=dist; vec2 g=ground(p); float shade=mix(1.,g.y,.7), live=1.;
      #ifdef GARDEN
      g.y*=sun(vW); shade*=mix(.45,1.,g.y);
      #endif
      for(int i=0;i<2;i++){ vec3 q=vW-uFoot[i].xyz; float h=max(-q.y,0.), r=.16+h*.28; shade*=1.-uFoot[i].w*.35/(1.+h*2.)*exp(-dot(q.xz,q.xz)/(r*r)); }
      vec3 res=vec3(0.); float al=1.;
      #if KIND==1 || KIND==2
      live=sst(0.,14.,uFront+p.y);
      #endif
      #if KIND!=3
      if(live>0.){
        vec2 su=(p-uSimB.xy)/uSimB.z, ed=sst(vec2(0.),vec2(.14),su)*sst(vec2(1.),vec2(.86),su); vec4 sim=texture(uSim,su)*ed.x*ed.y*uSimB.w;
        vec2 s=(texture(uWav,p*.27+uT*vec2(.017,.026)).rg-.5)*.85+(texture(uWav,p*.083+uT*vec2(-.010,.008)).rg-.5)*.9+(texture(uWav,p*.81-uT*vec2(.043,.031)).rg-.5)*.4*exp(-dist*.12);
        float calm=1.-.65*clamp(sim.w*1.6,0.,1.); s*=uChop*calm*(.35+.65*sst(.0,.5,uPlane-g.x)); s+=sim.xy*1.35;
        vec3 n=normalize(vec3(-s.x,1.,-s.y)); float nv=max(dot(n,V),0.), F=.02+.98*pow(1.-nv,5.); F=min(F,.92);
        float depth=max(uPlane-g.x,0.), Tr=exp(-depth*uClear*(1.+.6/max(V.y,.25)));
        vec3 R=reflect(-V,n), sky=mix(fogc(R),uMid,sst(0.,.35,R.y)), ref=sky;
        if(uHasRef>.5){ vec2 uv=gl_FragCoord.xy/uRes, q=vec2(dot(s,uRx),dot(s,uFx))*(.05+.17/(1.+dist*.13)); vec3 a=texture(uRef,clamp(uv+q,.002,.998)).rgb; ref=a*a*2.5; }
        vec3 body=uWater*(uAmb*.85+uSunC*.32*shade)*(1.+clamp(sim.z*9.,-.5,1.4))*(.86+.28*texture(uDet,p*.05).r);
        body+=uWater*uSunC*pow(max(dot(-V,uSun),0.),3.)*max(s.x*uSun.x+s.y*uSun.z,0.)*.9;
        vec2 s2=s+((texture(uWav,p*2.3+uT*vec2(.09,-.07)).rg-.5)*.5+(texture(uWav,p*1.31-uT*vec2(.06,.08)).rg-.5)*.5)*uChop*1.5*calm; vec3 n2=normalize(vec3(-s2.x,1.,-s2.y)), H=normalize(V+uSun); float sp=max(dot(n2,H),0.); vec3 gl=uSunC*(pow(sp,1100.)*14.+pow(sp,220.)*.35)*g.y;
        /* гребни волн ловят свет неба, впадины темнее — так круги видно и под ногами */
        float cr=dot(sim.xy,normalize(vec2(uSun.x*.6,uSun.z))), pk=clamp(sim.z*22.,-1.,1.); body*=1.+clamp(cr*2.2,-.55,1.1)+pk*.30; gl+=(uMid*.55+uSunC*.05)*(pow(clamp(cr*2.6,0.,1.),1.6)*.42+sst(.25,1.,pk)*.07)*(1.-F);
        float foam=sst(.09,.0,depth+(texture(uDet,p*.9+uT*.01).g-.5)*.10)*sst(.0,.006,depth)*.35+sst(.30,.75,length(sim.xy))*.10;
        res=ref*F+body*(1.-F)*(1.-Tr)+gl+foam*(uAmb+uSunC*.4*shade); al=clamp(1.-(1.-F)*Tr+foam+dot(gl,vec3(.3)),0.,1.);
      }
      #endif
      #if KIND==1
      if(live<1.){
        vec2 w=vec2(texture(uDet,p*.05+uT*.0022).r,texture(uDet,p*.05+.5-uT*.0019).r), q=p*.085+w*.55; vec3 a=texture(uDet,q).rgb, b=texture(uDet,q*2.7+w).rgb, f=texture(uDet,p*.6).rgb;
        float cr=1.-sst(.02,.34,min(a.b,b.b*1.15+.03)), hot=cr*(.8+.35*sin(uT*.8+a.r*14.)); float edge=sst(.25,.0,uPlane-g.x)*.6;
        vec3 crust=vec3(.020,.012,.012)*(.5+1.5*f.r)*(1.+2.*f.g); vec3 l=crust+vec3(2.6,.34,.02)*sst(.08,.55,hot+edge)+vec3(3.4,1.9,.35)*sst(.55,1.1,hot)+vec3(.35,.04,.0)*(1.-sst(.2,.55,a.b));
        l+=crust*uSunC*.8; res=mix(l,res,live); al=mix(1.,al,live);
      }
      #endif
      #if KIND==2
      if(live<1.){
        float w=texture(uDet,p*.035).r, big=texture(uDet,p*.012).r; float ph=dot(p,vec2(1.1,3.4))*3.1+w*21., rp=sin(ph)+.35*sin(ph*2.+1.), k=exp(-dist*.075); vec2 s=vec2(.31,.95)*cos(ph)*.30*k+(texture(uWav,p*.05).rg-.5)*.7;
        vec3 n=normalize(vec3(-s.x,1.,-s.y)); vec3 c=uSand*(.72+.5*big)*(.90+.10*rp*k)*(.86+.28*texture(uDet,p*2.3).g); vec3 l=c*(mix(uGnd,uAmb,.9)+uSunC*max(dot(n,uSun),0.)*shade);
        l+=uSunC*step(.93,texture(uDet,p*7.+floor(V.xz*30.)*.17).g)*k*.35; res=mix(l,res,live); al=mix(1.,al,live);
      }
      #endif
      #if KIND==3
        vec2 sl=V.xz/max(V.y,.10); float h=puff(p); for(int i=0;i<4;i++){ vec2 q=p+sl*(h-.62)*5.; h=mix(h,puff(q),.7); } p+=sl*(h-.62)*5.;
        float e=1.4; vec2 s=vec2(puff(p+vec2(e,0.))-h,puff(p+vec2(0.,e))-h)*3.4; vec3 n=normalize(vec3(-s.x,1.,-s.y)); float nl=dot(n,uSun)*.5+.5, deep=sst(.30,.72,h);
        res=mix(uMid*.45+uAmb*.22,vec3(.95,.96,1.),deep)*(uAmb*.75+uSunC*(nl*nl*1.05+pow(max(dot(-V,uSun),0.),4.)*.5*deep)); al=1.;
      #endif
      vec3 d=vW-uCam; float k=dist*uDens; k=1.-exp(-k*k*1.25);
      #if KIND!=3
      k=max(k,uMist.x*(1.-exp(-dist*uMist.z))*.8);
      #endif
      res=mix(res,fogc(d/dist),k); al=mix(al,1.,k); o=vec4(enc(res/max(al,.02))*al,al);
    }`,
  /* пыльца, снег, искры, светлячки */
  dotV: `#version 300 es
    precision highp float;${JUMP_SST} layout(location=0) in vec4 aS; uniform mat4 uVP; uniform vec3 uCam; uniform float uT,uPx,uUp,uBlink; out float vA;
    void main(){
      float t=fract(aS.w+uT*(.03+.05*aS.y)*uUp); vec3 b=vec3(mod(aS.x*16.-uCam.x,16.)-8.,0.,mod(aS.z*20.-uCam.z,20.)-20.);
      vec3 w=vec3(uCam.x+b.x+sin(uT*.7+aS.w*20.)*.5, uCam.y-1.8+t*5.5, uCam.z+b.z-.8+cos(uT*.5+aS.x*30.)*.4);
      gl_Position=uVP*vec4(w,1.); gl_PointSize=min(uPx*(.5+aS.y)/max(gl_Position.w,.5),40.); vA=sin(t*3.14)*mix(1.,pow(.5+.5*sin(uT*(1.2+aS.y*2.)+aS.w*40.),2.),uBlink);
    }`,
  dotF: `#version 300 es
    precision mediump float;${JUMP_SST} in float vA; out vec4 o; uniform vec3 uC; uniform float uSolid;
    void main(){ float d=length(gl_PointCoord-.5)*2., a=vA*sst(1.,mix(.0,.45,uSolid),d); a=mix(a*a+a*.25,a*.85,uSolid); o=vec4(uC*a,a*uSolid); }`,
  /* брызги, пыль и искры от прыжка: 0 капля, 1 облачко, 2 искра */
  bitV: `#version 300 es
    precision highp float;${JUMP_SST} layout(location=0) in vec4 aS; layout(location=1) in vec4 aK; uniform mat4 uVP; uniform float uPx; out vec4 vK;
    void main(){ gl_Position=uVP*vec4(aS.xyz,1.); gl_PointSize=min(uPx*aS.w/max(gl_Position.w,.3),260.); vK=aK; }`,
  bitF: `#version 300 es
    precision highp float;${JUMP_SST} in vec4 vK; out vec4 o; uniform vec3 uPuff,uDrop;
    void main(){
      vec2 q=gl_PointCoord*2.-1.; float d=dot(q,q); if(d>1.) discard;
      if(vK.y<.5){ float r=sst(.35,1.,d), h=sst(.10,.0,dot(q+vec2(.3,.38),q+vec2(.3,.38))), l=sst(.5,.0,dot(q-vec2(.25,.45),q-vec2(.25,.45))); float a=(.26+.5*r)*vK.x; o=vec4(uDrop*(a*(.55+.7*l))+vec3(h*vK.x),min(a+h,1.)); }
      else if(vK.y<1.5){ float a=pow(1.-d,1.6)*vK.x; o=vec4(uPuff*a,a); }
      else { float a=pow(1.-d,2.)*vK.x; o=vec4(vec3(1.,.55,.16)*a*1.6,a*.2); }
    }`
};

/* бесшовный шум и рябь; один раз на весь сеанс */
const JumpTex = {
  noise(N, per, oct, seed, ridge) {
    const out = new Float32Array(N * N); let amp = 1, sum = 0;
    for (let o = 0; o < oct; o++, per *= 2, amp *= 0.5) {
      const L = new Float32Array(per * per); let s = seed * 7919 + o * 104729 + 1; for (let i = 0; i < L.length; i++) { s = (s * 16807) % 2147483647; L[i] = s / 2147483647; }
      const I = new Int32Array(N), J = new Int32Array(N), F = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / N) * per, a = Math.floor(x), f = x - a; I[i] = a; J[i] = (a + 1) % per; F[i] = f * f * f * (f * (f * 6 - 15) + 10); }
      for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) { const a = L[I[y] * per + I[x]], b = L[I[y] * per + J[x]], c = L[J[y] * per + I[x]], d = L[J[y] * per + J[x]], u = F[x], v = F[y], n = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; out[k] += (ridge ? Math.abs(n * 2 - 1) : n) * amp; }
      sum += amp;
    }
    let lo = 9, hi = -9; for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo); return out;
  },
  detail() {
    const N = 256, a = this.noise(N, 4, 6, 3), b = this.noise(N, 32, 3, 5), c = this.noise(N, 6, 4, 9, true), px = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) { px[i * 4] = a[i] * 255; px[i * 4 + 1] = b[i] * 255; px[i * 4 + 2] = c[i] * 255; px[i * 4 + 3] = 255; } return { N, px };
  },
  /* рябь: сумма бегущих волн разной длины; r, g — наклон, b — блики на дне */
  waves() {
    const N = 256, sx = new Float32Array(N * N), sy = new Float32Array(N * N), hh = new Float32Array(N * N), sin = new Float32Array(N), cos = new Float32Array(N); for (let i = 0; i < N; i++) { sin[i] = Math.sin((i / N) * 6.28319); cos[i] = Math.cos((i / N) * 6.28319); }
    let s = 17; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let w = 0; w < 46; w++) {
      const len = 2 + Math.pow(R(), 1.6) * 20, a = 0.7 + (R() - 0.5) * 3.4, kx = Math.round(Math.cos(a) * len), ky = Math.round(Math.sin(a) * len), k = Math.hypot(kx, ky), ph = Math.floor(R() * N); if (!k) continue; const am = 1 / Math.pow(k, 1.35);
      for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const q = (kx * x + ky * y + ph) & 255, c = cos[q] * am; sx[i] += c * kx; sy[i] += c * ky; hh[i] += sin[q] * am; }
    }
    let m = 0, h = 0; for (let i = 0; i < N * N; i++) { m = Math.max(m, Math.abs(sx[i]), Math.abs(sy[i])); h = Math.max(h, Math.abs(hh[i])); }
    const px = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { px[i * 4] = 127.5 + (sx[i] / m) * 127; px[i * 4 + 1] = 127.5 + (sy[i] / m) * 127; px[i * 4 + 2] = Math.pow(1 - Math.min(1, Math.abs(hh[i] / h) * 2.2), 2) * 255; px[i * 4 + 3] = 255; } return { N, px };
  }
};

/* Волны вокруг человека: сетка 16×16 м, честное волновое уравнение. Листья и льдины толкают воду, вода качает их */
class Ripples {
  constructor() { const N = this.N = 160; this.dx = 0.1; this.h = new Float32Array(N * N); this.v = new Float32Array(N * N); this.tmp = new Float32Array(N * N); this.mask = new Float32Array(N * N); this.out = new Float32Array(N * N * 4); this.ox = this.oz = 0; this.left = 0; this.energy = 0; }
  reset(x, z) { this.h.fill(0); this.v.fill(0); this.ox = Math.round(x / this.dx) - this.N / 2; this.oz = Math.round(z / this.dx) - this.N / 2; this.energy = 0; }
  /* окно едет за человеком на целые клетки */
  move(x, z) {
    const N = this.N, nx = Math.round(x / this.dx) - N / 2, nz = Math.round(z / this.dx) - N / 2, a = nx - this.ox, b = nz - this.oz; if (!a && !b) return; if (Math.abs(a) >= N || Math.abs(b) >= N) return this.reset(x, z);
    for (const key of ['h', 'v']) { const s = this[key], t = this.tmp; t.fill(0); for (let j = Math.max(0, -b); j < Math.min(N, N - b); j++) t.set(s.subarray((j + b) * N + Math.max(0, a), (j + b) * N + Math.min(N, N + a)), j * N + Math.max(0, -a)); this[key] = t; this.tmp = s; }
    this.ox = nx; this.oz = nz;
  }
  at(x, z) { const i = Math.round(x / this.dx) - this.ox, j = Math.round(z / this.dx) - this.oz, N = this.N; return i < 1 || j < 1 || i > N - 2 || j > N - 2 ? 0 : this.h[j * N + i]; }
  drop(x, z, r, a) {
    const N = this.N, ci = x / this.dx - this.ox, cj = z / this.dx - this.oz, R = Math.ceil((r / this.dx) * 2);
    for (let j = Math.max(1, Math.floor(cj - R)); j <= Math.min(N - 2, cj + R); j++) for (let i = Math.max(1, Math.floor(ci - R)); i <= Math.min(N - 2, ci + R); i++) { const d = ((i - ci) ** 2 + (j - cj) ** 2) * this.dx * this.dx / (r * r); this.h[j * N + i] += a * (1 - d) * Math.exp(-d); }
    this.energy = 1;
  }
  /* кольцо волны вокруг опоры */
  ring(x, z, r, w, a) {
    const N = this.N, ci = x / this.dx - this.ox, cj = z / this.dx - this.oz, R = Math.ceil((r + w * 3) / this.dx);
    for (let j = Math.max(1, Math.floor(cj - R)); j <= Math.min(N - 2, cj + R); j++) for (let i = Math.max(1, Math.floor(ci - R)); i <= Math.min(N - 2, ci + R); i++) { const d = (Math.hypot(i - ci, j - cj) * this.dx - r) / w; this.h[j * N + i] += a * (1 - d * d) * Math.exp(-d * d * 0.5); }
    this.energy = 1;
  }
  /* pads: [x, z, радиус, высота, наклон x, наклон z] */
  step(dt, pads) {
    this.left = Math.min(this.left + dt, 0.05); const N = this.N;
    while (this.left >= 1 / 60) {
      this.left -= 1 / 60; const { h, v } = this;
      for (let j = 1; j < N - 1; j++) for (let k = j * N + 1, e = j * N + N - 1; k < e; k++) v[k] = (v[k] + (4 * (h[k - 1] + h[k + 1] + h[k - N] + h[k + N]) + h[k - N - 1] + h[k - N + 1] + h[k + N - 1] + h[k + N + 1] - 20 * h[k]) * 0.0145) * 0.9885;
      for (let k = N; k < N * N - N; k++) h[k] += v[k];
      for (let i = 0; i < N; i++) for (let q = 0; q < 6; q++) { const f = 0.80 + q * 0.03; h[q * N + i] *= f; h[(N - 1 - q) * N + i] *= f; h[i * N + q] *= f; h[i * N + N - 1 - q] *= f; }
      this.mask.fill(0);
      for (const p of pads) {
        const ci = p[0] / this.dx - this.ox, cj = p[1] / this.dx - this.oz, R = p[2] / this.dx;
        for (let j = Math.max(1, Math.floor(cj - R - 1)); j <= Math.min(N - 2, cj + R + 1); j++) for (let i = Math.max(1, Math.floor(ci - R - 1)); i <= Math.min(N - 2, ci + R + 1); i++) {
          const d = Math.hypot(i - ci, j - cj), m = Math.max(0, Math.min(1, (R - d) / 2.5)); if (!m) continue; const k = j * N + i, y = p[3] + (i - ci) * this.dx * p[4] + (j - cj) * this.dx * p[5];
          h[k] += (y - h[k]) * m * 0.55; v[k] *= 1 - m * 0.5; this.mask[k] = m;
        }
      }
    }
  }
  pack() {
    const { N, h, out, mask } = this, s = 0.5 / this.dx; let e = 0;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i, o = k * 4; out[o] = (h[k + 1] - h[k - 1]) * s; out[o + 1] = (h[k + N] - h[k - N]) * s; out[o + 2] = h[k]; out[o + 3] = mask[k]; const a = Math.abs(h[k]); if (a > e) e = a; }
    this.energy = e; return out;
  }
}
