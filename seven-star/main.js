import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RARITY_META } from "/js/rarity.js";
import { ITEMS } from "/seven-star/items.js";
import * as sfx from "/seven-star/sfx.js";

const params = new URLSearchParams(location.search);
// ?r=epic&freeze=4.2 renders one exact moment and stops, for checking frames.
const FREEZE = params.has("freeze") ? parseFloat(params.get("freeze")) : null;
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s) => document.querySelector(s);

// ---- tiers -----------------------------------------------------------------
// The aura always ignites yellow, then climbs one colour at a time and stops
// on what you pulled, so every step up could be the last.
const TIERS = ["common", "uncommon", "rare", "epic", "legendary"];
const WEIGHTS = { common: 40, uncommon: 27, rare: 18, epic: 10, legendary: 5 };
const c3 = (a, b, c) => [a, b, c].map((h) => new THREE.Color(h));
const AURA = {
  ignite: c3("#ff6a00", "#ffc40a", "#fff7b0"),
  common: c3("#4d5b78", "#b9c6de", "#ffffff"),
  uncommon: c3("#04803a", "#35ec74", "#eafff0"),
  rare: c3("#0a35d8", "#2f9dff", "#e6f6ff"),
  epic: c3("#5a0fd0", "#b04dff", "#f7e6ff"),
  legendary: c3("#ff3d00", "#ffb80f", "#ffffff"),
};
const HEIGHT = { ignite: 1, common: 0.86, uncommon: 0.98, rare: 1.08, epic: 1.18, legendary: 1.42 };

// ---- timing, seconds from the tap --------------------------------------------
const T_BURST = 2.4;
const T_CLIMB = 4.1;
const STEP = 0.62;
const GRAIL_HOLD = 0.75; // the aura dies back before a Grail goes off
function plan(rarity) {
  const idx = TIERS.indexOf(rarity);
  const steps = TIERS.slice(0, idx + 1).map((tier, i) => ({ tier, t: T_CLIMB + STEP * i }));
  if (rarity === "legendary") steps[idx].t += GRAIL_HOLD;
  const resolve = steps[idx].t;
  return { rarity, steps, resolve, rise: resolve + 0.6, reveal: resolve + 1.75 };
}

// ---- helpers -----------------------------------------------------------------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const outBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
const pulse = (t, at, len) => (t < at ? 0 : Math.exp(-(t - at) / len));
let seed = 9;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---- renderer ----------------------------------------------------------------
const canvas = $("#stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", preserveDrawingBuffer: FREEZE !== null });
// No tone mapping: product photos have to keep their real colours. Anything
// meant to glow is simply pushed past 1, which is where bloom starts.
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.42, 0.55, 1.0);
// A blur doesn't need full resolution, and at full size it was half the frame.
const bloomSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const NOISE = /* glsl */ `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }
`;
const shared = {
  uT: { value: 0 }, uPower: { value: 0 }, uPrism: { value: 0 }, uShow: { value: 0 },
  uOuter: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uCore: { value: new THREE.Color() },
};
const glowBlend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

// ---- sky -----------------------------------------------------------------------
const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: { ...shared, uAspect: { value: 1 }, uFocus: { value: new THREE.Vector2() } },
  vertexShader: `varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,1.,1.); }`,
  fragmentShader: NOISE + /* glsl */ `
  varying vec2 v; uniform float uT,uPower,uAspect,uShow; uniform vec3 uOuter,uMid; uniform vec2 uFocus;
  void main(){
    float y=v.y*.5+.5;
    vec3 c=mix(vec3(.010,.013,.060),vec3(.0015,.002,.011),smoothstep(.2,1.,y));
    vec2 p=(v-uFocus)*vec2(uAspect,1.);
    float r=length(p);
    // stars
    vec2 g=v*vec2(uAspect,1.)*26.; vec2 id=floor(g); float h=hash(id);
    float s=step(.93,h)*smoothstep(.09,.0,length(fract(g)-.5-(vec2(hash(id+3.),hash(id+9.))-.5)*.6));
    c+=s*(.35+.35*sin(uT*2.+h*60.))*smoothstep(.35,.8,y);
    // light thrown by the aura, and rays once something is in it
    c+=uMid*uPower*.09*exp(-r*1.6)+uOuter*uPower*.07*exp(-r*.8);
    vec2 dir=p/max(r,.001); // by direction, not angle: an angle has a seam where it wraps
    float ray=noise(dir*4.6+vec2(uT*.13,uT*.09)+9.)*noise(dir*8.5-vec2(uT*.17,-uT*.11)+31.);
    c+=uMid*uShow*pow(ray,1.6)*1.3*exp(-r*.75);
    gl_FragColor=vec4(c,1.);
  }`,
}));
sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

// ---- ground ---------------------------------------------------------------------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { ...shared, uRing: { value: 0 }, uCrack: { value: 0 }, uHeat: { value: 0 } },
  vertexShader: `varying vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: NOISE + /* glsl */ `
  varying vec2 v; uniform float uT,uPower,uRing,uCrack,uHeat; uniform vec3 uOuter,uMid,uCore;
  float cracks(vec2 p){ vec2 n=floor(p),f=fract(p); float a=8.,b=8.;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),o=vec2(hash(n+g),hash(n+g+17.)); float d=length(g+o-f); if(d<a){b=a;a=d;}else if(d<b)b=d; }
    return b-a; }
  void main(){
    float r=length(v);
    float n=fbm(v*2.4);
    vec3 c=vec3(.011,.012,.034)*(.5+1.*n);
    c+=(uMid*.55+uOuter*.45)*uPower*exp(-r*1.1)*(.2+.35*n);
    c+=uMid*uHeat*exp(-r*1.6)*.35;
    float w=cracks(v*1.7+fbm(v*3.)*.5);
    float reach=smoothstep(uCrack,uCrack-1.2,r)*step(.01,uCrack);
    float line=smoothstep(.075,.0,w)*reach;
    c=mix(c,vec3(.0),smoothstep(.13,.0,w)*reach*.7);
    c+=mix(uMid,uCore,.35)*line*(1.5*uPower+.12)*exp(-r*.55);
    float k=uRing; float ring=smoothstep(.5,.0,abs(r-k))*exp(-k*.42)*step(.01,k);
    c+=(uMid*1.2+uCore*.5)*ring*ring;
    float shadow=smoothstep(1.25,.35,length(v*vec2(.95,1.3)));
    c*=1.-.62*shadow*(1.-uPower*.7);
    gl_FragColor=vec4(c,smoothstep(8.5,2.,r));
  }`,
}));
ground.rotation.x = -Math.PI / 2; ground.renderOrder = -5; scene.add(ground);

// ---- the aura ----------------------------------------------------------------------
// Two sheets of anime flame, one behind the box and a thinner one in front.
const FW = 5.2, FH = 6.4;
function flameSheet(front) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), new THREE.ShaderMaterial({
    ...glowBlend, depthTest: true,
    uniforms: { ...shared, uFade: { value: 1 }, uTall: { value: 1 } },
    defines: front ? { FRONT: 1 } : {},
    vertexShader: `varying vec2 v; void main(){ v=vec2(position.x,position.y+${(FH / 2).toFixed(2)}); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: NOISE + /* glsl */ `
    varying vec2 v; uniform float uT,uPower,uPrism,uFade,uTall; uniform vec3 uOuter,uMid,uCore;
    float tongues(vec2 p,float sp){ // pointed licks: ridged noise pulled long and run upwards
      p.x+=(noise(vec2(p.x*1.3,p.y*.9-uT*sp*.6))-.5)*.5;
      float n=fbm(vec2(p.x*2.6,p.y*.62-uT*sp));
      return 1.-abs(2.*n-1.)*1.9; }
    void main(){
      #ifdef FRONT
      float H=1.5*uPower*uTall, W=1.36; vec2 p=v+vec2(3.7,0.);
      #else
      float H=3.2*uPower*uTall, W=1.42; vec2 p=v;
      #endif
      if(H<.02) discard;
      float h=v.y/H;
      float lean=(noise(vec2(uT*1.3,v.y*.6-uT*1.8))-.5)*.34*h;
      float x=v.x+lean;
      float w=W*(.80+.34*smoothstep(0.,.3,h))*pow(max(1.-h*.82,0.),.72)*(.75+.25*uPower);
      float t1=tongues(p,2.1), t2=tongues(p*1.9+5.,3.4);
      float edge=1.-abs(x)/max(w,.001);
      float f=edge*1.05+(t1*.62+t2*.26-.42)*(.35+.95*h)-smoothstep(.42,1.12,h)*.75;
      f-=smoothstep(.34,.0,v.y-.16*x*x)*1.1;
      #ifdef FRONT
      f-=smoothstep(1.45,.85,abs(v.x))*2.2+.05;
      #endif
      float a=smoothstep(.0,.055,f), m=smoothstep(.15,.23,f), k=smoothstep(.84,.94,f+.30*t2-.10*h);
      vec3 outer=uOuter, mid=uMid;
      vec3 rainbow=.55+.45*cos(6.2831*(v.y*.22-uT*.55+abs(v.x)*.25+vec3(0.,.33,.67)));
      rainbow*=rainbow; outer=mix(outer,rainbow*1.25,uPrism*.85);
      vec3 c=mix(outer,mid*.98,m); c=mix(c,uCore*1.08,k*.85);
      c=mix(c,mix(mid,outer,.55),smoothstep(.45,.0,t1)*m*(1.-k)*.6);
      float o=a*(.72+.2*m);
      // soft light bleeding off the edge
      float halo=smoothstep(-.75,.05,f)*(1.-a)*.16*smoothstep(1.3,.4,h)*smoothstep(.0,.7,v.y)*smoothstep(2.6,1.8,abs(v.x));
      #ifdef FRONT
      o*=.85; halo*=.25;
      #endif
      gl_FragColor=vec4((c*o+mid*halo)*uFade,o*.86*uFade);
    }`,
  }));
  scene.add(m); return m;
}
const flameBack = flameSheet(false); flameBack.position.set(0, FH / 2 - 0.16, -0.95); flameBack.renderOrder = 1;
const flameFront = flameSheet(true); flameFront.position.set(0, FH / 2 - 0.2, 0.95); flameFront.renderOrder = 6;

// ---- column of light out of the box ----------------------------------------------------
const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 5), new THREE.ShaderMaterial({
  ...glowBlend, uniforms: { ...shared, uBeam: { value: 0 } },
  vertexShader: `varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: NOISE + `varying vec2 v; uniform float uT,uBeam; uniform vec3 uMid,uCore;
  void main(){ float x=abs(v.x-.5)*2./(.62+.38*v.y); float b=smoothstep(1.,.0,x); b*=.6+.5*noise(vec2(v.x*22.,v.y*2.-uT*4.));
    b*=smoothstep(1.,.25,v.y); gl_FragColor=vec4(mix(uMid,uCore,b*.7)*b*uBeam,b*uBeam*.25); }`,
}));
beam.position.set(0, 2.85, 0); beam.renderOrder = 3; scene.add(beam);

// ---- lightning ------------------------------------------------------------------------------
const BOLTS = 9, SEG = 20, QUADS = BOLTS * (SEG + 5) * 2;
const boltGeo = new THREE.BufferGeometry();
const bp = new Float32Array(QUADS * 18), bc = new Float32Array(QUADS * 18);
boltGeo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
boltGeo.setAttribute("color", new THREE.BufferAttribute(bc, 3));
const boltMesh = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
boltMesh.frustumCulled = false; boltMesh.renderOrder = 7; scene.add(boltMesh);
const bolts = Array.from({ length: BOLTS }, () => ({ life: 0, max: 1, wait: rnd() * 0.6, pts: [], fork: [], w: 1 }));
function strike(b, reach, tall) {
  // From low on one side of the box, up and around the aura.
  const side = rnd() < 0.5 ? -1 : 1, z = 0.3 + rnd() * 0.6;
  const x0 = side * (0.35 + rnd() * 0.75) * reach, y0 = 0.05 + rnd() * 0.7;
  const x1 = side * (0.8 + rnd() * 0.85) * reach, y1 = y0 + (0.6 + rnd() * 1.9) * tall;
  b.pts = []; b.fork = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, j = Math.sin(t * Math.PI) * 0.12 + 0.02, bow = Math.sin(t * Math.PI) * side * 0.22;
    b.pts.push([mix(x0, x1, t) + bow + (rnd() - 0.5) * j * 2, mix(y0, y1, t) + (rnd() - 0.5) * j * 1.5, z]);
  }
  const s = 6 + Math.floor(rnd() * 8); let [fx, fy] = b.pts[s];
  b.fork.push([fx, fy, z]);
  for (let i = 0; i < 5; i++) { fx += side * (0.04 + rnd() * 0.13); fy += (rnd() - 0.25) * 0.2; b.fork.push([fx, fy, z]); }
  b.max = b.life = 0.09 + rnd() * 0.13; b.w = 0.7 + rnd() * 0.8;
}
const tmpC = new THREE.Color();
function drawBolts(dt, amount, reach, tall, thin) {
  let q = 0;
  const quad = (a, b, w0, w1, col, k) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, o = q * 18;
    const v = [a[0] - nx * w0, a[1] - ny * w0, a[2], a[0] + nx * w0, a[1] + ny * w0, a[2], b[0] + nx * w1, b[1] + ny * w1, b[2],
      a[0] - nx * w0, a[1] - ny * w0, a[2], b[0] + nx * w1, b[1] + ny * w1, b[2], b[0] - nx * w1, b[1] - ny * w1, b[2]];
    for (let i = 0; i < 18; i += 3) { bp[o + i] = v[i]; bp[o + i + 1] = v[i + 1]; bp[o + i + 2] = v[i + 2]; bc[o + i] = col.r * k; bc[o + i + 1] = col.g * k; bc[o + i + 2] = col.b * k; }
    q++;
  };
  for (const b of bolts) {
    b.life -= dt;
    if (b.life <= 0) {
      b.wait -= dt * amount;
      if (b.wait > 0 || amount < 0.02) continue;
      b.wait = 0.08 + rnd() * 0.55; strike(b, reach, tall);
      if (rnd() < 0.35) sfx.zap();
    }
    const k = b.life / b.max, w = 0.0062 * b.w * (0.5 + k) * thin;
    tmpC.copy(shared.uMid.value).lerp(shared.uCore.value, 0.25);
    const run = (pts, s) => { for (let i = 0; i < pts.length - 1; i++) {
      const a = 1 - i / (pts.length - 1) * 0.75, z = 1 - (i + 1) / (pts.length - 1) * 0.75;
      quad(pts[i], pts[i + 1], w * 3.4 * s * a, w * 3.4 * s * z, tmpC, 0.4 * k);
      quad(pts[i], pts[i + 1], w * s * a, w * s * z, shared.uCore.value, 2.2 * k);
    } };
    run(b.pts, 1); run(b.fork, 0.6);
  }
  boltGeo.setDrawRange(0, q * 6);
  boltGeo.attributes.position.needsUpdate = boltGeo.attributes.color.needsUpdate = true;
}

// ---- rising streaks, and rocks that lift off the ground ------------------------------------------
const STREAKS = 64;
const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), STREAKS);
streaks.frustumCulled = false; streaks.renderOrder = 7; scene.add(streaks);
const sd = Array.from({ length: STREAKS }, () => ({ a: rnd() * 6.283, r: 0.75 + rnd() * 1.1, s: 1.6 + rnd() * 2.8, o: rnd() * 5, l: 0.08 + rnd() * 0.3, w: 0.004 + rnd() * 0.008 }));
const ROCKS = 46;
const rockMat = new THREE.MeshStandardMaterial({ color: 0x3d4060, roughness: 0.95, flatShading: true });
const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rockMat, ROCKS);
rocks.frustumCulled = false; scene.add(rocks);
const rd = Array.from({ length: ROCKS }, () => { const a = rnd() * 6.283, r = 1.05 + rnd() * 1.7; const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.75; return { x: z > -0.4 && Math.abs(x) < 1.15 ? (x < 0 ? -1 : 1) * (1.15 + rnd() * 0.9) : x, z: Math.min(z, 0.9), s: 0.018 + Math.pow(rnd(), 3) * 0.055, d: rnd() * 1.3, h: 0.35 + rnd() * 1.7, q: rnd() * 6, v: 1 + rnd() * 2 }; });
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();

// ---- lights ----------------------------------------------------------------------------------------
scene.add(new THREE.HemisphereLight(0xf2f4ff, 0x6a5560, 2.15));
const key = new THREE.DirectionalLight(0xffffff, 1.75); key.position.set(1.8, 2.2, 5); scene.add(key);
const rim = new THREE.DirectionalLight(0x7f9bff, 1.4); rim.position.set(-3, 2.5, -3); scene.add(rim);
const inner = new THREE.PointLight(0xffffff, 0, 5, 1.6); inner.position.set(0, 0.45, 0); scene.add(inner);
const back = new THREE.PointLight(0xffffff, 0, 7, 1.4); back.position.set(0, 1.6, -1.3); scene.add(back);

// ---- box -------------------------------------------------------------------------------------------------
const boxRig = new THREE.Group(); scene.add(boxRig);
const boxGlow = { uGlow: { value: null }, uLit: { value: 0 }, uHot: { value: 0 }, uHotCol: { value: new THREE.Color("#ff5a10") } };
let mixer, openAction, boxTop = 0.6;
async function loadBox() {
  const tl = new THREE.TextureLoader();
  const [gltf, skin, glow] = await Promise.all([
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/assets/models/box-chosen-od.glb"),
    tl.loadAsync("/seven-star/skin.webp"), tl.loadAsync("/seven-star/glow.png"),
  ]);
  skin.flipY = glow.flipY = false; skin.colorSpace = THREE.SRGBColorSpace;
  skin.anisotropy = renderer.capabilities.getMaxAnisotropy();
  boxGlow.uGlow.value = glow;
  const root = gltf.scene;
  root.traverse((n) => {
    if (!n.isMesh) return;
    n.frustumCulled = false;
    const m = (n.material = n.material.clone());
    m.map = skin; m.color.set(0xffffff); m.roughness = 1; m.specularIntensity = 0; m.normalScale.set(0.6, 0.6);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, boxGlow);
      s.fragmentShader = "uniform sampler2D uGlow; uniform float uLit,uHot; uniform vec3 uHotCol;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", `
        vec4 gm=texture2D(uGlow,vMapUv); float bn=floor(gm.g*255./32.+.5);
        float on=smoothstep(bn-1.,bn-.55,uLit)*step(.5,bn);
        float pop=exp(-max(uLit-bn+.55,0.)*2.2);
        totalEmissiveRadiance+=diffuseColor.rgb*gm.r*on*(.3+1.3*pop+uHot*.75)+uHotCol*gm.r*gm.r*on*uHot*.5;`);
    };
  });
  // Every clip shares the Idle clip's face-on root pose; the page does the turning.
  const clip = (n) => gltf.animations.find((a) => a.name === n);
  const face = clip("Idle").tracks.find((t) => t.name === "Joint_1.quaternion").values.slice(0, 4);
  const open = clip("Open");
  open.tracks = open.tracks.map((t) => (t.name === "Joint_1.quaternion" ? new THREE.QuaternionKeyframeTrack(t.name, [0], Array.from(face)) : t));
  mixer = new THREE.AnimationMixer(root);
  openAction = mixer.clipAction(open); openAction.setLoop(THREE.LoopOnce, 1); openAction.clampWhenFinished = true; openAction.play();
  openAction.paused = true; openAction.time = 0; mixer.update(0);
  root.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(root.getObjectByName("CrateBody") ?? root), size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
  const k = 1.72 / Math.hypot(size.x, size.z);
  root.scale.setScalar(k); root.position.set(-mid.x * k, -bb.min.y * k, -mid.z * k);
  boxTop = size.y * k;
  boxRig.add(root);
}

// ---- product ------------------------------------------------------------------------------------------------
const texLoader = new THREE.TextureLoader();
const itemTex = new Map();
const loadItem = (it) => {
  if (!itemTex.has(it.image)) itemTex.set(it.image, texLoader.loadAsync("/seven-star/items/" + it.image).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }));
  return itemTex.get(it.image);
};
const product = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { ...shared, uMap: { value: null }, uSil: { value: 1 }, uAlpha: { value: 0 }, uSweep: { value: -1 } },
  vertexShader: `varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `varying vec2 v; uniform sampler2D uMap; uniform float uSil,uAlpha,uSweep; uniform vec3 uOuter,uMid,uCore;
  void main(){ vec4 t=texture2D(uMap,v); float a=t.a*uAlpha; if(a<.01) discard;
    vec3 c=mix(t.rgb,uOuter*.10+uMid*.05,uSil);
    float s=v.x*.7+v.y*.7; c+=uCore*smoothstep(.12,.0,abs(s-uSweep))*.22*(1.-uSil);
    gl_FragColor=vec4(c,a); }`,
}));
product.renderOrder = 8; product.visible = false; scene.add(product);
const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  ...glowBlend, uniforms: { ...shared, uA: { value: 0 } },
  vertexShader: `varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  // A dark well with a bright rim, so a yellow or white item still stands off the fire.
  fragmentShader: `varying vec2 v; uniform float uA; uniform vec3 uOuter,uMid; void main(){ float r=length(v); float d=smoothstep(1.,.25,r); gl_FragColor=vec4(uOuter*.16*d*uA,d*.74*uA); }`,
}));
halo.renderOrder = 7.5; scene.add(halo);

// ---- state -------------------------------------------------------------------------------------------------------
let phase = "loading", tl = 0, now = 0, pull = null, item = null, choice = params.get("r") || "random", spin0 = 0, lastItem = null, idleT = 0;
let fired = 0, events = [];
let portrait = false, dist = 7;
const col = [new THREE.Color(), new THREE.Color(), new THREE.Color()];

function pickRarity() {
  if (choice !== "random") return choice;
  let n = Math.random() * Object.values(WEIGHTS).reduce((a, b) => a + b);
  return TIERS.find((t) => (n -= WEIGHTS[t]) < 0) ?? "common";
}
async function start() {
  if (phase !== "ready") return;
  phase = "arming";
  sfx.unlock();
  const rarity = pickRarity();
  const pool = ITEMS.filter((i) => i.rarity === rarity && i !== lastItem);
  item = lastItem = pool[params.has("item") ? +params.get("item") % pool.length : Math.floor(Math.random() * pool.length)];
  product.material.uniforms.uMap.value = await loadItem(item);
  pull = plan(rarity); tl = 0; fired = 0; spin0 = boxRig.rotation.y;
  events = [
    [0, () => sfx.charge(T_BURST)],
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => [0.15 + n * 0.25, () => sfx.ball(n)]),
    [T_BURST, () => { sfx.burst(1); sfx.aura(true); }],
    ...pull.steps.map((s, i) => [s.t, () => (s.tier === "legendary" ? sfx.burst(1.3) : sfx.climb(i))]),
    [pull.rise, () => sfx.rise(pull.reveal - pull.rise)],
    [pull.reveal, () => { sfx.reveal(TIERS.indexOf(pull.rarity)); showResult(); }],
  ].sort((a, b) => a[0] - b[0]);
  document.body.dataset.phase = "opening";
  phase = "opening";
}
function showResult() {
  phase = "result";
  const meta = RARITY_META[pull.rarity];
  $("#rarity").textContent = meta.label; $("#name").textContent = item.name;
  $("#price").textContent = "$" + item.price.toLocaleString("en-US");
  document.documentElement.style.setProperty("--tier", meta.color);
  document.body.dataset.phase = "result";
  if (FREEZE === null) $("#again").focus({ preventScroll: true });
}
function reset() {
  if (phase !== "result") return;
  sfx.aura(false); phase = "ready"; tl = 0; pull = null; idleT = 0; product.visible = false;
  document.body.dataset.phase = "ready";
}
function skip() { // a tap mid-opening jumps to the item coming up, never past it
  if (phase !== "opening" || tl < T_BURST + 0.4 || tl > pull.rise) return;
  while (fired < events.length && events[fired][0] < pull.rise) fired++;
  tl = pull.rise;
}

function auraAt(t) {
  const prev = { key: "ignite", at: T_BURST };
  let cur = prev, from = prev;
  for (const s of pull.steps) if (t >= s.t) { from = cur; cur = { key: s.tier, at: s.t }; }
  const k = smooth(0, 0.16, t - cur.at);
  let height = mix(HEIGHT[from.key], HEIGHT[cur.key], outBack(clamp((t - cur.at) / 0.4)));
  let power = outBack(clamp((t - T_BURST) / 0.55));
  if (pull.rarity === "legendary") { const g = pull.resolve; if (t < g) power *= 1 - 0.93 * smooth(g - GRAIL_HOLD, g - GRAIL_HOLD * 0.45, t); else power *= mix(0.07, 1, outBack(clamp((t - g) / 0.45))); }
  for (let i = 0; i < 3; i++) col[i].copy(AURA[from.key][i]).lerp(AURA[cur.key][i], k);
  return { cur, power: t < T_BURST ? 0 : power, height: t < T_BURST ? 1 : height, prism: cur.key === "legendary" ? k : 0 };
}

function frame(dt) {
  now += dt; shared.uT.value = now;
  let lit = 0, hot = 0, shake = 0, power = 0, height = 1, prism = 0, show = 0, flash = 0, charge = 0, openT = 0, ring = 0, crack = 0, camK = 0, zaps = 0, liftT = 0;
  AURA.ignite.forEach((c, i) => col[i].copy(c));

  if (pull) {
    tl += dt;
    while (fired < events.length && tl >= events[fired][0]) events[fired++][1]();
    const t = tl;
    charge = smooth(0, T_BURST, t);
    lit = clamp((t - 0.15) / 0.25, 0, 8);
    hot = t < T_BURST ? charge * charge : 0.55;
    const A = auraAt(t);
    ({ power, height, prism } = A);
    flash = pulse(t, T_BURST, 0.16) * 0.95;
    for (const s of pull.steps) flash += pulse(t, s.t, 0.1) * (s.tier === "legendary" ? 0.95 : 0.14);
    flash += pulse(t, pull.reveal, 0.12) * 0.55;
    shake = t < T_BURST ? charge * charge * 0.02 : 0.055 * pulse(t, T_BURST, 0.35) + 0.004 * power;
    for (const s of pull.steps) shake += pulse(t, s.t, 0.2) * (s.tier === "legendary" ? 0.07 : 0.014);
    openT = Math.max(0, t - T_BURST) * 2.1;
    const hits = [T_BURST, ...pull.steps.map((s) => s.t)].filter((h) => t >= h);
    ring = hits.length ? (t - hits[hits.length - 1]) * 6.5 : 0;
    crack = t < T_BURST ? charge * 1.3 : mix(1.3, 5.2, smooth(0, 0.5, t - T_BURST));
    camK = smooth(T_BURST - 0.05, T_BURST + 0.6, t);
    zaps = t < T_BURST ? charge * 0.55 : power * (0.9 + height * 0.5);
    liftT = t;
    show = smooth(pull.reveal - 0.1, pull.reveal + 0.5, t);
    // the box swings round to face you, never backwards
    const TAU = Math.PI * 2, goal = -0.26;
    let ahead = (((spin0 - goal) % TAU) + TAU) % TAU;
    boxRig.rotation.y = spin0 - ahead * smooth(0, 1.5, t);
  } else {
    idleT += dt; boxRig.rotation.y -= dt * 0.5;
    lit = 0; hot = 0;
  }

  // aura
  shared.uPower.value = power; shared.uPrism.value = prism; shared.uShow.value = show;
  [shared.uOuter, shared.uMid, shared.uCore].forEach((u, i) => u.value.copy(col[i]));
  flameBack.material.uniforms.uTall.value = height; flameFront.material.uniforms.uTall.value = height;
  flameBack.material.uniforms.uFade.value = 1 - show * 0.12; flameFront.material.uniforms.uFade.value = 1 - show * 0.55;
  flameBack.visible = flameFront.visible = power > 0.01;

  // box
  const j = CALM ? 0 : shake;
  boxRig.position.set((rnd() - 0.5) * j, (pull ? 0 : Math.sin(idleT * 1.6) * 0.018 + 0.03) + charge * 0.02 + Math.abs(rnd() - 0.5) * j, (rnd() - 0.5) * j);
  const puff = pull && tl < T_BURST ? 1 - 0.05 * smooth(T_BURST - 0.3, T_BURST, tl) : 1 + 0.12 * pulse(tl, T_BURST, 0.12) * (pull ? 1 : 0);
  boxRig.scale.setScalar(puff);
  if (openAction) { openAction.time = Math.min(openT, openAction.getClip().duration - 1e-3); mixer.update(0); }
  boxGlow.uLit.value = lit; boxGlow.uHot.value = hot;
  const li = new THREE.Color().copy(col[1]).lerp(col[2], 0.25);
  inner.color.copy(li); inner.intensity = power * 5; back.color.copy(li); back.intensity = power * 5 + charge * 0.8;
  key.intensity = 1.75 - power * 0.3;

  // ground and beam
  const g = ground.material.uniforms; g.uRing.value = ring; g.uCrack.value = crack; g.uHeat.value = charge * (1 - camK);
  beam.material.uniforms.uBeam.value = pull ? smooth(T_BURST, T_BURST + 0.2, tl) * power * mix(0.32, 0.1, show) + 0.5 * pulse(tl, pull.rise, 0.6) : 0;
  beam.visible = beam.material.uniforms.uBeam.value > 0.005;

  // streaks and rocks
  streaks.material.color.copy(col[1]).lerp(col[2], 0.5).multiplyScalar(1.5);
  const sk = Math.max(power, charge * 0.45);
  sd.forEach((s, i) => {
    const y = ((now * s.s + s.o) % 4.2) * (0.35 + 0.65 * sk), f = Math.sin(clamp(y / 4) * Math.PI);
    P.set(Math.cos(s.a) * s.r, y, Math.sin(s.a) * s.r * 0.8); S.set(s.w * sk * f, s.l * (0.5 + sk) * f, 1);
    streaks.setMatrixAt(i, M.compose(P, Q.identity(), S));
  });
  streaks.instanceMatrix.needsUpdate = true; streaks.visible = sk > 0.02;
  rd.forEach((r, i) => {
    const up = pull ? smooth(r.d * 0.7, T_BURST, liftT) : 0, after = pull ? Math.max(0, liftT - T_BURST) : 0, blow = 1 - Math.exp(-after * 3);
    const bob = Math.sin(now * r.v + r.q) * 0.04 * up;
    P.set(r.x * (1 + blow * 0.45), r.s * 0.5 + up * r.h * 0.5 + blow * r.h * 0.85 + bob, r.z * (1 + blow * 0.45));
    E.set(r.q + up * now * r.v * 0.5, r.q * 2 + up * now * 0.4, 0); S.set(r.s * 1.25, r.s * 0.8, r.s);
    rocks.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S));
  });
  rocks.instanceMatrix.needsUpdate = true;
  drawBolts(dt, zaps, mix(0.75, 1.25, camK), mix(0.45, height, camK), mix(0.62, 1, camK) * (dist / 7.6));

  // product
  const u = product.material.uniforms;
  let pY = 1.9;
  if (pull && tl >= pull.rise) {
    product.visible = true;
    const k = clamp((tl - pull.rise) / (pull.reveal - pull.rise)), e = 1 - Math.pow(1 - k, 3), after = Math.max(0, tl - pull.reveal);
    const box = 1.42, a = item.aspect, H = a > 1 ? (box * 1.2) / a : box, hgt = Math.min(H, box);
    const pop = 1 + 0.16 * pulse(tl, pull.reveal, 0.14) * (tl >= pull.reveal ? 1 : 0), s = mix(0.22, 1, e) * pop;
    pY = mix(0.25, 1.62, e) + Math.sin(after * 1.5) * 0.03 * smooth(0, 1, after);
    product.position.set(0, pY, mix(0, 0.8, smooth(0.45, 1, k)));
    product.scale.set(hgt * a * s, hgt * s, 1);
    product.rotation.y = CALM ? 0 : Math.sin(after * 0.9) * 0.16 * smooth(0, 1.2, after);
    u.uAlpha.value = smooth(0, 0.12, k); u.uSil.value = 1 - smooth(0, 0.22, after); u.uSweep.value = after > 0.3 ? -0.2 + ((after - 0.3) % 4.5) * 1.3 : -1;
    halo.position.set(0, pY, product.position.z - 0.12); halo.scale.set(Math.max(hgt * a, hgt * 0.8) * 1.75, hgt * 1.6, 1);
    halo.material.uniforms.uA.value = smooth(0, 0.5, after) * 0.85;
  } else halo.material.uniforms.uA.value = 0;
  halo.visible = halo.material.uniforms.uA.value > 0;

  // camera: close on the box, back off for the blast, then settle on the item
  const wide = mix(portrait ? 0.76 : 0.62, 1 + (portrait ? 0 : 0.1 * show), camK) - (pull && tl < T_BURST ? charge * 0.06 : 0), d = dist * wide;
  const look = mix(mix(0.34, 1.22, camK), portrait ? 0.7 : 0.6, show);
  camera.position.set((rnd() - 0.5) * j * 0.9, look + mix(1.45, 0.75, camK), d);
  camera.lookAt((rnd() - 0.5) * j * 0.4, look, 0);
  camera.updateMatrixWorld();
  P.set(0, mix(0.8, 1.9, show), 0).project(camera); sky.material.uniforms.uFocus.value.set(P.x, P.y);
  $("#flash").style.opacity = CALM ? flash * 0.25 : clamp(flash);
  $("#flash").style.background = "#" + tmpC.copy(col[2]).getHexString();
  composer.render(dt);
}

// Sharpness gives way before smoothness does: if frames run long the render
// size steps down, and stays there.
let quality = 1, slow = 0, seen = 0;
function watchSpeed(ms) {
  if (phase !== "opening" && phase !== "result") return;
  if (ms > 150) { seen = slow = 0; return; } // a hidden tab, not a slow one
  seen++; if (ms > 21) slow++;
  if (seen < 24) return;
  if (slow > 12 && quality > 0.5) { quality = Math.max(0.5, quality - 0.17); resize(); }
  seen = slow = 0;
}
function resize() {
  const w = innerWidth, h = innerHeight, pr = Math.max(0.75, Math.min(devicePixelRatio || 1, w * h > 1.4e6 ? 1.5 : 2) * quality);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  portrait = w / h < 0.85;
  const th = Math.tan(THREE.MathUtils.degToRad(15));
  dist = Math.max(2.05 / th, 1.32 / (th * camera.aspect));
  sky.material.uniforms.uAspect.value = w / h;
  if (FREEZE !== null && phase !== "loading") composer.render(0);
}
addEventListener("resize", resize); resize();
if (params.has("probe")) window.__probe = { renderer, scene, composer, bloom, sky, ground, flameBack, flameFront, beam, boltMesh, streaks, rocks, boxRig, frame, target, THREE };

// ---- controls ---------------------------------------------------------------------------------------------------
$("#open").addEventListener("click", start);
canvas.addEventListener("click", () => (phase === "ready" ? start() : skip()));
$("#again").addEventListener("click", reset);
document.querySelectorAll("[name=pull]").forEach((r) => { r.checked = r.value === choice; r.addEventListener("change", () => (choice = r.value)); });
$("#sound").addEventListener("click", (e) => { const on = sfx.toggle(); e.currentTarget.setAttribute("aria-pressed", on); e.currentTarget.textContent = on ? "Sound on" : "Sound off"; });

try {
  await loadBox();
  if (FREEZE === null) {
    item = ITEMS[0];
    product.material.uniforms.uMap.value = await loadItem(item);
    pull = plan("legendary"); tl = pull.reveal + 0.2; fired = 0; events = [];
    frame(0); pull = null; tl = 0; product.visible = false;
  }
  phase = "ready"; document.body.dataset.phase = "ready";
  if (FREEZE === null) {
    // Warm: every picture on the GPU and every effect drawn once behind the
    // loading state, so nothing compiles or uploads in the middle of a pull.
    ITEMS.forEach((it) => loadItem(it).then((t) => renderer.initTexture(t)).catch(() => {}));
    let last = performance.now();
    renderer.setAnimationLoop((t) => { const dt = clamp((t - last) / 1000, 0, 0.05); watchSpeed(t - last); last = t; frame(dt); });
  } else {
    if (FREEZE >= 0) await start();
    const render = composer.render; composer.render = () => {};
    for (let i = 0, n = Math.round(Math.max(FREEZE, 0) * 60); i < n; i++) frame(1 / 60);
    composer.render = render; frame(1 / 600);
    document.title = "frozen";
  }
} catch (err) {
  console.error(err);
  document.body.dataset.phase = "error";
}
