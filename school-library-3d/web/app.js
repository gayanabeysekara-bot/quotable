// Real-time walkthrough. All bounced light was solved offline by Cycles and is stored in two layers,
// daylight and lamplight, which are mixed here. Only direct sun and reflections are computed live.
import * as THREE from 'three';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from './vendor/shaders/FXAAShader.js';
import { ShaderPass } from './vendor/postprocessing/ShaderPass.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, z, -y);              // building coordinates (z up) -> three (y up)
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const phone = matchMedia('(pointer:coarse)').matches;
const { clamp, lerp, degToRad } = THREE.MathUtils, smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

// ---------------------------------------------------------------- loading, with honest progress
let got = 0, want = 1;
async function blob(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' answered ' + r.status);
  const rd = r.body.getReader(), out = [];
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    out.push(value); got += value.length; $('bar').firstChild.style.width = Math.min(100, got / want * 100) + '%';
  }
  return new Blob(out);
}
async function unzip(json) {                                                 // gzip, wrapped as base64 so any host will serve it
  const s = atob(JSON.parse(await json.text())[0]), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i);
  const b = new Blob([u]);
  return new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
const TEX = ['floor', 'floor_n', 'oak', 'oak_n', 'plaster', 'plaster_n', 'fabric', 'fabric_n', 'spines', 'prints', 'light-day', 'light-lamps', 'outdoors'];

async function main() {
  const meta = await (await fetch('assets/library.json')).json();
  want = meta.download;
  $('count').textContent = meta.books.toLocaleString('en');
  const T = {};
  const [bin] = await Promise.all([blob('assets/geometry.json').then(unzip), ...TEX.map(async n => {
    const url = URL.createObjectURL(await blob(`assets/${n}.jpg`)), im = new Image(); im.src = url; await im.decode();
    const t = T[n] = new THREE.Texture(im); t.needsUpdate = true;
    if (!/^light|outdoors/.test(n)) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    else t.generateMipmaps = false, t.minFilter = THREE.LinearFilter;
    if (!/_n$|^light|outdoors/.test(n)) t.colorSpace = THREE.SRGBColorSpace;
  })]);
  $('loadmsg').textContent = 'Turning on the lights';
  await new Promise(r => setTimeout(r, 30));
  start(meta, bin, T);
}

function start(meta, bin, T) {
  const stage = $('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  stage.append(renderer.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .05, 200);
  scene.matrixAutoUpdate = false; scene.background = new THREE.Color(.006, .02, .013);

  // ------------------------------------------------------------ light state shared by every material
  const L = { uDay: { value: new THREE.Color(1, 1, 1) }, uLamp: { value: .5 }, uDayMax: { value: 1 }, uLampMax: { value: 1 }, uRef: { value: .4 }, uOut: { value: new THREE.Color() } };
  const mirror = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const F = { tMirror: { value: mirror.texture }, uMirror: { value: new THREE.Matrix4() }, uMirrorOn: { value: 1 } };

  // ------------------------------------------------------------ materials: standard PBR + baked light
  const mats = {};
  function material(name, kind) {
    const key = name + kind; if (mats[key]) return mats[key];
    const d = meta.materials[name], lm = kind === 'LM', floor = name === 'floor';
    const m = new THREE.MeshStandardMaterial({ map: d.map && T[d.map], normalMap: d.normalMap && T[d.normalMap], roughness: d.rough, metalness: d.metal, shadowSide: THREE.DoubleSide, side: name === 'leaf' || name === 'glow' ? THREE.DoubleSide : THREE.FrontSide });
    m.normalScale.setScalar(d.ns * 1.4);
    m.customProgramCacheKey = () => key;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, L, F, { uEm: { value: d.em }, tDay: { value: T['light-day'] }, tLamp: { value: T['light-lamps'] } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec3 aCol; varying vec3 vCol; varying vec3 vW;
        ${lm ? 'attribute vec2 aUv1; varying vec2 vUv1;' : 'attribute vec3 aDay; attribute vec3 aLamp; varying vec3 vDay; varying vec3 vLamp;'}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCol = aCol * aCol * 1.5; vW = position; ${lm ? 'vUv1 = aUv1;' : 'vDay = aDay; vLamp = aLamp;'}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vCol; varying vec3 vW; uniform vec3 uDay; uniform float uLamp, uDayMax, uLampMax, uRef, uEm;
        ${lm ? 'uniform sampler2D tDay, tLamp; varying vec2 vUv1;' : 'varying vec3 vDay; varying vec3 vLamp;'}
        ${floor ? 'uniform sampler2D tMirror; uniform mat4 uMirror; uniform float uMirrorOn;' : ''}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vCol;')
        .replace('#include <emissivemap_fragment>', d.em ? `totalEmissiveRadiance += diffuseColor.rgb * uEm * ${name === 'screen' ? '.7' : 'uLamp'};` : '')
        .replace('#include <lights_fragment_maps>', `
          ${lm ? 'vec3 bd = texture2D(tDay, vUv1).rgb, bl = texture2D(tLamp, vUv1).rgb;' : 'vec3 bd = vDay, bl = vLamp;'}
          vec3 baked = bd * bd * uDayMax * uDay + bl * bl * uLampMax * uLamp;
          irradiance += baked * PI;
          float seen = clamp(dot(baked, vec3(.3, .6, .1)) / uRef, 0., 1.);       // dark corners reflect less
          vec3 env = vec3(0.);
          #ifdef USE_ENVMAP
            env = getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * mix(.12, 1., seen);
          #endif
          ${floor ? `if (uMirrorOn > 0. && vW.y < .1) {
            vec3 nW = inverseTransformDirection(geometryNormal, viewMatrix);
            vec4 q = uMirror * vec4(vW, 1.); vec2 uv = q.xy / q.w + nW.xz * .05;
            vec3 r = vec3(0.); float k = .004;
            r += textureLod(tMirror, uv + vec2(k, k), 2.6).rgb + textureLod(tMirror, uv + vec2(-k, k), 2.6).rgb;
            r += textureLod(tMirror, uv + vec2(k, -k), 2.6).rgb + textureLod(tMirror, uv - k, 2.6).rgb;
            env = mix(env, r * .25, uMirrorOn);
          }` : ''}
          radiance += env;`);
    };
    return mats[key] = m;
  }

  // ------------------------------------------------------------ geometry
  const groups = { main: new THREE.Group(), roof: new THREE.Group(), south: new THREE.Group() };
  Object.values(groups).forEach(g => scene.add(g));
  const floors = [];
  for (const e of meta.meshes) {
    const g = new THREE.BufferGeometry(), n = e.n;
    const pq = new Uint16Array(bin, e.pos, n * 4), nq = new Int8Array(bin, e.nrm, n * 4), uq = new Uint16Array(bin, e.uv, n * 2);
    const p = new Float32Array(n * 3), nn = new Int8Array(n * 4), uv = new Float32Array(n * 2), k = 1 / 65535;
    for (let i = 0; i < n; i++) {
      p[i * 3] = pq[i * 4] * k * e.s[0] + e.lo[0]; p[i * 3 + 1] = pq[i * 4 + 2] * k * e.s[2] + e.lo[2]; p[i * 3 + 2] = -(pq[i * 4 + 1] * k * e.s[1] + e.lo[1]);
      nn[i * 4] = nq[i * 4]; nn[i * 4 + 1] = nq[i * 4 + 2]; nn[i * 4 + 2] = -nq[i * 4 + 1];
      uv[i * 2] = uq[i * 2] * k * e.us[0] + e.ulo[0]; uv[i * 2 + 1] = uq[i * 2 + 1] * k * e.us[1] + e.ulo[1];
    }
    const A = (a, s, norm) => new THREE.BufferAttribute(a, s, norm);
    const packed = (o, s, C) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new C(bin, o, n * s), s), s === 2 ? 2 : 3, 0, true);
    g.setAttribute('position', A(p, 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nn, 4), 3, 0, true)); g.setAttribute('uv', A(uv, 2));
    g.setAttribute('aCol', packed(e.col, 4, Uint8Array));
    if (e.kind === 'LM') g.setAttribute('aUv1', packed(e.uv1, 2, Uint16Array));
    else { g.setAttribute('aDay', packed(e.bd, 4, Uint8Array)); g.setAttribute('aLamp', packed(e.bl, 4, Uint8Array)); }
    g.setIndex(A(new Uint32Array(bin, e.idx, e.i), 1));
    const m = new THREE.Mesh(g, material(e.mat, e.kind));
    m.castShadow = !/bulb|glow/.test(e.mat); m.receiveShadow = !/bulb|glow/.test(e.mat); m.matrixAutoUpdate = false; m.frustumCulled = false;
    if (e.mat === 'floor') floors.push(m);
    groups[e.group].add(m);
  }

  // the garden, a panorama wrapped round the building
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: T.outdoors }, uOut: L.uOut }, toneMapped: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform sampler2D t; uniform vec3 uOut; void main(){ vec3 v = normalize(d);
      float lon = atan(-v.x, v.z), lat = asin(v.y);                       // facing south is +z here
      vec3 c = texture2D(t, vec2(.5 + clamp(lon, -1.57, 1.57) / 3.14159, clamp(.5 + lat / 1.5708, .002, .998))).rgb; gl_FragColor = vec4(c * c * 4. * uOut, 1.); }` }));
  sky.position.copy(V(11, 1.5, 1.7)); sky.updateMatrixWorld(); scene.add(sky);

  // sun, with one shadow map rendered once
  const dir = V(...meta.sun).normalize(), mid = V(11, 7, 2.5);
  const sun = new THREE.DirectionalLight(new THREE.Color(...meta.sunC), meta.sunE);
  sun.position.copy(mid).addScaledVector(dir, -30); sun.target.position.copy(mid); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13.8, right: 13.8, top: 9.5, bottom: -9.5, near: 5, far: 55 });
  sun.shadow.mapSize.set(phone ? 2048 : 4096, phone ? 2048 : 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .012; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target); sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;

  // the south wall is modelled as a skin, so give it thickness for the shadow map or sun leaks in at the seams
  const solid = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const a = i ? 2.2 + (i - 1) * 3.52 + 1.36 : -.6, b = i < 6 ? 2.2 + i * 3.52 - 1.36 : 22.6;
    const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, 6.2, .3).translate((a + b) / 2, 2.9, .16), solid); m.castShadow = true; scene.add(m); m.updateMatrixWorld();
  }

  // clock hands
  const ink = new THREE.MeshBasicMaterial({ color: 0x0a0a0b }), hands = [[.19, .022, .012], [.28, .014, .006]].map(([len, w, off]) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(.004, len + .04, w).translate(0, len / 2 - .02, 0), ink); h.position.copy(V(21.955 - off, 8.25, 3.35)); groups.main.add(h); return h;
  });

  // window panes and balustrades: clear, with a Fresnel reflection of the room
  const cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const gp = meta.glass, gv = new Float32Array(gp.length), gi = [];
  for (let i = 0; i < gp.length; i += 3) { gv[i] = gp[i]; gv[i + 1] = gp[i + 2]; gv[i + 2] = -gp[i + 1]; }
  for (let i = 0; i < gp.length / 3; i += 4) gi.push(i, i + 1, i + 2, i, i + 2, i + 3);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gv, 3)); gg.setIndex(gi); gg.computeVertexNormals();
  const glass = new THREE.Mesh(gg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { e: { value: cube.texture } },
    vertexShader: 'varying vec3 p; varying vec3 n; void main(){ p = position; n = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 p; varying vec3 n; uniform samplerCube e; void main(){ vec3 v = normalize(p - cameraPosition); vec3 m = normalize(n); if (dot(v, m) > 0.) m = -m;
      float f = .035 + .965 * pow(1. - clamp(-dot(v, m), 0., 1.), 5.); f = min(f * 1.3, .22);
      vec3 r = reflect(v, m); vec3 lo = vec3(0., 0., -14.), hi = vec3(22., 5.6, 0.), c = vec3(11., 1.9, -7.);       // parallax-corrected to the room
      vec3 k = max((hi - p) / r, (lo - p) / r); float d = max(min(min(k.x, k.y), k.z), .1); vec3 q = p + r * d - c;
      gl_FragColor = vec4(min(textureCube(e, vec3(-q.x, q.yz)).rgb, 1.) * f, f * .8 + .02); }` }));
  glass.matrixAutoUpdate = false; scene.add(glass);

  // ------------------------------------------------------------ reflections of the whole room
  const probe = new THREE.CubeCamera(.1, 200, cube); probe.position.copy(V(11, 7, 1.9)); scene.add(probe);
  const pm = new THREE.PMREMGenerator(renderer); let env;
  function relight() {
    F.uMirrorOn.value = 0; glass.visible = false; const v = [groups.roof.visible, groups.south.visible]; groups.roof.visible = groups.south.visible = true; const sk = sky.visible; sky.visible = true;
    probe.update(renderer, scene); const old = env; env = pm.fromCubemap(cube.texture); scene.environment = env.texture; old?.dispose();
    glass.visible = true; [groups.roof.visible, groups.south.visible] = v; sky.visible = sk; dirty = 3;
  }

  // ------------------------------------------------------------ post: bloom, AgX film response, grain
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }));
  comp.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .16, .6, 1.6); comp.addPass(bloom);
  const film = new ShaderPass(new THREE.RawShaderMaterial({ glslVersion: null, uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, uSeed: { value: 0 } },
    vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; uniform sampler2D tDiffuse; uniform float uSeed; varying vec2 vUv;
      #define saturate(a) clamp(a, 0., 1.)
      ${THREE.ShaderChunk.tonemapping_pars_fragment}
      ${THREE.ShaderChunk.colorspace_pars_fragment}
      void main(){ vec3 c = AgXToneMapping(texture2D(tDiffuse, vUv).rgb); c = sRGBTransferOETF(vec4(c, 1.)).rgb;
        c = mix(c, c * c * (3. - 2. * c), .42); float g = dot(c, vec3(.3, .59, .11)); c = mix(vec3(g), c, 1.12);
        vec2 q = vUv - .5; c *= 1. - .28 * dot(q, q);
        c += (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014; gl_FragColor = vec4(c, 1.); }` }));
  comp.addPass(film);
  const fxaa = new ShaderPass(FXAAShader); comp.addPass(fxaa);                        // smooths edges the HDR resolve leaves jagged

  // ------------------------------------------------------------ time of day
  let t = 0, dirty = 3, relightAt = 0;
  function setTime(v, now) {
    t = v; const d = 1 - smooth(0, .78, t), warm = smooth(0, .4, t) * (1 - smooth(.4, .8, t)), night = smooth(.35, .85, t);
    L.uDay.value.setRGB(lerp(1, 1.12, warm), lerp(1, .84, warm), lerp(1, .68, warm)).lerp(new THREE.Color(.35, .55, 1), night).multiplyScalar(Math.max(d, .012));
    L.uOut.value.copy(L.uDay.value).multiplyScalar(lerp(1, .8, night));
    L.uLamp.value = lerp(.5, 1, smooth(.05, .7, t)); L.uRef.value = lerp(.35, .16, night);
    sun.intensity = meta.sunE * (1 - smooth(.05, .5, t)); sun.color.setRGB(...meta.sunC).lerp(new THREE.Color(1, .55, .25), smooth(0, .4, t));
    film.uniforms.toneMappingExposure.value = 2 ** lerp(.2, .75, smooth(.1, .9, t)); bloom.strength = lerp(.12, .24, night);
    const min = 955 + t * 295, h = Math.floor(min / 60), mm = Math.floor(min % 60); $('clock').textContent = `${h}:${String(mm).padStart(2, '0')}`;
    hands[0].rotation.x = -(min / 720) * 2 * Math.PI * -1; hands[1].rotation.x = (min / 60) * 2 * Math.PI;
    hands.forEach(h => h.updateMatrixWorld()); dirty = 3; relightAt = now ? 1 : performance.now() + 120;
  }

  // ------------------------------------------------------------ walking. Heights and obstacles in building metres
  const EYE = 1.6, st = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, vel = { x: 0, y: 0 };
  const BLOCK = [ // x0,y0,x1,y1,level
    [0, 0, 22, .7, 0], [0, 13.45, 22, 14, 0], [0, 13.45, 22, 14, 2.9], [0, 1.4, 2.4, 9.75, 0], ...[13.5, 15.35, 17.2, 19.05].map(x => [x - .52, 1.55, x + .52, 6.4, 0]),
    ...[7, 10.9].flatMap(x => [3.05, 6.75].map(y => [x - 1.55, y - .95, x + 1.55, y + .95, 0])), [13.8, 7.3, 17.8, 8.7, 0], [12.3, 9.0, 13.3, 10, 0], [2.6, 9.0, 5.7, 10.6, 0], [2.9, 6.9, 5.3, 8.0, 0], [3.65, 8.4, 4.45, 9.1, 0],
    ...[3.2, 6.6, 12.4, 17].map(x => [x - .6, 11.2, x + .6, 12.3, 2.9]), [9.1, 12.8, 9.9, 13.5, 0], [20.9, 6.3, 22, 7.2, 0], ...[3.96, 7.48, 11, 14.52, 18.04].map(x => [x - .25, 10.87, x + .25, 11.37, 0])];
  const S0 = 16.38, S1 = 20.7, ramp = x => clamp((x - S0) / (S1 - S0), 0, 1) * 2.9;
  function ground(x, y, from) {
    const c = [];
    if (x > .3 && x < 21.7 && y > .3 && y < 13.7) {
      const onStair = x >= S0 && x < S1 && y > 9.9 && y < 10.75;
      if (onStair) c.push(ramp(x));
      if (!(x > S0 && x < 20.9 && y > 9.6 && y < 11.05 && ramp(x) < 2.2)) c.push(0);
      if (y > 11.3 || (x > 20.5 && y > 9.95)) c.push(2.9);
    }
    const ok = c.filter(h => Math.abs(h - from) < .45).sort((a, b) => Math.abs(b - from) - Math.abs(a - from)); if (!ok.length) return null;
    const h = ok[0]; return BLOCK.some(b => Math.abs(b[4] - h) < .3 && x > b[0] && x < b[2] && y > b[1] && y < b[3]) ? null : h;
  }
  function step(dx, dy) {
    const free = ground(st.x, st.y, st.z) !== null;
    for (const [ax, ay] of [[dx, dy], [dx, 0], [0, dy]]) { const h = ground(st.x + ax, st.y + ay, st.z); if (h !== null || !free) { st.x = clamp(st.x + ax, .4, 21.6); st.y = clamp(st.y + ay, .75, 13.4); if (h !== null) st.z = h; return true; } }
    return false;
  }

  // ------------------------------------------------------------ cameras
  let mode = 'walk', fly = null, at = null, eye = EYE, plan = { az: innerWidth < innerHeight ? -1.45 : -.16, el: 1.02, r: 35 }, fovNow = 60, walkTo = null;
  const lookDir = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const pose = v => { const p = V(...v.pos), d = V(...v.look).sub(p); return { p, yaw: Math.atan2(d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), z: v.pos[2] }; };
  const planPose = () => { const c = V(11, 6.2, 0), p = c.clone().add(new THREE.Vector3(Math.sin(plan.az) * Math.cos(plan.el), Math.sin(plan.el), Math.cos(plan.az) * Math.cos(plan.el)).multiplyScalar(plan.r * Math.max(1, (Math.abs(Math.sin(plan.az)) > .7 ? .85 : 1.45) / cam.aspect))); const d = c.sub(p); return { p, yaw: Math.atan2(d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) }; };
  const here = () => ({ p: cam.position.clone(), yaw: st.yaw, pitch: st.pitch });
  const vfov169 = h => 2 * Math.atan(Math.tan(degToRad(h) / 2) * 9 / 16) * 180 / Math.PI;
  function fov() {
    if (mode === 'plan') return 36;
    const h = at?.hfov ?? 72, v = vfov169(h); if (cam.aspect > 16 / 9) return 2 * Math.atan(Math.tan(degToRad(h) / 2) / cam.aspect) * 180 / Math.PI;
    return tracedOn ? v : Math.max(v, 2 * Math.atan(Math.tan(degToRad(h) / 2) * Math.min(1, 9 / 16 / Math.sqrt(cam.aspect * 9 / 16))) * 180 / Math.PI);
  }
  function goTo(v) {
    if (mode === 'plan') leavePlan(); showStill(false); const b = pose(v); b.yaw = st.yaw + Math.atan2(Math.sin(b.yaw - st.yaw), Math.cos(b.yaw - st.yaw));
    fly = { a: here(), b, s: 0, dur: calm ? .01 : 1.9, end() { st.x = v.pos[0]; st.y = v.pos[1]; st.z = v.pos[1] > 11 && v.pos[2] > 3 ? 2.9 : 0; eye = v.pos[2] - st.z; at = v; ui(); } };
    at = null; walkTo = null; tween(v.id === 'evening' ? .93 : t > .3 ? 0 : t); ui(v);
  }
  let tw = null; const tween = to => { if (Math.abs(to - t) > .001) tw = { from: t, to, s: 0 }; };
  function leavePlan() { mode = 'walk'; groups.roof.visible = sky.visible = true; document.body.classList.remove('plan'); $('labels').hidden = true; $('plan').setAttribute('aria-pressed', false); dirty = 3; }
  let before;
  $('plan').onclick = () => {
    if (mode === 'plan') { leavePlan(); const b = before; fly = { a: here(), b, s: 0, dur: calm ? .01 : 1.6, end() { ui(); } }; return; }
    showStill(false); before = here(); mode = 'plan'; at = null; walkTo = null; $('plan').setAttribute('aria-pressed', true); groups.roof.visible = sky.visible = false; document.body.classList.add('plan');
    const b = planPose(); b.yaw = st.yaw + Math.atan2(Math.sin(b.yaw - st.yaw), Math.cos(b.yaw - st.yaw)); fly = { a: here(), b, s: 0, dur: calm ? .01 : 1.8, plan: true, end() { $('labels').hidden = false; } }; ui(); hint(`Drag to turn the plan, ${phone ? 'pinch' : 'scroll'} to zoom, choose a label to go there`);
  };

  // ------------------------------------------------------------ interface
  const views = meta.views; let tracedOn = false;
  $('views').innerHTML = views.map((v, i) => `<button id="v-${v.id}">${v.name}</button>`).join('');
  views.forEach(v => $('v-' + v.id).onclick = () => goTo(v));
  function ui(target) {
    const a = target || at; views.forEach(v => $('v-' + v.id).setAttribute('aria-pressed', a === v));
    $('traced').disabled = !at; $('traced').title = at ? '' : 'Choose a viewpoint first'; $('traced').setAttribute('aria-pressed', tracedOn);
  }
  function showStill(on) { tracedOn = on; $('still').classList.toggle('on', on); dirty = 3; ui(); }
  $('traced').onclick = async () => {
    if (tracedOn) return showStill(false); const v = at; if (!v) return; const im = $('still'); im.src = `assets/still-${v.id}.jpg`; im.alt = `Path-traced render: ${v.name}`;
    try { await im.decode(); } catch { return hint('That render did not load'); } if (at === v) { const p = pose(v); st.yaw = p.yaw; st.pitch = p.pitch; showStill(true); }
  };
  $('time').oninput = e => { tw = null; if (tracedOn) showStill(false); setTime(+e.target.value); };
  let ht; function hint(s) { $('hint').textContent = s; $('hint').classList.remove('off'); clearTimeout(ht); ht = setTimeout(() => $('hint').classList.add('off'), 6500); }

  const LAB = [['study', 'Study tables', '4 tables, 24 seats', 8.95, 4.9, 1.2], ['stacks', 'Low stacks', '4 rows, 1.4 m high', 16.3, 3.4, 1.6], ['nook', 'Reading steps and rug', '3 tiers, 8 m long', 2.4, 6.2, 1.2], ['desk', 'Front desk', 'faces the entrance', 15.6, 7.4, 1.2], ['door', 'Entrance', 'double doors', 21.2, 7.6, 2.3], ['overview', 'Upper gallery', 'wall shelving on both levels', 9.5, 12.2, 3.2], ['stair', 'Stair', '17 risers to the gallery', 18.2, 10.6, 1.8]];
  $('labels').innerHTML = LAB.map(l => `<button id="l-${l[0]}">${l[1]}<span>${l[2]}</span></button>`).join('') + '<em>22 m</em><em>14 m</em>';
  const EXTRA = { desk: { id: 'desk', pos: [19.6, 7.2, 1.6], look: [14.5, 8.4, 1.1], hfov: 72 }, door: { id: 'door', pos: [18.6, 9.2, 1.6], look: [22, 7.6, 1.8], hfov: 72 }, stair: { id: 'stair', pos: [15.3, 10.2, 1.6], look: [20.5, 10.6, 2.3], hfov: 72 } };
  LAB.forEach(l => $('l-' + l[0]).onclick = () => { const v = views.find(v => v.id === l[0]) || EXTRA[l[0]]; goTo(v); });
  const tags = [...$('labels').children], tagPos = [...LAB.map(l => V(l[3], l[4], l[5])), V(11, -.9, 0), V(-.9, 7, 0)];
  // dimension lines, shown only on the plan
  const dim = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[0, -.9], [22, -.9], [0, -1.15], [0, -.65], [22, -1.15], [22, -.65], [-.9, 0], [-.9, 14], [-1.15, 0], [-.65, 0], [-1.15, 14], [-.65, 14]].map(p => V(p[0], p[1], .02))), new THREE.LineBasicMaterial({ color: 0xf0e9d9 })); dim.visible = false; scene.add(dim);

  // ------------------------------------------------------------ input
  const keys = new Set(), ptr = new Map(); let moved = 0, pinch = 0;
  const drop = () => { if (tracedOn) showStill(false); if (at) { at = null; ui(); } };
  addEventListener('keydown', e => { if (e.target.matches('input') || e.ctrlKey || e.metaKey) return; if (/^(Key[WASDQE]|Arrow|Shift)/.test(e.code)) { if (e.code.startsWith('Arrow')) { if (e.target.closest('#dock')) return; e.preventDefault(); } keys.add(e.code); dirty = 3; } });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  stage.addEventListener('pointerdown', e => { stage.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; stage.focus({ preventScroll: true }); });
  stage.addEventListener('pointermove', e => {
    const o = ptr.get(e.pointerId); if (!o || fly) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; moved += Math.abs(dx) + Math.abs(dy); ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom((pinch - d) * 2.2); pinch = d; return; }
    if (moved < 4) return; dirty = 3;
    if (mode === 'plan') { plan.az -= dx * .005; plan.el = clamp(plan.el + dy * .004, .5, 1.5); return; }
    drop(); const k = degToRad(cam.fov) / stage.clientHeight; st.yaw -= dx * k; st.pitch = clamp(st.pitch + dy * k, -1.35, 1.35);
  });
  const up = e => {
    if (!ptr.delete(e.pointerId) || e.type !== 'pointerup' || moved > 6 || fly || mode === 'plan') return;
    // tap the floor to walk there
    const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); const hit = r.intersectObjects(floors)[0];
    if (hit && Math.abs(hit.point.y - st.z) < .3) { drop(); walkTo = [hit.point.x, -hit.point.z]; dirty = 3; }
  };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  function zoom(d) { dirty = 3; if (mode === 'plan') { plan.r = clamp(plan.r * (1 + d * .001), 12, 48); return; } if (fly) return; drop(); const k = clamp(-d * .004, -.6, .6); step(Math.sin(st.yaw) * k, Math.cos(st.yaw) * k); }
  stage.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY); }, { passive: false });

  // ------------------------------------------------------------ mirrored view for the polished floor
  const mc = new THREE.PerspectiveCamera();
  function reflectFloor() {
    if (!mirrorOK || mode === 'plan' || cam.position.y > 2.9 + 3) { F.uMirrorOn.value = 0; return; }
    const d = cam.getWorldDirection(new THREE.Vector3()), p = cam.position, u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    mc.position.set(p.x, -p.y, p.z); mc.up.set(-u.x, u.y, -u.z); mc.lookAt(p.x + d.x, -(p.y + d.y), p.z + d.z); mc.projectionMatrix.copy(cam.projectionMatrix); mc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); mc.updateMatrixWorld();
    F.uMirror.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse);
    F.uMirrorOn.value = 0; floors.forEach(f => f.visible = false); glass.visible = false;
    renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, mc); renderer.setRenderTarget(null);
    floors.forEach(f => f.visible = true); glass.visible = true; F.uMirrorOn.value = 1;
  }

  // ------------------------------------------------------------ frame loop: draws only when something changed
  let scale = Math.min(devicePixelRatio, phone ? 1.5 : 2), mirrorOK = true, slow = 0, last = 0;
  function size() {
    const w = innerWidth, h = innerHeight; cam.aspect = w / h; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); comp.setPixelRatio(scale); comp.setSize(w, h); fxaa.uniforms.resolution.value.set(1 / (w * scale), 1 / (h * scale));
    mirror.setSize(Math.max(64, w * scale >> 1), Math.max(64, h * scale >> 1)); dirty = 3;
  }
  addEventListener('resize', size); size();
  const e3 = new THREE.Euler(0, 0, 0, 'YXZ');
  function tick(now) {
    requestAnimationFrame(tick); const raw = now - last, dt = Math.min(raw / 1000, .05); last = now;
    if (tw) { tw.s = Math.min(1, tw.s + dt / (calm ? .01 : 2.2)); const v = lerp(tw.from, tw.to, smooth(0, 1, tw.s)); $('time').value = v; setTime(v); if (tw.s === 1) tw = null; }
    if (fly) {
      fly.s = Math.min(1, fly.s + dt / fly.dur); const k = smooth(0, 1, fly.s), { a, b } = fly; cam.position.lerpVectors(a.p, b.p, k); st.yaw = lerp(a.yaw, b.yaw, k); st.pitch = lerp(a.pitch, b.pitch, k); dirty = 3;
      if (fly.s === 1) { const f = fly; fly = null; f.end?.(); }
    } else if (mode === 'plan') { const p = planPose(); cam.position.copy(p.p); st.yaw = p.yaw; st.pitch = p.pitch; }
    else {
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3.6 : 1.9; let f = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')), s = keys.has('KeyD') - keys.has('KeyA');
      const turn = (keys.has('ArrowRight') || keys.has('KeyE')) - (keys.has('ArrowLeft') || keys.has('KeyQ')); if (turn) { drop(); st.yaw += turn * dt * 1.5; dirty = 3; }
      let wx = (Math.sin(st.yaw) * f + Math.cos(st.yaw) * s) * run, wy = (Math.cos(st.yaw) * f - Math.sin(st.yaw) * s) * run;
      if (f || s) { walkTo = null; drop(); } else if (walkTo) { const dx = walkTo[0] - st.x, dy = walkTo[1] - st.y, d = Math.hypot(dx, dy); if (d < .15) walkTo = null; else { const q = Math.min(2.4, d * 2 + .4) / d; wx = dx * q; wy = dy * q; } }
      const ease = 1 - Math.exp(-dt * 9); vel.x += (wx - vel.x) * ease; vel.y += (wy - vel.y) * ease;
      if (Math.hypot(vel.x, vel.y) > .01) { if (!step(vel.x * dt, vel.y * dt)) { vel.x = vel.y = 0; walkTo = null; } if (!at) eye += (EYE - eye) * ease * .5; dirty = 3; } 
      cam.position.lerp(V(st.x, st.y, st.z + eye), at ? 1 : 1 - Math.exp(-dt * 14)); if (cam.position.distanceTo(V(st.x, st.y, st.z + eye)) > .002) dirty = 3;
    }
    const fv = fov(); if (Math.abs(fv - fovNow) > .02) { fovNow += (fv - fovNow) * (calm || !at && !fly && mode !== 'plan' ? 1 : 1 - Math.exp(-dt * 5)); dirty = 3; }
    if (relightAt && now > relightAt && !(tw && now - relightAt < 90)) { relightAt = 0; relight(); }
    if (dirty <= 0 || document.hidden) { slow = 0; return; } dirty--;
    e3.set(st.pitch, -st.yaw, 0); cam.quaternion.setFromEuler(e3); cam.fov = fovNow; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    dim.visible = mode === 'plan'; reflectFloor(); film.uniforms.uSeed.value = now % 97; comp.render();
    if (mode === 'plan' && !$('labels').hidden) tags.forEach((el, i) => { const q = tagPos[i].clone().project(cam); el.style.transform = `translate(${((q.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - q.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-50%)`; });
    // step quality down on slow machines: resolution first, then the mirror pass
    slow = raw > 38 && raw < 1500 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 24 && !location.hash.includes('hq')) { slow = 0; if (scale > 1) scale = Math.max(1, scale * .75); else if (mirrorOK) mirrorOK = false; else if (scale > .6) scale = .6; size(); }
  }

  L.uDayMax.value = 1; const o = views[0], p0 = pose(o); Object.assign(st, { x: o.pos[0], y: o.pos[1], z: 2.9, yaw: p0.yaw, pitch: p0.pitch }); eye = o.pos[2] - 2.9; at = o; cam.position.copy(p0.p); cam.updateMatrixWorld(); fovNow = fov();
  // the two bakes are scaled separately for lightmaps and vertices, so put each scale on its own materials
  for (const k in mats) { const lm = k.endsWith('LM'), was = mats[k].onBeforeCompile; mats[k].onBeforeCompile = s => { was(s); s.uniforms.uDayMax = { value: lm ? meta.dayMax : meta.vDayMax }; s.uniforms.uLampMax = { value: lm ? meta.lampsMax : meta.vLampsMax }; }; }
  setTime(0, true); relight(); relight(); ui();
  self.library = { goTo, views, setTime, st, cam, relight, step, ground, get mode() { return mode; }, get idle() { return !fly && !tw && dirty <= 0; } };
  requestAnimationFrame(n => { last = n; tick(n); });
  setTimeout(() => { $('still').classList.remove('on'); $('load').remove(); $('dock').classList.remove('wait'); hint(phone ? 'Drag to look, tap the floor to walk' : 'Drag to look, W A S D or click the floor to walk'); }, 250);
}

main().catch(e => { console.error(e); $('loadmsg').textContent = e.message?.includes('WebGL') ? 'This browser could not start 3D graphics. The picture above is a render of the library.' : 'The library did not load. Check your connection and reload the page.'; });
