// 하늘·구름·햇빛·별 (엔딩 때 노을→밤으로 바뀜)
import { THREE, scene, renderer, camera, rand, seeded } from './core.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

// 낮 하늘: 쨍한 파랑 말고 살짝 흐린 날씨 같은 파랑
const DAY = { top: new THREE.Color(0x4f86c4), horizon: new THREE.Color(0xd3dde4), bottom: new THREE.Color(0x8d9c84), sun: new THREE.Color(0xfff2d6) };
const SUNSET = { top: new THREE.Color(0x3a3f9e), horizon: new THREE.Color(0xff9e6b), bottom: new THREE.Color(0x6b4a6e), sun: new THREE.Color(0xffc28a) };
const NIGHT = { top: new THREE.Color(0x070a24), horizon: new THREE.Color(0x2b2a6b), bottom: new THREE.Color(0x10122e), sun: new THREE.Color(0x9fb4ff) };

const uni = {
  top: { value: DAY.top.clone() }, horizon: { value: DAY.horizon.clone() }, bottom: { value: DAY.bottom.clone() },
  sunDir: { value: new THREE.Vector3(0.5, 0.62, 0.35).normalize() }, sunColor: { value: DAY.sun.clone() },
};
const skyMat = new THREE.ShaderMaterial({
  uniforms: uni, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: /* glsl */`
    varying vec3 vDir;
    void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform vec3 top, horizon, bottom, sunDir, sunColor;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      vec3 c = d.y > 0.0 ? mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.5)) : mix(horizon, bottom, pow(clamp(-d.y * 3.0, 0.0, 1.0), 0.6));
      float s = max(dot(d, normalize(sunDir)), 0.0);
      c += sunColor * (pow(s, 900.0) * 1.6 + pow(s, 14.0) * 0.22);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat);
sky.renderOrder = -10;
scene.add(sky);

scene.fog = new THREE.Fog(DAY.horizon.clone(), 110, 360);

// 별 (엔딩용)
const starGeo = new THREE.BufferGeometry();
{
  const n = 1400, p = new Float32Array(n * 3), r = seeded(7);
  for (let i = 0; i < n; i++) {
    const u = r() * Math.PI * 2, v = Math.acos(r() * 0.95);
    p[i * 3] = Math.sin(v) * Math.cos(u) * 900; p[i * 3 + 1] = Math.cos(v) * 900; p[i * 3 + 2] = Math.sin(v) * Math.sin(u) * 900;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
}
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
stars.frustumCulled = false;
scene.add(stars);

// 빛
export const hemi = new THREE.HemisphereLight(0xdfe8ef, 0x6a7456, 1.15);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff3e0, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 260 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
scene.add(sun, sun.target);

// 몽글몽글 구름
const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xe4eef6, emissiveIntensity: 0.45, fog: false });
const clouds = [];
{
  const r = seeded(42);
  for (let i = 0; i < 26; i++) {
    const bits = [];
    const n = 5 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const g = new THREE.IcosahedronGeometry(4 + r() * 4.5, 2);
      g.translate((r() - 0.5) * 22, (r() - 0.3) * 4, (r() - 0.5) * 9);
      bits.push(g);
    }
    const geo = mergeGeometries(bits);
    geo.scale(1, 0.62, 1);
    const m = new THREE.Mesh(geo, cloudMat);
    const ang = r() * Math.PI * 2, dist = 90 + r() * 360;
    m.position.set(Math.cos(ang) * dist, 75 + r() * 55, Math.sin(ang) * dist);
    m.rotation.y = r() * Math.PI;
    scene.add(m);
    clouds.push(m);
  }
}

const _c = new THREE.Color();
let mood = 0;
export function setSkyMood(t) { // 0 낮 → 0.5 노을 → 1 밤
  mood = t;
  const a = t < 0.5 ? DAY : SUNSET, b = t < 0.5 ? SUNSET : NIGHT, k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
  for (const key of ['top', 'horizon', 'bottom']) uni[key].value.copy(a[key]).lerp(b[key], k);
  uni.sunColor.value.copy(a.sun).lerp(b.sun, k);
  scene.fog.color.copy(uni.horizon.value);
  hemi.intensity = 1.15 - t * 0.75;
  sun.intensity = 2.6 - t * 2.0;
  sun.color.copy(_c.set(0xfff3e0).lerp(new THREE.Color(0xff9b6b), Math.min(1, t * 2)));
  stars.material.opacity = Math.max(0, (t - 0.55) / 0.45);
  cloudMat.emissiveIntensity = 0.45 - t * 0.35;
  scene.environmentIntensity = 0.5 - t * 0.3;
}
export const getSkyMood = () => mood;

export function updateSky(dt, focus) {
  sky.position.copy(camera.position);
  stars.position.copy(camera.position);
  for (const c of clouds) {
    c.position.x += dt * 2.2;
    if (c.position.x > 480) c.position.x -= 960;
  }
  sun.position.copy(focus).addScaledVector(uni.sunDir.value, 120);
  sun.target.position.copy(focus);
}
