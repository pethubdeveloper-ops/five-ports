'use strict';
/* The sea. One WebGL painting (sky, water, the ship and its two broken halves, underwater) with a 2D layer of
   sparks, rain, splashes and fireworks on top. World units: 1 = screen height, (0,0) = screen centre, y up. */
const Sea = (() => {
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `
precision highp float;
uniform vec2 uR,uCam; uniform float uT,uStorm,uWarm,uFlash,uLens,uHz,uWL,uSplit,uBurn,uPort,uDim,uSun;
uniform vec4 uA,uB; uniform sampler2D uTex;
const float ASP=.853;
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
  vec2 g=vec2(p.x*46.,y*60.); vec2 gi=floor(g); float w=step(.70,h2(gi+3.))*step(y,ph*.55)*step(.006,y)*step(-.16,px); vec2 gf=fract(g)-.5; c+=w*uPort*vec3(1.,.66,.25)*smoothstep(.34,.10,length(gf))*(.75+.25*sin(uT*3.+gi.x*9.));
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
  return c;
}
vec2 toShip(vec2 p,vec4 P,vec2 piv){vec2 q=(p-P.xy)/P.w-piv; float c=cos(P.z),s=sin(P.z); q=vec2(c*q.x+s*q.y,-s*q.x+c*q.y)+piv; return vec2(q.x/ASP+.5,q.y+.10);}
vec4 half_(vec2 u,float side,float wet){
  if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) return vec4(0.);
  vec4 t=texture2D(uTex,vec2(u.x,1.-u.y));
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
vec3 lightShip(vec3 c,vec2 p){vec3 l=mix(vec3(1.02,.98,.93)+uWarm*vec3(.16,.07,-.05),vec3(.56,.55,.66),uStorm); l+=uFlash*vec3(.9,1.,1.25); l+=uStorm*vec3(.42,.12,.04)*smoothstep(.40,-.1,p.y-uHz); return c*l;}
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
    float near=exp(-abs(p.y-W)*150.)*smoothstep(hw*1.12,hw*.7,abs(p.x-bx))*step(uSplit,.5); c=mix(c,vec3(.93,.94,.92)*mix(1.,.55,uStorm)+uFlash*.4,near*(.45+.5*n2(vec2(p.x*60.-uT*5.,uT*3.))));
    for(int i=0;i<2;i++){ float k=float(i), a=mix(.007,.032,uStorm)*(1.+k*.7), y0=uWL-.105-.15*k; float cx=p.x*(5.4-1.6*k)+uT*(1.-.25*k)*(1.+uStorm)+k*2.4; float cr=y0+a*sin(cx)+a*.5*sin(cx*2.3+1.7)+a*.7*(n2(vec2(cx*1.4,uT*.35+k*9.))-.5); 
      float dd=cr-p.y; if(dd>0.){ float str=.65*fb3(vec2(p.x*5.+uT*.35+k*5.,dd*62.-uT*.5))+.35*n2(vec2(p.x*24.-uT*.8,dd*170.)); vec3 wc=mix(mix(vec3(.07,.27,.33),vec3(.03,.14,.20),smoothstep(0.,.18,dd)),mix(vec3(.10,.14,.18),vec3(.026,.045,.066),smoothstep(0.,.16,dd)),uStorm); wc+=grad(.12)*.30*smoothstep(.30,.72,str)*(1.-uStorm*.35); wc+=(1.-uStorm)*vec3(1.,.72,.40)*.55*(.5+.6*uWarm)*exp(-abs(p.x-uSun)*4.2)*smoothstep(.46,.66,str); wc+=uFlash*.18;
        float fm=exp(-dd*mix(190.,85.,uStorm))*(.35+.75*n2(vec2(p.x*40.+uT*2.,uT*2.+k))); wc=mix(wc,vec3(.90,.93,.92)*mix(.9,.62,uStorm),clamp(fm*mix(.35,.95,uStorm),0.,1.)); c=mix(c,wc,smoothstep(0.,.004,dd)*(i==0?.80:.93)); } }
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
  let mode = 'calm', t0 = 0, plan = null, parts = [], bolts = [], shake = 0, fired = {}, sfx = () => {};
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
      for (const n of ['uR', 'uCam', 'uT', 'uStorm', 'uWarm', 'uFlash', 'uLens', 'uHz', 'uWL', 'uSplit', 'uBurn', 'uPort', 'uDim', 'uSun', 'uA', 'uB', 'uTex']) U[n] = gl.getUniformLocation(pr, n);
    } catch (e) { console.warn('Sea painting is off:', e.message); fail(); return; }
    glc.addEventListener('webglcontextlost', e => { e.preventDefault(); fail(); });
    const im = new Image(); im.onload = () => { if (dead) return; const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); ready = true; host.classList.add('on'); }; im.src = 'art/shipcut.webp';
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
    const S = Math.min(A < 1 ? 1.06 * A : .70, .70); v.S = S; v.hz = A < 1 ? -.035 : -.06; v.wl = A < 1 ? -.13 : -.19; v.cx = v.cy = 0; v.lens = -9; v.split = 0; v.burn = 0; v.port = 0; v.dim = 0; v.sun = A < 1 ? -.13 : -.42;
    const am = lerp(.018, .085, v.storm); v.bob = Math.sin(t * 1.05) * lerp(.006, .02, v.storm); v.roll = Math.sin(t * .83 + 1) * am + Math.sin(t * 1.9) * am * .25;
  }
  const pose = (x, y = 0, a = 0) => [x, v.wl + v.bob + y, v.roll + a, v.S];

  function step(t, dt) { // t = seconds in this scene
    v.flash = Math.max(0, (v.flash || 0) - dt * 4.2) ; shake = Math.max(0, shake - dt * 1.6);
    if (mode === 'calm') { v.storm = 0; v.warm = .25; base(T); v.A = v.B = pose(A < 1 ? .03 : .22 * Math.sin(T * .05)); if (R() < dt * .12) gulls(); wake(dt, .5); }
    else if (mode === 'loyal') { v.storm = 0; v.warm = 1; base(T); v.port = 1; v.A = v.B = pose(A < 1 ? -.02 : -.1); wake(dt, .4); if (R() < dt * 1.1) { firework(R(-.42, .42) * A, R(.14, .42), ['gold', 'rose', 'blue', 'gold'][R(4) | 0]); if (R() < .5) sfx('cannon', .25); } }
    else if (mode === 'spies') { v.storm = 1; v.warm = 0; base(T); v.split = 1; v.burn = .42 + .05 * Math.sin(T * .4); v.A = pose(-.05 * v.S, -.13 * v.S, -.34); v.B = pose(.07 * v.S, -.17 * v.S, .42); fireOn(dt, 26); if (R() < dt * .22) { bolt(R(-.4, .4) * A, .6, v.hz + .05); sfx('thunder', .4); } }
    else act(t, dt);
    if (shake > 0) { v.cx += Math.sin(T * 61) * .012 * shake; v.cy += Math.cos(T * 53) * .012 * shake; }
    for (const p of parts) { p.age += dt; p.vy -= p.g * dt; const k = Math.exp(-p.d * dt); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.gr * dt; if (p.rot !== undefined) p.rot += p.vr * dt; if (p.k === 'plank' && !p.wet && p.y < v.wl && p.vy < 0) { p.wet = 1; if (v.lens < v.wl - .1) { p.l = Math.min(p.l, p.age + .05); if (R() < .5) for (let i = 0; i < 5; i++) add({ k: 'mist', add: 0, x: p.x, y: v.wl, vx: R(-.08, .08), vy: R(.1, .3), g: 1.2, r: .005, l: .5, a: .7 }); } else { p.vx *= .2; p.vy = -.05; p.g = .02; p.l = p.age + 3; } } }
    parts = parts.filter(p => p.age < p.l && !((p.k === 'drop' || p.k === 'mist') && p.vy < 0 && p.y < v.wl - .025)); for (const b of bolts) b.l -= dt; bolts = bolts.filter(b => b.l > 0);
  }
  function gulls() { const s = R() < .5 ? -1 : 1, y = R(.2, .4), n = 2 + R(3) | 0; for (let i = 0; i < n; i++) add({ k: 'gull', add: 0, x: -s * (A / 2 + .05 + i * .05), y: y + R(-.04, .04), vx: s * R(.10, .15), vy: R(-.005, .012), r: R(.010, .017), l: 16, ph: R(6) }); }
  function wake(dt, k) { if (R() < dt * 48 * k) { const [x] = pt(1, .84, .1); add({ k: 'mist', add: 0, x: x + R(-.02, .02), y: v.wl + .004, vx: R(-.02, .10), vy: R(.03, .16) * (1 + v.storm), g: .7, r: R(.0015, .0045), gr: .012, l: R(.4, .8), a: .42 }); } }
  function fireOn(dt, rate) { for (let i = 0; i < rate * dt + R(); i++) { const s = R() < .5 ? 0 : 1, [x, y] = pt(s, s ? R(.52, .80) : R(.18, .5), R(.14, .62)); if (y < v.wl + .01) continue; const h = R() < .62; add(h ? { x, y, vx: R(-.03, .03), vy: R(.10, .26), r: R(.010, .026), gr: -.010, l: R(.35, .8), a: .62 } : { k: 'smoke', add: 0, x, y: y + .03, vx: R(-.02, .06), vy: R(.12, .24), r: R(.014, .03), gr: .035, l: R(1.0, 2.0), a: .20 }); if (R() < .5) add({ k: 'hot', x, y, vx: R(-.12, .12), vy: R(.2, .5), g: -.05, r: R(.003, .006), l: R(.6, 1.6), tw: 1 }); } }

  function act(t, dt) { // one mission: the crossing, then the outcome
    const TO = plan.out, u = t - TO, win = plan.ok; const go = out(t / (TO + .3));
    v.warm = 0; v.storm = u < 0 ? lerp(.40, .66, ss(0, TO, t)) : win ? lerp(.66, 0, ss(0, 1.7, u)) : lerp(.66, 1, ss(0, .5, u)); if (win) v.warm = ss(.2, 2.2, u);
    base(T); const x0 = -A / 2 - .5 * v.S; let x = lerp(x0, 0, go) + (win && u > 0 ? .035 * u * Math.min(A, 1) : 0);
    if (u < 0) { v.A = v.B = pose(x, 0, .02); wake(dt, 1.3); if (R() < dt * .5) { v.flash = .5; sfx('thunder', .3); } once('creak', t, .5, () => sfx('creak', .5)); once('sea', t, 0, () => sfx('swoosh', .4)); v.cy = -.02; return; }
    if (win) {
      const lift = Math.sin(cl(u / 1.5) * Math.PI) * .05; v.A = v.B = pose(x, lift * .25, lift * .7); v.port = ss(.4, 4.5, u); wake(dt, 2.2); v.cx = .012 * u * Math.min(A, 1);
      once('w0', u, 0, () => { sfx('bell', .8); v.flash = .35; }); once('gu', u, .9, () => { gulls(); gulls(); sfx('gulls', .7); }); once('sp', u, .55, () => { splash(pt(1, .82, .1)[0], .9); sfx('splash', .5); });
      [[1.0, -.25, .30, 'gold'], [1.55, .27, .36, 'rose'], [2.1, 0, .40, 'gold'], [2.75, -.33, .37, 'blue'], [3.2, .34, .27, 'gold'], [3.8, -.08, .33, 'rose'], [4.3, .2, .40, 'gold'], [4.9, -.28, .28, 'gold']].forEach(([at, fx, fy, k], i) => once('f' + i, u, at, () => { firework(fx * Math.min(A, 1.5), fy, k); sfx('cannon', .5); }));
      if (u > .3 && u < 5) for (let i = 0; i < dt * 34 + R() - .5; i++) add({ k: 'gold', x: R(-.5, .5) * A, y: .55, vx: R(-.03, .03), vy: -R(.09, .2), r: R(.003, .008), l: 5, tw: 1, a: .9 });
      return;
    }
    // failure: lightning, blast, she breaks in two, burns, goes under, and the camera follows her down
    once('b0', u, 0, () => { bolt(.06 * v.S, .62, v.wl + .78 * v.S); sfx('thunder', .9); shake = .7; }); once('b1', u, .16, () => { v.flash = 1; });
    once('bm', u, .34, () => { const [bx, by] = [x, v.wl + .12 * v.S]; sfx('boom', 1); sfx('crack', .9); shake = 1.6; v.flash = 1.4; burst(bx, by, 60, { s0: .05, s1: .75, d: 3.2, r: .040, gr: -.02, l: .8, wy: .14, a: .8 }); burst(bx, by, 12, { k: 'hot', s1: .22, d: 3, r: .06, l: .42, a: .7 }); burst(bx, by, 90, { k: 'hot', st: 1, s0: .2, s1: 1.25, d: 1.1, g: .45, r: .0036, l: 1.7 }); burst(bx, by + .06, 16, { k: 'smoke', add: 0, s1: .26, d: 1.3, r: .035, gr: .055, l: 2.0, wy: .20, a: .34 }); for (let i = 0; i < 44; i++) add({ k: 'plank', add: 0, x: bx + R(-.06, .06), y: by + R(-.02, .1), vx: R(-.62, .62), vy: R(.25, 1.05), g: 1.15, r: R(.008, .030), l: 3.4, rot: R(6), vr: R(-12, 12), c: ['#2a170c', '#5a361c', '#7d5230', '#d9c79f'][R(4) | 0] }); splash(bx - .06, 1.3); splash(bx + .08, 1.3); });
    once('t2', u, 1.5, () => { bolt(-.3 * A, .62, v.hz + .02); sfx('thunder', .5); }); once('cr', u, 1.25, () => { sfx('crack', .7); splash(x - .2 * v.S, 1); splash(x + .2 * v.S, 1); sfx('splash', .7); });
    const s = cl(u - .34, 0, 99); v.split = s > 0 ? 1 : 0; v.burn = .56 * out(s / 5.2);
    const sink = inn((s - .5) / 4.6), k = v.S; const deep = Math.max(0, s - 4.4) * .055;
    if (s > 0) {
      v.A = [x - k * (.05 * out(s / 1.2) + .07 * ss(1, 5, s)), v.wl + v.bob * (1 - sink) - k * (.05 * out(s / .7) + 1.02 * sink) - deep, v.roll * (1 - sink) - .20 * out(s / .9) - .62 * ss(.7, 4.6, s) - .03 * Math.sin(s * 2), k];
      v.B = [x + k * (.06 * out(s / 1.2) + .09 * ss(1, 5, s)), v.wl + v.bob * (1 - sink) - k * (.04 * out(s / .7) + .86 * inn((s - .8) / 4.8)) - deep * .8, v.roll * (1 - sink) + .24 * out(s / .9) + .74 * ss(.7, 4.8, s) + .03 * Math.sin(s * 1.7), k];
    } else v.A = v.B = pose(x);
    if (s > 0 && s < 4) fireOn(dt, 70 * (1 - s / 4.2)); if (s > .6 && s < 3.6 && R() < dt * 9) splash(x + R(-.3, .3) * k, R(.3, .7));
    const dive = ss(2.7, 4.6, s); v.cy = -dive * (k * .86 + .10); v.lens = lerp(-.62 + v.cy, v.wl, ss(2.6, 3.7, s)); once('dp', s, 2.9, () => { sfx('splash', .8); sfx('deep', .9); });
    if (s > 2.9) for (let i = 0; i < dt * 60 + R() - .5; i++) { const sd = R() < .5 ? 0 : 1, [bx, by] = pt(sd, R(.2, .8), R(.05, .6)); if (by < v.wl - .02) add({ k: 'bub', add: 0, x: bx, y: by, vx: R(-.02, .02), vy: R(.08, .24), g: -.05, r: R(.0025, .010), l: R(1, 2.6), ph: R(6) }); }
    v.dim = .55 * ss(6.2, 7.6, u);
  }

  function draw() {
    if (ready) {
      gl.uniform2f(U.uR, glc.width, glc.height); gl.uniform2f(U.uCam, v.cx, v.cy); for (const [n, x] of [['uT', T % 600], ['uStorm', v.storm], ['uWarm', v.warm], ['uFlash', v.flash], ['uLens', v.lens], ['uHz', v.hz], ['uWL', v.wl], ['uSplit', v.split], ['uBurn', v.burn], ['uPort', v.port], ['uDim', v.dim], ['uSun', v.sun]]) gl.uniform1f(U[n], x); gl.uniform4fv(U.uA, v.A); gl.uniform4fv(U.uB, v.B); gl.uniform1i(U.uTex, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    g.clearRect(0, 0, W, H); const under = v.lens > v.wl - .02;
    if (v.storm > .5 && v.lens < -1.2) { g.strokeStyle = `rgba(200,212,230,${.05 + .22 * (v.storm - .5) + v.flash * .1})`; g.lineWidth = Math.max(1, H * .0013); g.beginPath(); const n = 90 * Math.min(1.6, A + .5); for (let i = 0; i < n; i++) { const s = 1 + (i % 3) * .35, fx = ((i * .6180339 + T * .11 * s) % 1.2 - .1) * W, fy = ((i * .7548776 + T * (1.7 * s)) % 1.15 - .1) * H, l = H * .045 * s; g.moveTo(fx, fy); g.lineTo(fx - l * .2, fy + l); } g.stroke(); }
    const clip = v.lens > -1.2 ? Y(v.lens) : 1e9;
    for (const pass of [0, 1]) for (const p of parts) {
      if ((p.add ? 1 : 0) !== pass) continue; const x = X(p.x), y = Y(p.y), r = Math.max(0, p.r) * H, f = p.age / p.l; if (x < -99 || x > W + 99 || y < -150 || y > H + 99) continue; if (p.k !== 'bub' && p.k !== 'plank' && y > clip) continue;
      let a = p.a * (f < .1 ? f * 10 : 1 - Math.max(0, (f - .45) / .55)); if (p.tw) a *= .55 + .45 * Math.sin(p.age * 26 + p.x * 90); if (a <= 0) continue; g.globalAlpha = cl(a);
      if (p.k === 'plank') { g.globalCompositeOperation = 'source-over'; g.save(); g.translate(x, y); g.rotate(p.rot); g.fillStyle = p.c; g.fillRect(-r, -r * .2, r * 2, r * .4); g.restore(); }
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
    if (!running) return; raf = requestAnimationFrame(frame); let dt = (now - last) / 1000; if (fps30 && dt < .030) return; last = now; const real = dt; dt = Math.min(dt, .6); while (dt > .05) { T += .05; dt -= .05; step(T - t0, .05); } // a slow phone skips pictures, not story
    advance(dt); if (ready && !document.hidden) { slow = lerp(slow, real, .08); if (slow > (fps30 ? .048 : .030) && q * Math.min(devicePixelRatio || 1, 2) > .66 && T - t0 > 1) { q *= .82; slow = .02; size(); } }
  }
  function start(m) { mode = m; t0 = T; fired = {}; parts = []; bolts = []; shake = 0; v.flash = 0; v.storm = 0; if (!running) { running = true; last = performance.now(); slow = .016; if (!window.SEA_FILM) raf = requestAnimationFrame(frame); } size(); }
  return {
    init, onSfx: f => { sfx = f; },
    ambient(m) { if (mode === m && running && !plan) return; plan = null; fps30 = true; start(m); if (reduced.matches) { advance(.016); setTimeout(() => { if (mode === m) { advance(.016); running = false; } }, 900); } },
    // plays one mission; resolves when the last picture is reached
    mission(ok, outAt) { return new Promise(done => { fps30 = false; plan = { ok, out: outAt, tail: ok ? 6.2 : 7.8, done }; start('act'); }); },
    stop() { running = false; cancelAnimationFrame(raf); plan = null; parts = []; },
    get reduced() { return reduced.matches; }, get usable() { return !dead; }, get ready() { return ready; }, advance, size
  };
})();
