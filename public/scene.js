'use strict';
/* The sea. One WebGL painting (sky, water, the ship and its two broken halves, underwater) with a 2D layer of
   sparks, rain, splashes and fireworks on top. World units: 1 = screen height, (0,0) = screen centre, y up. */
const Sea = (() => {
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform vec2 uR,uCam; uniform float uT,uStorm,uWarm,uFlash,uLens,uHz,uWL,uSplit,uBurn,uPort,uDim,uSun,uNight,uLit,uHurt;
uniform vec4 uA,uB; uniform sampler2D uTex;
const float ASP=.853;
vec3 NT(){return mix(vec3(1.),vec3(.17,.25,.46),uNight);}
float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
float fb3(vec2 p){float s=0.,a=.5;for(int i=0;i<3;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 grad(float y){
  vec3 c=mix(vec3(1.,.80,.56),vec3(.93,.64,.52),smoothstep(0.,.16,y)); c=mix(c,vec3(.56,.58,.70),smoothstep(.12,.36,y)); c=mix(c,vec3(.17,.36,.60),smoothstep(.28,.66,y));
  c=mix(c,c*vec3(1.08,.98,.82)+vec3(.07,.03,0.),uWarm);
  vec3 s=mix(vec3(.66,.24,.15),vec3(.31,.17,.20),smoothstep(0.,.19,y)); s=mix(s,vec3(.095,.11,.16),smoothstep(.14,.58,y));
  return mix(c,s,uStorm);
}
vec2 sunP(){return vec2(uSun,uHz+.10+.05*uWarm);}
vec3 sky(vec2 p){
  float y=max(p.y-uHz,0.); vec3 c=grad(y); vec2 sp=sunP(); vec2 d=p-sp; float r=length(d), calm=1.-uStorm;
  vec2 q=vec2(p.x*1.25+uT*(.012+.05*uStorm),y*3.1); q+=.55*vec2(fb3(q*1.3+uT*.03),fb3(q*1.3+9.)); 
  float f=fbm(q*1.5), cl=smoothstep(.42-.14*uStorm,.78-.10*uStorm,f), lit=smoothstep(.0,.5,fbm(q*1.5+vec2(.10*clamp((sp.x-p.x)*3.,-1.,1.),.16))-f+.30);
  vec3 cc=mix(mix(vec3(.70,.50,.55),vec3(1.,.90,.76),lit),mix(vec3(.055,.06,.085),vec3(.42,.24,.23),lit*smoothstep(.7,.0,y)+.12),uStorm);
  c+=calm*vec3(1.,.62,.30)*(.34+.16*uWarm)*exp(-r*4.6);
  float a=atan(d.y,d.x); c+=calm*uWarm*vec3(1.,.74,.42)*.42*pow(fb3(vec2(a*5.,uT*.12)),2.)*exp(-r*1.5);
  c=mix(c,cc,cl*(.50+.42*uStorm)); c+=calm*vec3(.75,.64,.42)*smoothstep(.047,.038,r)*(1.-cl*.6);
  c+=uFlash*mix(vec3(.55,.62,.85),vec3(1.),.3)*(.25+.9*cl*lit+.5*fb3(q*2.));
  float hx=p.x*2.3+3.; float hi=.028+.050*fb3(vec2(hx,1.))*smoothstep(.10,.55,abs(p.x+.10));
  vec3 hc=mix(mix(vec3(.50,.46,.52),vec3(.33,.36,.40),smoothstep(0.,.07,y)),vec3(.07,.06,.08),uStorm); c=mix(c,hc,smoothstep(hi+.003,hi-.003,y)*.86);
  float px=p.x-mix(1.7,.36*max(uR.x/uR.y,.62),uPort); float ph=(.15*exp(-px*px*16.)+.10*smoothstep(-.12,.35,px))*(.75+.5*fb3(vec2(p.x*9.,2.)));
  vec3 pc=mix(mix(vec3(.24,.27,.22),vec3(.52,.42,.29),smoothstep(.02,.16,y)*fb3(p*22.)),vec3(.05),uStorm); c=mix(c,pc,smoothstep(ph+.003,ph-.003,y)*step(.001,uPort));
  vec2 sg=p*150., si=floor(sg); c+=uNight*3.2*step(.985,h2(si))*smoothstep(.5,.1,length(fract(sg)-.5))*(1.-cl)*smoothstep(.10,.32,y)*(.6+.4*sin(uT*2.+si.x))*step(ph,y); c*=NT();
  vec2 g=vec2(p.x*46.,y*60.); vec2 gi=floor(g); float w=step(.70,h2(gi+3.))*step(y,ph*.55)*step(.006,y)*step(-.16,px); vec2 gf=fract(g)-.5; c+=w*uPort*step(h2(gi+17.),uLit)*(1.+uNight*1.2)*vec3(1.,.66,.25)*smoothstep(.34,.10,length(gf))*(.75+.25*sin(uT*3.+gi.x*9.));
  return c;
}
float wave(vec2 w){float t=uT; return .55*fb3(w*vec2(1.0,1.7)+vec2(t*.22,t*.55))+.30*n2(w*vec2(2.6,4.6)-vec2(t*.5,-t*.8))+.15*n2(w*vec2(7.,12.)+vec2(t*.9,t*1.4));}
vec3 water(vec2 p){
  float d=max(uHz-p.y,0.), z=.17/(d+.014); vec2 w=vec2(p.x*z,z)*3.2; float e=.05+.02*z, h=wave(w); 
  vec2 n=vec2(wave(w+vec2(e,0))-h,wave(w+vec2(0,e))-h)/e; n*=mix(.55,1.35,uStorm)/(1.+z*.35);
  vec3 deep=mix(vec3(.035,.17,.23),vec3(.022,.052,.076),uStorm); deep*=1.-.45*smoothstep(.05,.5,d);
  vec3 rf=grad(clamp(d*.9+.06+n.y*.32,0.,.8)); rf+=uFlash*vec3(.35,.42,.6);
  float fr=clamp(.16+.74*exp(-d*4.6)+n.y*.55,.04,1.); vec3 c=mix(deep,rf,fr);
  c+=mix(vec3(.02,.09,.09),vec3(.01,.02,.03),uStorm)*smoothstep(.45,.85,h);
  float sx=abs(p.x-uSun+n.x*.22); float gl=exp(-sx*(9.-4.*smoothstep(0.,.45,d)))*smoothstep(.50,.80,h+n.y*.3); c+=(1.-uStorm)*vec3(1.,.74,.42)*gl*(.55+.7*uWarm);
  float fo=smoothstep(.70,.86,h+n.y*.10)*fb3(w*6.)*uStorm; c+=fo*vec3(.62,.66,.70)*(1.+uFlash);
  return c*NT();
}
vec2 toShip(vec2 p,vec4 P,vec2 piv){vec2 q=(p-P.xy)/P.w-piv; float c=cos(P.z),s=sin(P.z); q=vec2(c*q.x+s*q.y,-s*q.x+c*q.y)+piv; return vec2(q.x/ASP+.5,q.y+.10);}
float sh_(vec2 u,vec2 c,float r){return length((u-c)*vec2(ASP,1.))/max(r,.0001);}
vec4 wound(vec4 t,vec2 u,float wet){ // cannon holes, torn sails and a lost mast; they stay with the ship from mission to mission
  float a=clamp(uHurt,0.,1.), b=clamp(uHurt-1.,0.,1.), j=(n2(u*34.)-.5)*.75+(n2(u*90.)-.5)*.3;
  float m=min(min(sh_(u,vec2(.35,.55),.050*a),sh_(u,vec2(.565,.76),.034*a)),sh_(u,vec2(.53,.34),.042*a));
  if(b>0.){ m=min(m,min(min(sh_(u,vec2(.56,.56),.080*b),sh_(u,vec2(.31,.74),.050*b)),min(sh_(u,vec2(.20,.48),.055*b),sh_(u,vec2(.44,.47),.040*b)))); m=min(m,min(sh_(u,vec2(.74,.45),.055*b),min(sh_(u,vec2(.62,.31),.050*b),sh_(u,vec2(.36,.62),.035*b))));
    float e=.455+(u.y-.70)*.23, y0=.705+.030*(n2(vec2(u.x*40.,2.))-.5)+.05*abs(u.x-.58); float mc=step(e,u.x)*step(u.x,.735)*smoothstep(y0-.003,y0+.003,u.y)*b; t*=1.-mc; float rm=step(e,u.x)*step(u.x,.735)*smoothstep(y0-.035,y0,u.y); t.rgb=mix(t.rgb,vec3(.05,.03,.02)*t.a,rm*.8); }
  float d=m+j, cut=smoothstep(.94,1.02,d), scorch=smoothstep(1.75,1.0,d); t.rgb=mix(t.rgb,t.rgb*vec3(.22,.15,.11),scorch*.9); t.rgb+=vec3(1.,.40,.08)*t.a*smoothstep(1.16,1.02,d)*smoothstep(.4,.8,n2(u*46.+uT*1.7))*(.25*a+.9*b)*(1.-wet); t*=cut;
  float h=sh_(u,vec2(.335,.137),.026*a); if(b>0.) h=min(h,min(sh_(u,vec2(.565,.145),.036*b),sh_(u,vec2(.45,.128),.022*b))); h+=j*.9; float in_=smoothstep(1.05,.90,h);
  t.rgb=mix(t.rgb,t.rgb*.3,smoothstep(2.1,1.,h)*.85); t.rgb=mix(t.rgb,(vec3(.030,.015,.010)+vec3(.95,.30,.05)*(.25+.75*b)*smoothstep(.45,.85,n2(u*60.+vec2(uT*1.1,-uT*2.)))*(1.-wet))*t.a,in_);
  t.rgb*=1.-(.10*a+.20*b)*smoothstep(.35,.7,n2(u*7.+2.)); return t;
}
vec4 half_(vec2 u,float side,float wet){
  if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) return vec4(0.);
  vec4 t=texture2D(uTex,vec2(u.x,1.-u.y)); if(uHurt>0.) t=wound(t,u,wet);
  float j=.50+.06*(abs(fract(u.y*7.)-.5)*2.-.5)+.035*(n2(u*26.)-.5); float s=(side<.5?j-u.x:u.x-j); 
  float cut=mix(1.,smoothstep(-.004,.004,s),uSplit); t*=cut; float ed=uSplit*smoothstep(.055,.0,s)*step(0.,s)*step(u.y,.42)*t.a; t.rgb=mix(t.rgb,vec3(.05,.025,.015)*t.a,ed*.85); t.rgb+=vec3(1.,.36,.06)*ed*smoothstep(.45,.75,n2(u*40.+uT*2.))*(1.-wet);
  float b=.62*n2(u*vec2(6.,7.)+4.)+.38*n2(u*vec2(19.,21.)); float k=uBurn*smoothstep(.14,.36,u.y); float hole=smoothstep(k-.01,k+.015,b), rim=smoothstep(k+.11,k+.0,b)*hole*step(.02,k);
  t.rgb=mix(t.rgb,t.rgb*vec3(.20,.13,.10),smoothstep(k+.26,k,b)*step(.02,k)); t*=mix(hole,1.,smoothstep(.20,.12,u.y)); t.rgb=mix(t.rgb+vec3(1.,.46,.10)*rim*1.35*t.a,mix(t.rgb,vec3(.05,.03,.02)*t.a,rim),wet);
  return t;
}
vec4 ship(vec2 p,float wet){
  vec2 pa=vec2(0.),pb=vec2(0.); if(uSplit>.5){pa=vec2(-.20,.05);pb=vec2(.20,.05);}
  vec4 a=half_(toShip(p,uA,pa),0.,wet); if(uSplit<.5) return a; vec4 b=half_(toShip(p,uB,pb),1.,wet); return a+b*(1.-a.a);
}
vec3 lightShip(vec3 c,vec2 p){vec3 l=mix(vec3(1.02,.98,.93)+uWarm*vec3(.16,.07,-.05),vec3(.56,.55,.66),uStorm); l+=uFlash*vec3(.9,1.,1.25); l+=uStorm*vec3(.42,.12,.04)*smoothstep(.40,-.1,p.y-uHz); return c*l*mix(vec3(1.),NT()*1.5,uNight);}
float wl(float x){return uWL+mix(.0045,.017,uStorm)*sin(x*13.-uT*1.9)+mix(.003,.011,uStorm)*sin(x*31.+uT*2.7)+mix(.004,.02,uStorm)*(n2(vec2(x*6.+uT*.7,uT*.6))-.5);}
void main(){
  vec2 s=(gl_FragCoord.xy-.5*uR)/uR.y, p=s+uCam; vec3 c; float ln=uLens+.010*sin(p.x*8.+uT*2.1)+.006*sin(p.x*21.-uT*3.);
  float W=wl(p.x);
  if(p.y>ln){
    c=p.y>uHz?sky(p):water(p);
    float bx=uA.x, hw=.36*uA.w;
    if(uSplit<.5&&p.y<W){ float dd=W-p.y; vec2 m=vec2(p.x+(n2(vec2(p.x*22.,dd*70.-uT*3.))-.5)*(.02+.16*dd),W+dd*1.12); vec4 r=ship(m,0.); c=mix(c,lightShip(r.rgb,m)*mix(.62,.35,uStorm)+c*.12*r.a,r.a*.62*exp(-dd*3.6)); 
      float sh=smoothstep(hw,hw*.55,abs(p.x-bx))*exp(-dd*26.); c*=1.-.55*sh; }
    if(p.y>W-.002){vec4 t=ship(p,0.); vec3 tc=lightShip(t.rgb,p); float hz=mix(.05,.10,uStorm); tc=mix(tc,grad(.05)*t.a,hz); c=c*(1.-t.a)+tc;
      }
    float near=exp(-abs(p.y-W)*150.)*smoothstep(hw*1.12,hw*.7,abs(p.x-bx))*step(uSplit,.5); c=mix(c,vec3(.93,.94,.92)*NT()*mix(1.,.55,uStorm)+uFlash*.4,near*(.45+.5*n2(vec2(p.x*60.-uT*5.,uT*3.))));
    for(int i=0;i<2;i++){ float k=float(i), a=mix(.007,.032,uStorm)*(1.+k*.7), y0=uWL-.105-.15*k; float cx=p.x*(5.4-1.6*k)+uT*(1.-.25*k)*(1.+uStorm)+k*2.4; float cr=y0+a*sin(cx)+a*.5*sin(cx*2.3+1.7)+a*.7*(n2(vec2(cx*1.4,uT*.35+k*9.))-.5); 
      float dd=cr-p.y; if(dd>0.){ float str=.65*fb3(vec2(p.x*5.+uT*.35+k*5.,dd*62.-uT*.5))+.35*n2(vec2(p.x*24.-uT*.8,dd*170.)); vec3 wc=mix(mix(vec3(.07,.27,.33),vec3(.03,.14,.20),smoothstep(0.,.18,dd)),mix(vec3(.10,.14,.18),vec3(.026,.045,.066),smoothstep(0.,.16,dd)),uStorm); wc+=grad(.12)*.30*smoothstep(.30,.72,str)*(1.-uStorm*.35); wc+=(1.-uStorm)*vec3(1.,.72,.40)*.55*(.5+.6*uWarm)*exp(-abs(p.x-uSun)*4.2)*smoothstep(.46,.66,str); wc+=uFlash*.18;
        float fm=exp(-dd*mix(190.,85.,uStorm))*(.35+.75*n2(vec2(p.x*40.+uT*2.,uT*2.+k))); wc=mix(wc,vec3(.90,.93,.92)*mix(.9,.62,uStorm),clamp(fm*mix(.35,.95,uStorm),0.,1.)); wc*=NT(); c=mix(c,wc,smoothstep(0.,.004,dd)*(i==0?.80:.93)); } }
  } else {
    float dp=max(uWL-p.y,0.); c=mix(vec3(.05,.27,.31),vec3(.010,.050,.085),smoothstep(0.,.75,dp)); c=mix(c,vec3(.004,.018,.036),smoothstep(.6,1.5,dp)); c+=vec3(.16,.03,.01)*exp(-dp*5.)*uStorm;
    float an=(p.x-.1)/(dp+.55); float ry=pow(fb3(vec2(an*9.+uT*.10,uT*.16)),2.6)*exp(-dp*1.5); c+=vec3(.34,.62,.60)*ry*1.5; c+=uFlash*vec3(.2,.3,.36)*exp(-dp*3.);
    vec2 wob=vec2((n2(p*9.+uT*.8)-.5)*.010,0.); vec4 t=ship(p+wob,1.); vec3 tc=t.rgb*vec3(.36,.60,.64)*(1.-.35*smoothstep(0.,1.,dp)); tc+=t.a*vec3(.05,.10,.10)*smoothstep(.55,.8,fb3(p*14.+uT*.5)); tc=mix(tc,c*t.a,clamp(.10+dp*.34,0.,.78)); c=c*(1.-t.a)+tc;
    float me=exp(-(ln-p.y)*70.); c=mix(c,vec3(.62,.82,.80),me*.7);
  }
  float br=n2(gl_FragCoord.xy*vec2(.16,.5)+floor(uT*6.)*3.); c*=.975+.05*br;
  float v=length(s*vec2(min(uR.y/uR.x,1.4)*1.1,1.)); c*=1.-.36*smoothstep(.50,1.05,v); c=mix(c,vec3(.075,.045,.028),uDim);
  c+=vec3(.75,.9,.9)*.5*exp(-abs(p.y-ln)*190.); c=c/(1.+.12*c)*1.10; gl_FragColor=vec4(pow(max(c,0.),vec3(.96)),1.);
}`;
  const lerp = (a, b, k) => a + (b - a) * k, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const out = x => 1 - (1 - cl(x)) ** 3, inn = x => cl(x) ** 2;
  const R = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

  let host, glc, fxc, gl, g, U = {}, ready = false, dead = false, running = false, raf = 0, last = 0, T = 0, W = 1, H = 1, A = 1, q = matchMedia('(pointer: coarse)').matches ? .52 : .72, slow = 0, fps30 = false;
  let scars = 0, mode = 'calm', t0 = 0, plan = null, parts = [], bolts = [], shake = 0, fired = {}, sfx = () => {};
  const v = {}; const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const sprites = {}, STREAK = { gold: '#ffd66e', rose: '#ff8a78', blue: '#9cc9ff', hot: '#ffb45a', fire: '#ff8a2a', white: '#fff' };
  function glow(r, gg, b, soft = 1) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), k = x.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, `rgba(${r},${gg},${b},1)`); k.addColorStop(.35 * soft, `rgba(${r},${gg},${b},.55)`); k.addColorStop(1, `rgba(${r},${gg},${b},0)`); x.fillStyle = k; x.fillRect(0, 0, 64, 64); return c; }

  function init(el) {
    host = el; glc = document.createElement('canvas'); fxc = document.createElement('canvas'); glc.className = fxc.className = 'seacv'; host.append(glc, fxc); g = fxc.getContext('2d');
    Object.assign(sprites, { fire: glow(255, 150, 40), hot: glow(255, 236, 170, .7), smoke: glow(26, 22, 22, 1.6), mist: glow(235, 240, 242, 1.3), gold: glow(255, 214, 110, .6), blue: glow(150, 200, 255, .6), rose: glow(255, 130, 110, .6), white: glow(255, 255, 255, .6) });
    gl = glc.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.SEA_FILM });
    if (!gl) { fail(); return; }
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    try {
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
      for (const n of ['uR', 'uCam', 'uT', 'uStorm', 'uWarm', 'uFlash', 'uLens', 'uHz', 'uWL', 'uSplit', 'uBurn', 'uPort', 'uDim', 'uSun', 'uNight', 'uLit', 'uHurt', 'uA', 'uB', 'uTex']) U[n] = gl.getUniformLocation(pr, n);
    } catch (e) { console.warn('Sea painting is off:', e.message); fail(); return; }
    glc.addEventListener('webglcontextlost', e => { e.preventDefault(); fail(); });
    const im = new Image(); im.onload = () => { if (dead) return; pics.ship = im; const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); ready = true; host.classList.add('on'); }; im.src = 'art/shipcut.webp';
    addEventListener('resize', size); size();
  }
  function fail() { dead = true; ready = false; host.classList.add('still'); }
  function size() { W = host.clientWidth || innerWidth; H = host.clientHeight || innerHeight; A = W / H; const px = Math.min(devicePixelRatio || 1, 2); const k = Math.min(q * px, 1500 / Math.max(W, H)); glc.width = Math.max(2, W * k | 0); glc.height = Math.max(2, H * k | 0); const f = Math.min(px, 1.5); fxc.width = W * f | 0; fxc.height = H * f | 0; g.setTransform(f, 0, 0, f, 0, 0); if (gl) gl.viewport(0, 0, glc.width, glc.height); }

  const X = x => W / 2 + (x - v.cx) * H, Y = y => H / 2 - (y - v.cy) * H;
  const add = p => { if (parts.length < 900) parts.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 0, d: 0, r: .02, gr: 0, l: 1, a: 1, k: 'fire', age: 0, add: 1 }, p)); };
  function pt(side, u, w) { // a point on one half of the ship, in world units
    const P = side ? v.B : v.A, px = v.split ? (side ? .2 : -.2) : 0, py = v.split ? .05 : 0; let x = (u - .5) * .853 - px, y = w - .10 - py; const c = Math.cos(P[2]), s = Math.sin(P[2]); return [P[0] + P[3] * (c * x - s * y + px), P[1] + P[3] * (s * x + c * y + py)];
  }
  function burst(x, y, n, o) { for (let i = 0; i < n; i++) { const a = R(6.283), s = R(o.s0 || 0, o.s1); add({ ...o, x: x + Math.cos(a) * (o.sp || 0) * R(), y: y + Math.sin(a) * (o.sp || 0) * R(), vx: Math.cos(a) * s + (o.wx || 0), vy: Math.sin(a) * s + (o.wy || 0), r: o.r * R(.5, 1.4), l: o.l * R(.6, 1.3), rot: R(6.28), vr: R(-6, 6) }); } }
  function splash(x, pow = 1) { for (let i = 0; i < 80 * pow; i++) { const c = R(-1, 1), big = R() < .22; add({ k: big ? 'mist' : 'drop', add: 0, x: x + c * .05 * pow, y: v.wl, vx: c * R(.05, .26) * pow, vy: (1 - .55 * Math.abs(c)) * R(.2, .85) * pow, g: 1.35, r: big ? R(.008, .020) : R(.0009, .0026), gr: big ? .03 : 0, l: R(.6, 1.2), a: big ? .26 : .9 }); } }
  function firework(x, y, k) { burst(x, y, 70, { k, st: 1, s0: .10, s1: .50, d: 1.7, g: .15, r: .0032, l: 1.6 }); burst(x, y, 24, { k: 'gold', s0: .02, s1: .2, d: 1.2, g: .12, r: .004, l: 2, tw: 1 }); burst(x, y, 1, { k, s1: 0, r: .13, l: .26, a: .8 }); }
  function bolt(x, y0, y1) { const p = [[x + R(-.12, .12), y0]]; const n = 15; for (let i = 1; i <= n; i++) p.push([lerp(p[0][0], x, i / n) + (i < n ? R(-.035, .035) : 0), lerp(y0, y1, i / n)]); const br = []; for (let j = 0; j < 4; j++) { let [bx, by] = p[2 + (R(n - 5) | 0)]; const b = [[bx, by]], dx = R(-.05, .05); for (let i = 0; i < 6; i++) b.push([bx += dx + R(-.02, .02), by -= R(.015, .05)]); br.push(b); } bolts.push({ p, br, l: .42 }); v.flash = 1.25; }
  const once = (k, t, at, f) => { if (t >= at && !fired[k]) { fired[k] = 1; f(); } };

  function base(t) {
    const S = Math.min(A < 1 ? 1.06 * A : .70, .70); v.S = S; v.hz = A < 1 ? -.035 : -.06; v.wl = A < 1 ? -.13 : -.19; v.cx = v.cy = 0; v.lens = -9; v.split = 0; v.burn = 0; v.port = 0; v.dim = 0; v.hurt = 0; v.night = 0; v.lit = 1; v.sun = A < 1 ? -.13 : -.42;
    const am = lerp(.018, .085, v.storm); v.bob = Math.sin(t * 1.05) * lerp(.006, .02, v.storm); v.roll = Math.sin(t * .83 + 1) * am + Math.sin(t * 1.9) * am * .25;
  }
  const pose = (x, y = 0, a = 0) => [x, v.wl + v.bob + y - (v.hurt || 0) * .017 * v.S, v.roll + a - (v.hurt || 0) * .045, v.S]; // a wounded ship lies lower and leans

  function step(t, dt) { // t = seconds in this scene
    v.flash = Math.max(0, (v.flash || 0) - dt * 4.2) ; shake = Math.max(0, shake - dt * 1.6);
    if (mode === 'calm') { v.storm = 0; v.warm = .25; base(T); v.A = v.B = pose(A < 1 ? .03 : .22 * Math.sin(T * .05)); if (R() < dt * .12) gulls(); wake(dt, .5); }
    else if (mode === 'loyal') { v.storm = 0; v.warm = 1; base(T); v.port = 1; v.hurt = scars; v.A = v.B = pose(A < 1 ? -.02 : -.1); wake(dt, .4); limp(dt); if (R() < dt * 1.1) { firework(R(-.42, .42) * A, R(.14, .42), ['gold', 'rose', 'blue', 'gold'][R(4) | 0]); if (R() < .5) sfx('cannon', .25); } }
    else if (mode === 'spies') { v.storm = 1; v.warm = 0; base(T); v.split = 1; v.burn = .42 + .05 * Math.sin(T * .4); v.A = pose(-.05 * v.S, -.13 * v.S, -.34); v.B = pose(.07 * v.S, -.17 * v.S, .42); fireOn(dt, 26); if (R() < dt * .22) { bolt(R(-.4, .4) * A, .6, v.hz + .05); sfx('thunder', .4); } }
    else if (mode === 'tale') tale(t, dt);
    else act(t, dt, plan);
    if (shake > 0) { v.cx += Math.sin(T * 61) * .012 * shake; v.cy += Math.cos(T * 53) * .012 * shake; }
    for (const p of parts) { p.age += dt; p.vy -= p.g * dt; const k = Math.exp(-p.d * dt); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.gr * dt; if (p.rot !== undefined) p.rot += p.vr * dt; if (p.k === 'plank' && !p.wet && p.y < v.wl && p.vy < 0) { p.wet = 1; if (v.lens < v.wl - .1) { p.l = Math.min(p.l, p.age + .05); if (R() < .5) for (let i = 0; i < 5; i++) add({ k: 'mist', add: 0, x: p.x, y: v.wl, vx: R(-.08, .08), vy: R(.1, .3), g: 1.2, r: .005, l: .5, a: .7 }); } else { p.vx *= .2; p.vy = -.05; p.g = .02; p.l = p.age + 3; } } }
    parts = parts.filter(p => p.age < p.l && !((p.k === 'drop' || p.k === 'mist') && p.vy < 0 && p.y < v.wl - .025)); for (const b of bolts) b.l -= dt; bolts = bolts.filter(b => b.l > 0);
  }
  function gulls() { const s = R() < .5 ? -1 : 1, y = R(.2, .4), n = 2 + R(3) | 0; for (let i = 0; i < n; i++) add({ k: 'gull', add: 0, x: -s * (A / 2 + .05 + i * .05), y: y + R(-.04, .04), vx: s * R(.10, .15), vy: R(-.005, .012), r: R(.010, .017), l: 16, ph: R(6) }); }
  function wake(dt, k) { if (R() < dt * 48 * k) { const [x] = pt(1, .84, .1); add({ k: 'mist', add: 0, x: x + R(-.02, .02), y: v.wl + .004, vx: R(-.02, .10), vy: R(.03, .16) * (1 + v.storm), g: .7, r: R(.0015, .0045), gr: .012, l: R(.4, .8), a: .42 }); } }
  function limp(dt) { // smoke, and later fire, from the holes in her side
    const h = v.hurt || 0; if (h < .5) return; const spots = h > 1.5 ? [[0, .335, .15], [1, .565, .16], [1, .57, .56], [0, .31, .72], [1, .58, .70]] : [[0, .335, .15]];
    for (let i = 0; i < dt * (h > 1.5 ? 34 : 11) + R() - .5; i++) { const [sd, a, b] = spots[R(spots.length) | 0], [x, y] = pt(sd, a + R(-.02, .02), b); add({ k: 'smoke', add: 0, x, y, vx: R(-.07, -.01), vy: R(.08, .2), r: R(.010, .022), gr: .032, l: R(1.2, 2.4), a: h > 1.5 ? .22 : .17 }); if (h > 1.5 && R() < .8) add({ x, y, vx: R(-.02, .02), vy: R(.08, .2), r: R(.009, .022), gr: -.010, l: R(.3, .7), a: .6 }); if (R() < .25) add({ k: 'hot', x, y, vx: R(-.1, .1), vy: R(.1, .35), g: -.03, r: R(.002, .005), l: R(.5, 1.3), tw: 1 }); }
  }
  function blast(x, y, p) { // one explosion; p = strength, 1 is a barrel of powder
    const q = Math.sqrt(p); shake = Math.max(shake, .8 * p); v.flash = Math.max(v.flash, plan && plan.before === 2 ? .30 : .35 + .35 * p);
    burst(x, y, 34 * q | 0, { s0: .04, s1: .55 * q, d: 3.2, r: .030 * q, gr: -.02, l: .7, wy: .10, a: .8 }); burst(x, y, 7, { k: 'hot', s1: .16 * q, d: 3, r: .045 * q, l: .36, a: .75 }); burst(x, y, 46 * q | 0, { k: 'hot', st: 1, s0: .15, s1: .95 * q, d: 1.2, g: .5, r: .0032, l: 1.3 }); burst(x, y + .03, 12 * q | 0, { k: 'smoke', add: 0, s1: .20 * q, d: 1.3, r: .028 * q, gr: .045, l: 1.9, wy: .16, a: .32 });
    for (let i = 0; i < 20 * q; i++) add({ k: 'plank', add: 0, x: x + R(-.03, .03), y: y + R(-.02, .04), vx: R(-.5, .5) * q, vy: R(.2, .85) * q, g: 1.15, r: R(.006, .022), l: 3.2, rot: R(6), vr: R(-12, 12), c: ['#2a170c', '#5a361c', '#7d5230', '#d9c79f'][R(4) | 0] });
  }
  function fireOn(dt, rate) { for (let i = 0; i < rate * dt + R(); i++) { const s = R() < .5 ? 0 : 1, [x, y] = pt(s, s ? R(.52, .80) : R(.18, .5), R(.14, .62)); if (y < v.wl + .01) continue; const h = R() < .62; add(h ? { x, y, vx: R(-.03, .03), vy: R(.10, .26), r: R(.010, .026), gr: -.010, l: R(.35, .8), a: .62 } : { k: 'smoke', add: 0, x, y: y + .03, vx: R(-.02, .06), vy: R(.12, .24), r: R(.014, .03), gr: .035, l: R(1.0, 2.0), a: .20 }); if (R() < .5) add({ k: 'hot', x, y, vx: R(-.12, .12), vy: R(.2, .5), g: -.05, r: R(.003, .006), l: R(.6, 1.6), tw: 1 }); } }

  /* ---------- the story film: every scene paints its sea here and its people in props() ---------- */
  const pics = {}, pic = n => pics[n] || (pics[n] = Object.assign(new Image(), { src: `art/${n}` })), has = i => i && i.complete && i.naturalWidth;
  const GONE = [9, 0, 0, 1]; let scene = '', hold = false;
  function tale(t, dt) {
    const low = A < 1 ? -.13 : -.085, m = Math.min(A, 1);
    if (scene === 'blast') { act(t, dt, { ok: false, out: 1.7, here: 1 }); v.night = .45 * (1 - ss(1.6, 2.2, t)); v.cy += low * (1 - ss(3.6, 5, t)); return; }
    v.storm = 0; v.warm = 0;
    if (scene === 'towns') { v.storm = .58; base(T); v.A = v.B = GONE; v.night = .92; v.port = 1; v.lit = lerp(1, .07, ss(2, 11, t)); v.cx = lerp(.02, .15, ss(0, 14, t)) * m; v.cy = low + .02; if (R() < dt * .12) { v.flash = .55; sfx('thunder', .3); } once('b', t, 5, () => sfx('bell', .35)); once('b2', t, 9.5, () => sfx('bell', .25)); }
    else if (scene === 'sail') { v.warm = .7; base(T); const x = lerp(-A / 2 - .5 * v.S, .02, out(t / 8)); v.A = v.B = pose(x, 0, .02); wake(dt, 1.8); v.cy = low; once('g', t, 1.2, () => { gulls(); sfx('gulls', .6); }); once('g2', t, 7, () => { gulls(); }); once('b', t, .3, () => sfx('bell', .6)); }
    else if (scene === 'luna' || scene === 'dark') { base(T); v.A = v.B = GONE; v.night = scene === 'luna' ? .78 : 1; v.storm = scene === 'luna' ? 0 : .3; v.sun = .10 * m + .02; v.cy = low + .02; v.cx = lerp(-.03, .02, ss(0, 14, t)) * m; if (scene === 'dark') { once('o', t, 6.2, () => sfx('swoosh', .5)); once('b', t, 9, () => sfx('bell', .3)); } else once('b', t, 1, () => sfx('bell', .3)); }
    else if (scene === 'hollow') { v.storm = .95; base(T); const w = Math.sin(T * 1.25), w2 = Math.sin(T * 1.25 + 1.1); v.A = v.B = pose(.02 * Math.sin(T * .5), .045 * w, .17 * w2); v.cy = low + .022 * w; v.cx = .012 * w2; wake(dt, 2.4); if (w2 < -.9 && R() < dt * 5) { splash(pt(1, .82, .1)[0], R(.7, 1.3)); sfx('splash', .4); } if (R() < dt * .42) { bolt(R(-.42, .42) * A, .6, v.hz + .03); sfx('thunder', .6); shake = Math.max(shake, .35); } once('c', t, .6, () => sfx('creak', .7)); once('c2', t, 5, () => sfx('creak', .7)); }
    else if (scene === 'hold') { base(T); v.A = v.B = GONE; v.dim = 1; once('c', t, .4, () => sfx('creak', .6)); once('c2', t, 6, () => sfx('creak', .5)); once('m', t, 10.5, () => sfx('flip', .8)); }
    else if (scene === 'down') { v.storm = .8; base(T); const d = .022 * t; v.lens = 5; v.split = 1; v.burn = .5; v.cy = -.80 - .030 * t; v.cx = .01 * Math.sin(T * .3); v.A = [-.13 * v.S, -.72 - d, -.72 + .03 * Math.sin(T * .5), v.S]; v.B = [.19 * v.S, -.62 - d * 1.15, .86 + .03 * Math.sin(T * .4), v.S]; v.dim = .30 * ss(7, 14, t); once('d', t, .1, () => sfx('deep', .8)); once('d2', t, 6, () => sfx('deep', .5)); for (let i = 0; i < dt * 26 + R() - .5; i++) { const [x, y] = pt(R() < .5 ? 0 : 1, R(.2, .8), R(.05, .6)); add({ k: 'bub', add: 0, x, y, vx: R(-.02, .02), vy: R(.08, .24), g: -.05, r: R(.002, .008), l: R(1.5, 3.4), ph: R(6) }); } }
    else if (scene === 'shore') { v.storm = .16; v.warm = .12; base(T); v.A = v.B = GONE; v.cy = low; v.cx = lerp(-.02, .02, ss(0, 14, t)) * m; once('g', t, 2, () => { gulls(); sfx('gulls', .4); }); }
    else if (scene === 'fleet') { v.warm = .9; base(T); v.A = v.B = GONE; v.cy = low + .01; once('b', t, .4, () => sfx('bell', .7)); once('b2', t, 1.6, () => sfx('bell', .5)); once('g', t, 2.5, () => { gulls(); gulls(); sfx('gulls', .6); }); }
    else { v.storm = .5 * ss(5, 11, t); base(T); v.night = .74; v.sun = .16 * m; v.A = v.B = pose(lerp(-.05, .01, ss(0, 12, t)), 0, .01); wake(dt, .6); v.cy = low; once('c', t, 1, () => sfx('creak', .5)); once('f', t, 8.5, () => { v.flash = .9; sfx('thunder', .7); }); once('f2', t, 9.1, () => { v.flash = .6; }); }
  }
  // drawing helpers, in screen pixels
  const lamp = (x, y, r, k, a = 1) => { if (a <= .01) return; g.globalCompositeOperation = 'lighter'; const f = .86 + .09 * Math.sin(T * 11 + k) + .05 * Math.sin(T * 23 + k * 3); g.globalAlpha = cl(a * f * .55); g.drawImage(sprites.fire, x - r * 3, y - r * 3, r * 6, r * 6); g.globalAlpha = cl(a * f); g.drawImage(sprites.hot, x - r, y - r, r * 2, r * 2); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; };
  const lantern = (x, y, h, on) => { g.fillStyle = '#15100c'; g.fillRect(x - h * .28, y - h * .5, h * .56, h * .12); g.fillRect(x - h * .28, y + h * .38, h * .56, h * .14); g.strokeStyle = '#15100c'; g.lineWidth = Math.max(1, h * .09); g.beginPath(); g.arc(x, y - h * .52, h * .2, Math.PI, 0); g.moveTo(x - h * .24, y - h * .4); g.lineTo(x - h * .24, y + h * .4); g.moveTo(x + h * .24, y - h * .4); g.lineTo(x + h * .24, y + h * .4); g.stroke(); g.fillStyle = on > .02 ? `rgba(255,${190 + 40 * on | 0},110,${.35 + .65 * on})` : 'rgba(90,100,120,.35)'; g.fillRect(x - h * .19, y - h * .38, h * .38, h * .76); lamp(x, y, h * 1.5, 1, on); };
  function girl(x, y, h, on, a, wind) { // Luna, seen from behind, holding up her lantern
    const lx = x + h * .36, ly = y - h * .60; g.globalAlpha = a; const body = new Path2D(), sw = Math.sin(T * 1.7) * .02 * h * wind;
    body.moveTo(x - h * .075, y - h * .74); body.bezierCurveTo(x - h * .13, y - h * .55, x - h * .15 - sw, y - h * .32, x - h * .20 - sw * 2, y - h * .10); body.quadraticCurveTo(x, y - h * .06, x + h * .17 - sw * 2, y - h * .10); body.bezierCurveTo(x + h * .13, y - h * .35, x + h * .12, y - h * .55, x + h * .075, y - h * .74); body.closePath();
    g.fillStyle = '#0c0a10'; g.fillRect(x - h * .085, y - h * .12, h * .055, h * .12); g.fillRect(x + h * .03, y - h * .12, h * .055, h * .12); g.fillStyle = '#1b1620'; g.fill(body);
    g.strokeStyle = '#1b1620'; g.lineWidth = h * .058; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x + h * .05, y - h * .69); g.lineTo(x + h * .20, y - h * .62); g.lineTo(lx, ly - h * .11); g.stroke(); g.beginPath(); g.moveTo(x - h * .06, y - h * .69); g.quadraticCurveTo(x - h * .14, y - h * .55, x - h * .11, y - h * .42); g.stroke();
    g.fillStyle = '#120e14'; g.beginPath(); g.arc(x, y - h * .86, h * .095, 0, 6.283); g.fill(); g.beginPath(); g.moveTo(x - h * .09, y - h * .90); g.bezierCurveTo(x - h * .15 - sw * 2, y - h * .78, x - h * .13 - sw * 5, y - h * .62, x - h * .09 - sw * 6, y - h * .55); g.quadraticCurveTo(x, y - h * .60, x + h * .07, y - h * .60); g.quadraticCurveTo(x + h * .11, y - h * .76, x + h * .09, y - h * .88); g.fill();
    if (on > .02) { g.save(); g.clip(body); const k = g.createRadialGradient(lx, ly, 0, lx, ly, h * .62); k.addColorStop(0, `rgba(255,170,80,${.75 * on})`); k.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = k; g.fillRect(x - h, y - h, h * 2, h); g.restore(); g.strokeStyle = `rgba(255,190,110,${.55 * on})`; g.lineWidth = h * .014; g.beginPath(); g.arc(x, y - h * .86, h * .093, -1.0, .9); g.stroke(); }
    g.globalAlpha = 1; lantern(lx, ly, h * .15, on * a); return [lx, ly];
  }
  function pier(x1, y) { const x0 = -30, h = H * .016; for (let x = x1 - H * .03, i = 0; x > x0; x -= H * .085, i++) { g.fillStyle = '#0b090d'; g.fillRect(x, y - (i % 2 ? 0 : H * .03), H * .013, H * .13); } g.fillStyle = '#17131a'; g.fillRect(x0, y, x1 - x0, h); g.fillStyle = '#2a2430'; g.fillRect(x0, y, x1 - x0, h * .22); g.strokeStyle = '#0b090d'; g.lineWidth = 1; g.beginPath(); for (let x = x1; x > x0; x -= H * .022) { g.moveTo(x, y); g.lineTo(x, y + h); } g.stroke(); }
  const shine = (x, y, on) => { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 9; i++) { const yy = y + H * (.035 + i * .011), w = H * (.012 + .004 * i) * (1 + .4 * Math.sin(T * 3 + i * 2)); g.globalAlpha = .34 * on * (1 - i / 10); g.drawImage(sprites.fire, x - w * 1.6 + Math.sin(T * 2 + i) * H * .004, yy, w * 3.2, H * .012); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; };
  const crate = (x, y, s, a) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = '#3d3a2c'; g.fillRect(-s, -s * .72, s * 2, s * 1.44); g.strokeStyle = '#1d1f1a'; g.lineWidth = s * .14; g.strokeRect(-s, -s * .72, s * 2, s * 1.44); g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); g.fillStyle = '#a9b8a4'; g.fillRect(-s * .12, -s * .45, s * .24, s * .9); g.fillRect(-s * .4, -s * .14, s * .8, s * .28); g.restore(); };
  const plank = (x, y, w, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.fillRect(-w, -w * .09, w * 2, w * .18); g.fillStyle = 'rgba(255,220,180,.18)'; g.fillRect(-w, -w * .09, w * 2, w * .05); g.restore(); };
  const face = {}; function portrait(n) { // a portrait that melts into the dark at its edges
    const i = pic(n + '.jpg'); if (!has(i)) return null; if (!face[n]) { const c = document.createElement('canvas'); c.width = 360; c.height = 480; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 360, 480); x.globalCompositeOperation = 'destination-in'; x.setTransform(1, 0, 0, 1.3, 0, 0); const k = x.createRadialGradient(180, 165, 50, 180, 165, 180); k.addColorStop(0, '#000'); k.addColorStop(.62, 'rgba(0,0,0,.9)'); k.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = k; x.fillRect(0, 0, 360, 480); face[n] = c; } return face[n];
  }
  function props(t) {
    if (scene === 'luna' || scene === 'dark') {
      const dark = scene === 'dark', y = Y(v.wl + .045), x = X(-.035 * Math.min(A, 1.4)), on = dark ? (t < 5 ? 1 - .35 * Math.abs(Math.sin(t * 7)) * ss(2, 5, t) : cl(1 - (t - 5) / 1.2) * (.6 + .4 * Math.sin(t * 31))) : ss(.6, 1.8, t), here = dark ? 1 - ss(8, 11, t) : 1;
      pier(X(.115 * Math.min(A, 1.4)) + H * .02, y); shine(x + H * .08, y, Math.max(0, on)); if (here > .01) girl(x, y, H * .225, Math.max(0, on), here, 1); if (dark && t > 8) { g.globalAlpha = ss(8, 10.5, t); lantern(x + H * .075, y - H * .017, H * .034, 0); g.globalAlpha = 1; }
    } else if (scene === 'hold') {
      g.fillStyle = '#080503'; g.fillRect(0, 0, W, H); const who = ['stowaway', 'forger', 'smuggler', 'saboteur'], wide = A > 1, top = H * (wide ? .06 : .09), hh = H * (wide ? .60 : .27), ww = hh * .75, zoom = 1 + .05 * ss(0, 14, t), fl = .82 + .10 * Math.sin(T * 9) + .08 * Math.sin(T * 17.3), cy = wide ? top + hh * .5 : top + hh;
      g.save(); g.translate(W / 2, cy); g.scale(zoom, zoom); g.translate(-W / 2, -cy);
      who.forEach((n, i) => { const c = portrait(n), a = ss(.8 + i * 1.7, 2.6 + i * 1.7, t) * fl; if (!c || a <= 0) return; const x = wide ? W / 2 + (i - 1.5) * ww * .86 : W / 2 + (i % 2 ? .5 : -.5) * Math.min(ww * .92, W * .46), y = wide ? top : top + (i >> 1) * hh * .94; g.globalAlpha = cl(a); const w = wide ? ww : Math.min(ww, W * .54); g.drawImage(c, x - w / 2, y, w, w / .75); });
      g.globalAlpha = 1; lamp(W / 2, cy + (wide ? hh * .42 : 0), H * .030, 2, .9 + .1 * fl); if (t > 10.5) { const f = ss(10.5, 11, t); lamp(W / 2 + H * .05, cy + (wide ? hh * .42 : 0) - H * .012, H * .016 * (1 + .3 * Math.sin(T * 30)), 5, f); } g.restore();
    } else if (scene === 'down') {
      for (let i = 0; i < 7; i++) { const x = X(Math.sin(i * 2.4 + 1) * .42 * Math.min(A, 1.2) + .015 * Math.sin(T * .6 + i)), y = Y(v.cy + .46 - (((t + i * 3.1) * .055 + i * .13) % 1.15)); g.globalAlpha = .82; crate(x, y, H * (.016 + (i % 3) * .005), T * .22 * (i % 2 ? 1 : -1) + i); }
      g.globalAlpha = 1; const lx = X(.02 + .03 * Math.sin(T * .7)), ly = Y(v.cy + .34 - .030 * t), on = 1 - ss(7, 12.5, t); g.save(); g.translate(lx, ly); g.rotate(.35 * Math.sin(T * .9)); lantern(0, 0, H * .050, on); g.restore();
      const hx = X(-.07 + .03 * Math.sin(T * .55 + 2)), hy = Y(v.cy + .40 - .024 * t), s = H * .036; g.save(); g.translate(hx, hy); g.rotate(-.3 + .25 * Math.sin(T * .8)); g.fillStyle = '#10181c'; g.beginPath(); g.moveTo(-s * 1.25, s * .28); g.quadraticCurveTo(-s * .8, -s * .55, 0, -s * .72); g.quadraticCurveTo(s * .8, -s * .55, s * 1.25, s * .28); g.quadraticCurveTo(0, -s * .08, -s * 1.25, s * .28); g.fill(); g.strokeStyle = '#b08a45'; g.lineWidth = s * .09; g.beginPath(); g.moveTo(-s * 1.2, s * .24); g.quadraticCurveTo(0, -s * .14, s * 1.2, s * .24); g.stroke(); g.restore(); // the captain's hat
    } else if (scene === 'shore') {
      const w = x => v.wl + .008 * Math.sin(x * 14 + T * 1.3); [[-.16, .03, '#5a361c'], [.15, .024, '#3a2212'], [.10, .017, '#7d5230'], [-.09, .014, '#d9c79f'], [.19, .016, '#5a361c']].forEach(([x, s, c], i) => { x = x * Math.min(A, 1.3) / .46 * .46 * 1.1 + .01 * Math.sin(T * .3 + i); plank(X(x), Y(w(x) - .02 - (i % 3) * .018), H * s, .12 * Math.sin(T * 1.1 + i), c); });
      const bx = lerp(-.05, .02, ss(0, 14, t)), x = X(bx), y = Y(w(bx) + .004), s = H * .125, a = .05 * Math.sin(T * 1.1); g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = '#241a1c'; g.beginPath(); g.moveTo(-s * .20, -s * .10); g.bezierCurveTo(-s * .22, -s * .48, -s * .04, -s * .58, s * .07, -s * .44); g.quadraticCurveTo(s * .20, -s * .25, s * .24, -s * .08); g.closePath(); g.fill(); g.beginPath(); g.arc(s * .12, -s * .47, s * .105, 0, 6.283); g.fill(); g.beginPath(); g.arc(s * .03, -s * .57, s * .06, 0, 6.283); g.fill(); g.strokeStyle = 'rgba(255,190,150,.55)'; g.lineWidth = s * .018; g.beginPath(); g.moveTo(-s * .19, -s * .22); g.bezierCurveTo(-s * .18, -s * .46, -s * .06, -s * .55, s * .02, -s * .50); g.stroke(); // the Navigator, folded over
      g.fillStyle = '#4a2c18'; g.beginPath(); g.moveTo(-s * .86, -s * .24); g.quadraticCurveTo(0, -s * .02, s * .86, -s * .24); g.quadraticCurveTo(s * .62, s * .20, 0, s * .20); g.quadraticCurveTo(-s * .62, s * .20, -s * .86, -s * .24); g.fill(); g.strokeStyle = '#8a5a34'; g.lineWidth = s * .035; g.beginPath(); g.moveTo(-s * .86, -s * .24); g.quadraticCurveTo(0, -s * .02, s * .86, -s * .24); g.stroke(); g.strokeStyle = 'rgba(20,10,5,.5)'; g.lineWidth = s * .014; g.beginPath(); g.moveTo(-s * .74, -s * .08); g.quadraticCurveTo(0, s * .11, s * .74, -s * .08); g.stroke(); g.restore();
      for (let i = 0; i < 12; i++) { g.globalAlpha = .20; const q = (i - 5.5) / 6; g.drawImage(sprites.mist, x + q * s * .9 - s * .08, y + s * (.10 - .05 * q * q) + Math.sin(T * 2 + i) * 1.5, s * .17, s * .06); } g.globalAlpha = 1;
    } else if (scene === 'fleet') {
      const im = pics.ship; if (!has(im)) return; const m = Math.min(A, 1.7) / .46, tw = A < 1 ? 1 : 1.25;
      (A < 1 ? [[-.17, .062, .105], [.155, .060, .115], [-.01, .048, .150], [.118, .004, .215], [-.090, -.030, .285]] : [[-.15, .050, .15], [.17, .050, .15], [.01, .030, .20], [.12, .000, .26], [-.11, -.012, .33]]).forEach(([x, up, h], i) => { h *= tw; const y0 = v.wl + up + .006 * Math.sin(T * 1.05 + i * 1.7), xx = x * m * (A < 1 ? 1 : .86) + (A < 1 ? -.045 + .055 * out((t + .6) / 13) : -.10 + .17 * out((t + .6) / 13)), sz = h * H, sw = sz * .853, a = .018 * Math.sin(T * .8 + i * 2), far = 1 - i / 5; g.save(); g.translate(X(xx), Y(y0)); g.rotate(a); g.globalAlpha = 1 - .28 * far; g.drawImage(im, -sw / 2, -sz * .90, sw, sz); g.restore(); g.globalAlpha = 1; lamp(X(xx) + a * sz * .5, Y(y0 + h * .56), sz * .030, i, .95);
        for (let j = 0; j < 10; j++) { g.globalAlpha = .20 + .14 * (1 - far); const q = (j - 4.5) / 5; g.drawImage(sprites.mist, X(xx) + q * sw * .40 - sz * .06, Y(y0) - sz * .004 + Math.sin(T * 2.2 + j + i) * sz * .006, sz * .12, sz * .035); } g.globalAlpha = 1; });
    } else if (scene === 'eve') { const [x, y] = pt(0, .47, .52); lamp(X(x), Y(y), H * .020, 3, 1); const [x2, y2] = pt(1, .62, .20); lamp(X(x2), Y(y2), H * .011, 6, .8); shine(X(x), Y(v.wl) - H * .03, .8); if (t > 5) { const [x3, y3] = pt(0, .36, .17); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .75 * ss(5, 7, t) * (.7 + .3 * Math.sin(T * 13)); g.drawImage(sprites.rose, X(x3) - H * .022, Y(y3) - H * .022, H * .044, H * .044); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; } }
  }

  function act(t, dt, plan) { // one mission: the crossing, then the outcome
    const bad = plan.ok ? 0 : plan.here ? 3 : (plan.before || 0) + 1, pre = bad === 3 && !plan.here ? 1.5 : 0, TO = plan.out + pre, u = t - TO, win = plan.ok; const go = plan.here ? 1 : out(t / (plan.out + .3));
    v.warm = 0; v.storm = u < 0 ? lerp(.40, .66, ss(0, TO, t)) : bad && bad < 3 ? lerp(.66, bad === 1 ? .62 : .95, ss(0, 1, u)) : win ? lerp(.66, 0, ss(0, 1.7, u)) : lerp(.66, 1, ss(0, .5, u)); if (win) v.warm = ss(.2, 2.2, u);
    base(T); v.hurt = plan.before || 0; const x0 = -A / 2 - .5 * v.S; let x = lerp(x0, 0, go) + (win && u > 0 ? (plan.last ? .035 * u : .030 * u + .012 * u * u) * Math.min(A, 1) : 0);
    if (u < 0) { v.A = v.B = pose(x, 0, .02); wake(dt, 1.3); limp(dt); if (R() < dt * .5) { v.flash = .5; sfx('thunder', .3); } once('creak', t, .5, () => sfx('creak', .5)); once('sea', t, 0, () => sfx('swoosh', .4)); v.cy = -.02;
      if (t > plan.out) { const f = t - plan.out, at = (a, b) => pt(a < .5 ? 0 : 1, a, b); shake = Math.max(shake, .25 + .5 * f / pre); fireOn(dt, 30 + 60 * f); // the powder catches fire
        [[.05, .335, .15, .5], [.45, .57, .5, .55], [.78, .565, .15, .7], [1.02, .31, .6, .7], [1.22, .45, .14, .9], [1.36, .6, .35, .8]].forEach(([w, a, b, p], i) => once('pop' + i, f, w, () => { blast(...at(a, b), p); sfx(i % 2 ? 'cannon' : 'crack', .7 + .05 * i); })); }
      return; }
    if (bad === 1 || bad === 2) { // hit, but still afloat: she takes the damage and limps on
      const hits = bad === 1 ? [[.3, .335, .15, 1.3]] : [[.25, .565, .16, 1.3], [.8, .31, .72, 1], [1.3, .58, .71, 1.7]], big = bad === 1 ? .15 : .24, last = hits[hits.length - 1][0];
      v.hurt = bad === 1 ? (u > .3 ? 1 : 0) : 1 + (u > .25 ? .30 : 0) + (u > .8 ? .35 : 0) + (u > last ? .35 : 0);
      const k = Math.max(0, u - .3), kick = u > .3 ? -big * Math.exp(-k * .95) * Math.sin(k * 4.2 + .5) : 0; v.A = v.B = pose(x + .016 * Math.max(0, u - 2) * Math.min(A, 1), u > .3 ? -.035 * bad * Math.exp(-k * 1.3) * Math.sin(k * 3) : 0, kick); v.cy = -.02;
      hits.forEach(([w, a, b, p], i) => once('h' + i, u, w, () => { const [bx, by] = pt(a < .5 ? 0 : 1, a, b); blast(bx, by, p); sfx('boom', .55 + .2 * bad); sfx('crack', .8); if (b < .3) { splash(bx, 1.1); } }));
      if (bad === 2) { once('z', u, last - .12, () => { bolt(.08 * v.S, .62, v.wl + .72 * v.S); sfx('thunder', .8); }); once('mast', u, last, () => { const [mx, my] = pt(1, .585, .84); add({ k: 'mast', add: 0, x: mx, y: my, vx: .13, vy: .10, g: .42, r: v.S, l: 2.6, rot: v.A[2] * -1, vr: .95, a: 1 }); sfx('creak', 1); }); once('ms', u, last + 1.55, () => { splash(.30 * v.S + .1, 1.7); sfx('splash', .9); }); once('z2', u, 3.6, () => { bolt(-.3 * A, .62, v.hz + .02); sfx('thunder', .45); }); }
      else once('sp', u, .9, () => { splash(pt(1, .8, .1)[0], 1); sfx('splash', .6); });
      once('cr2', u, last + .9, () => sfx('creak', .8)); limp(dt); wake(dt, 1); return;
    }
    if (win) {
      const lift = Math.sin(cl(u / 1.5) * Math.PI) * .05; v.A = v.B = pose(x, lift * .25, lift * .7); v.port = plan.last ? ss(.4, 4.5, u) : 0; wake(dt, plan.last ? 2.2 : 3); limp(dt); v.cx = (plan.last ? .012 : .020) * u * Math.min(A, 1);
      once('w0', u, 0, () => { sfx('bell', .8); v.flash = .35; }); once('gu', u, .9, () => { gulls(); gulls(); sfx('gulls', .7); }); once('sp', u, .55, () => { splash(pt(1, .82, .1)[0], .9); sfx('splash', .5); });
      if (plan.last) [[1.0, -.25, .30, 'gold'], [1.55, .27, .36, 'rose'], [2.1, 0, .40, 'gold'], [2.75, -.33, .37, 'blue'], [3.2, .34, .27, 'gold'], [3.8, -.08, .33, 'rose'], [4.3, .2, .40, 'gold'], [4.9, -.28, .28, 'gold']].forEach(([at, fx, fy, k], i) => once('f' + i, u, at, () => { firework(fx * Math.min(A, 1.5), fy, k); sfx('cannon', .5); }));
      if (u > .3 && u < 5) for (let i = 0; i < dt * (plan.last ? 34 : 9) + R() - .5; i++) add({ k: 'gold', x: R(-.5, .5) * A, y: .55, vx: R(-.03, .03), vy: -R(.09, .2), r: R(.003, .008), l: 5, tw: 1, a: .9 });
      return;
    }
    // failure: lightning, blast, she breaks in two, burns, goes under, and the camera follows her down
    once('b0', u, 0, () => { bolt(.06 * v.S, .62, v.wl + .78 * v.S); sfx('thunder', .9); shake = .7; }); once('b1', u, .16, () => { v.flash = 1; });
    once('bm', u, .34, () => { const [bx, by] = [x, v.wl + .12 * v.S]; sfx('boom', 1); sfx('crack', .9); shake = 1.6; v.flash = 1.4; burst(bx, by, 60, { s0: .05, s1: .75, d: 3.2, r: .040, gr: -.02, l: .8, wy: .14, a: .8 }); burst(bx, by, 12, { k: 'hot', s1: .22, d: 3, r: .06, l: .42, a: .7 }); burst(bx, by, 90, { k: 'hot', st: 1, s0: .2, s1: 1.25, d: 1.1, g: .45, r: .0036, l: 1.7 }); burst(bx, by + .06, 16, { k: 'smoke', add: 0, s1: .26, d: 1.3, r: .035, gr: .055, l: 2.0, wy: .20, a: .34 }); for (let i = 0; i < 44; i++) add({ k: 'plank', add: 0, x: bx + R(-.06, .06), y: by + R(-.02, .1), vx: R(-.62, .62), vy: R(.25, 1.05), g: 1.15, r: R(.008, .030), l: 3.4, rot: R(6), vr: R(-12, 12), c: ['#2a170c', '#5a361c', '#7d5230', '#d9c79f'][R(4) | 0] }); splash(bx - .06, 1.3); splash(bx + .08, 1.3);
      if (pre) { blast(bx, by + .1 * v.S, 3.4); v.flash = 1.75; shake = 2.6; sfx('cannon', 1); sfx('deep', .8); add({ k: 'ring', x: bx, y: by + .05, r: .04, gr: 1.5, l: .75, a: .95 }); burst(bx, by + .1, 26, { k: 'smoke', add: 0, s1: .34, d: 1.1, r: .05, gr: .075, l: 3.4, wy: .30, a: .36 }); burst(bx, by + .05, 46, { k: 'fire', st: 1, s0: .4, s1: 1.5, d: .8, g: .7, r: .006, l: 2.4 }); } });
    if (pre) [[.62, -.22, .20], [.95, .24, .26], [1.35, .02, .34], [1.8, -.12, .14]].forEach(([w, a, b], i) => once('bb' + i, u, w, () => { blast(x + a * v.S, v.wl + b * v.S, 1.5 - .2 * i); sfx(i % 2 ? 'boom' : 'cannon', .7); }));
    once('t2', u, 1.5, () => { bolt(-.3 * A, .62, v.hz + .02); sfx('thunder', .5); }); once('cr', u, 1.25, () => { sfx('crack', .7); splash(x - .2 * v.S, 1); splash(x + .2 * v.S, 1); sfx('splash', .7); });
    const s = cl(u - .34, 0, 99); v.split = s > 0 ? 1 : 0; v.burn = pre ? .62 * out(s / 3) : .56 * out(s / 5.2); const fly = pre ? Math.sin(cl(s / 1.1) * Math.PI) * .15 : 0, wide = pre ? .13 * out(s / 1) : 0;
    const sink = inn((s - .5) / 4.6), k = v.S; const deep = Math.max(0, s - 4.4) * .055;
    if (s > 0) {
      v.A = [x - k * (wide + .05 * out(s / 1.2) + .07 * ss(1, 5, s)), v.wl + v.bob * (1 - sink) - k * (.05 * out(s / .7) + 1.02 * sink) - deep + k * fly, v.roll * (1 - sink) - .20 * out(s / .9) - .62 * ss(.7, 4.6, s) - .03 * Math.sin(s * 2), k];
      v.B = [x + k * (wide + .06 * out(s / 1.2) + .09 * ss(1, 5, s)), v.wl + v.bob * (1 - sink) - k * (.04 * out(s / .7) + .86 * inn((s - .8) / 4.8)) - deep * .8 + k * fly * .8, v.roll * (1 - sink) + .24 * out(s / .9) + .74 * ss(.7, 4.8, s) + .03 * Math.sin(s * 1.7), k];
    } else v.A = v.B = pose(x);
    if (s > 0 && s < 4) fireOn(dt, 70 * (1 - s / 4.2)); if (s > .6 && s < 3.6 && R() < dt * 9) splash(x + R(-.3, .3) * k, R(.3, .7));
    const dive = ss(2.7, 4.6, s); v.cy = -dive * (k * .86 + .10); v.lens = lerp(-.62 + v.cy, v.wl, ss(2.6, 3.7, s)); once('dp', s, 2.9, () => { sfx('splash', .8); sfx('deep', .9); });
    if (s > 2.9) for (let i = 0; i < dt * 60 + R() - .5; i++) { const sd = R() < .5 ? 0 : 1, [bx, by] = pt(sd, R(.2, .8), R(.05, .6)); if (by < v.wl - .02) add({ k: 'bub', add: 0, x: bx, y: by, vx: R(-.02, .02), vy: R(.08, .24), g: -.05, r: R(.0025, .010), l: R(1, 2.6), ph: R(6) }); }
    v.dim = .55 * ss(6.2, 7.6, u);
  }

  function draw() {
    if (ready) {
      gl.uniform2f(U.uR, glc.width, glc.height); gl.uniform2f(U.uCam, v.cx, v.cy); for (const [n, x] of [['uT', T % 600], ['uStorm', v.storm], ['uWarm', v.warm], ['uFlash', v.flash], ['uLens', v.lens], ['uHz', v.hz], ['uWL', v.wl], ['uSplit', v.split], ['uBurn', v.burn], ['uPort', v.port], ['uDim', v.dim], ['uSun', v.sun], ['uNight', v.night], ['uLit', v.lit], ['uHurt', v.hurt || 0]]) gl.uniform1f(U[n], x); gl.uniform4fv(U.uA, v.A); gl.uniform4fv(U.uB, v.B); gl.uniform1i(U.uTex, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    g.clearRect(0, 0, W, H); const under = v.lens > v.wl - .02;
    if (v.storm > .5 && v.lens < -1.2) { g.strokeStyle = `rgba(200,212,230,${.05 + .22 * (v.storm - .5) + v.flash * .1})`; g.lineWidth = Math.max(1, H * .0013); g.beginPath(); const n = 90 * Math.min(1.6, A + .5); for (let i = 0; i < n; i++) { const s = 1 + (i % 3) * .35, fx = ((i * .6180339 + T * .11 * s) % 1.2 - .1) * W, fy = ((i * .7548776 + T * (1.7 * s)) % 1.15 - .1) * H, l = H * .045 * s; g.moveTo(fx, fy); g.lineTo(fx - l * .2, fy + l); } g.stroke(); }
    if (mode === 'tale') { g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; props(T - t0); }
    const clip = v.lens > -1.2 ? Y(v.lens) : 1e9;
    for (const pass of [0, 1]) for (const p of parts) {
      if ((p.add ? 1 : 0) !== pass) continue; const x = X(p.x), y = Y(p.y), r = Math.max(0, p.r) * H, f = p.age / p.l; if (x < -99 || x > W + 99 || y < -150 || y > H + 99) continue; if (p.k !== 'bub' && p.k !== 'plank' && y > clip) continue;
      let a = p.a * (f < .1 ? f * 10 : 1 - Math.max(0, (f - .45) / .55)); if (p.tw) a *= .55 + .45 * Math.sin(p.age * 26 + p.x * 90); if (a <= 0) continue; g.globalAlpha = cl(a);
      if (p.k === 'plank') { g.globalCompositeOperation = 'source-over'; g.save(); g.translate(x, y); g.rotate(p.rot); g.fillStyle = p.c; g.fillRect(-r, -r * .2, r * 2, r * .4); g.restore(); }
      else if (p.k === 'mast') { if (!has(pics.ship)) continue; const i = pics.ship, k = p.r * H, iw = i.naturalWidth, ih = i.naturalHeight; g.globalCompositeOperation = 'source-over'; g.globalAlpha = cl((v.wl - p.y > -.02 ? 0 : 1) * cl((p.l - p.age) * 4)); g.save(); g.translate(x, y); g.rotate(p.rot); g.filter = 'none'; g.drawImage(i, .455 * iw, .03 * ih, .255 * iw, .265 * ih, -.1275 * .853 * k, -.1325 * k, .255 * .853 * k, .265 * k); g.restore(); }
      else if (p.k === 'ring') { g.globalCompositeOperation = 'lighter'; g.strokeStyle = '#ffd9a0'; g.globalAlpha = cl(p.a * (1 - f)); g.lineWidth = Math.max(1, H * .02 * (1 - f)); g.beginPath(); g.ellipse(x, y, r, r * .42, 0, 0, 6.283); g.stroke(); }
      else if (p.k === 'gull') { g.globalCompositeOperation = 'source-over'; g.strokeStyle = '#3b3a42'; g.lineWidth = Math.max(1.2, r * .16); const w = Math.sin(p.age * 7 + p.ph) * .5; g.beginPath(); g.moveTo(x - r, y - r * w); g.quadraticCurveTo(x - r * .4, y - r * .35 - r * w * .3, x, y); g.quadraticCurveTo(x + r * .4, y - r * .35 - r * w * .3, x + r, y - r * w); g.stroke(); }
      else if (p.k === 'drop') { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#e9f1f2'; const ln = r * (1 + Math.min(4, Math.abs(p.vy) * 4)); g.beginPath(); g.ellipse(x, y, r * .8, ln, Math.atan2(p.vx, p.vy), 0, 6.283); g.fill(); }
      else if (p.st) { g.globalCompositeOperation = 'lighter'; const tl = .055; g.strokeStyle = STREAK[p.k]; g.lineWidth = Math.max(1, r * 1.1 * (1 - f * .6)); g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(X(p.x - p.vx * tl), Y(p.y - p.vy * tl)); g.stroke(); const z = r * 2.6; g.drawImage(sprites[p.k], x - z, y - z, z * 2, z * 2); }
      else if (p.k === 'bub') { if (y < clip + 2) continue; g.globalCompositeOperation = 'source-over'; const bx = x + Math.sin(p.age * 5 + p.ph) * r; g.strokeStyle = 'rgba(200,240,240,.8)'; g.lineWidth = Math.max(.7, r * .22); g.beginPath(); g.arc(bx, y, r, 0, 6.283); g.stroke(); g.fillStyle = 'rgba(220,250,250,.8)'; g.fillRect(bx - r * .45, y - r * .45, r * .3, r * .3); }
      else { g.globalCompositeOperation = p.add ? 'lighter' : 'source-over'; const z = r * (p.k === 'smoke' || p.k === 'mist' ? 1.6 : 2.1); g.drawImage(sprites[p.k], x - z, y - z, z * 2, z * 2); }
    }
    g.globalCompositeOperation = 'lighter';
    for (const b of bolts) { const a = cl(b.l / .42) * (.6 + .4 * Math.sin(b.l * 90)); for (const [w, c] of [[.030, `rgba(110,140,255,${.16 * a})`], [.010, `rgba(180,205,255,${.45 * a})`], [.0032, `rgba(255,255,255,${a})`]]) { g.globalAlpha = 1; g.strokeStyle = c; g.lineJoin = 'round'; for (const [i, l] of [b.p, ...b.br].entries()) { g.lineWidth = w * H * (i ? .45 : 1); g.beginPath(); l.forEach(([x, y], j) => j ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.stroke(); } } }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (v.flash > .9) { g.fillStyle = `rgba(255,250,240,${cl((v.flash - .9) * .9)})`; g.fillRect(0, 0, W, H); }
  }
  function advance(dt) { T += dt; step(T - t0, dt); draw(); if (plan && !plan.told && T - t0 >= plan.out + plan.tail) { plan.told = 1; plan.done(); } }
  function frame(now) {
    if (!running) return; raf = requestAnimationFrame(frame); if (hold) { last = now; return; } let dt = (now - last) / 1000; if (fps30 && dt < .030) return; last = now; const real = dt; dt = Math.min(dt, .6); while (dt > .05) { T += .05; dt -= .05; step(T - t0, .05); } // a slow phone skips pictures, not story
    advance(dt); if (ready && !document.hidden) { slow = lerp(slow, real, .08); if (slow > (fps30 ? .048 : .030) && q * Math.min(devicePixelRatio || 1, 2) > .66 && T - t0 > 1) { q *= .82; slow = .02; size(); } }
  }
  function start(m) { hold = false; mode = m; t0 = T; fired = {}; parts = []; bolts = []; shake = 0; v.flash = 0; v.storm = 0; if (!running) { running = true; last = performance.now(); slow = .016; if (!window.SEA_FILM) raf = requestAnimationFrame(frame); } size(); }
  return {
    init, onSfx: f => { sfx = f; },
    ambient(m, hurt = 0) { scars = Math.min(2, hurt); if (mode === m && running && !plan) return; plan = null; fps30 = true; start(m); if (reduced.matches) { advance(.016); setTimeout(() => { if (mode === m) { advance(.016); running = false; } }, 900); } },
    // plays one mission; resolves when the last picture is reached
    mission(ok, outAt, { before = 0, last = false } = {}) { return new Promise(done => { fps30 = false; before = Math.min(2, before); plan = { ok, before, last, out: outAt, tail: ok ? (last ? 6.2 : 5.4) : [5.8, 6.8, 9.3][before], done }; start('act'); }); },
    tale(n) { plan = null; fps30 = false; scene = n; start('tale'); if (n === 'hold' || n === 'down') ['stowaway', 'forger', 'smuggler', 'saboteur'].forEach(x => pic(x + '.jpg')); },
    pause(on) { hold = on; },
    stop() { running = false; cancelAnimationFrame(raf); plan = null; parts = []; },
    get reduced() { return reduced.matches; }, get usable() { return !dead; }, get ready() { return ready; }, advance, size
  };
})();
