import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GestureController } from './gestures.js?v=13';
import {
  createDefaultPhotoItems,
  loadFolderPhotoItems,
} from './photos.js?v=13';

// --- DOM Elements ---
const container = document.getElementById('canvas-container');
const loadingOverlay = document.getElementById('loading-overlay');
const btnCamera = document.getElementById('btn-camera');
const btnCloseCam = document.getElementById('btn-close-cam');
const btnToggleState = document.getElementById('btn-toggle-state');
const btnSound = document.getElementById('btn-sound');
const webcamPanel = document.getElementById('webcam-panel');
const webcamVideo = document.getElementById('webcam-video');
const handOverlay = document.getElementById('hand-overlay');
const detectedLabel = document.getElementById('detected-gesture-label');
const photoCaptionEl = document.getElementById('photo-caption');
const photoCaptionText = document.getElementById('photo-caption-text');

// --- Audio Chime & Music-Box BGM Helper (Web Audio API) ---
class HolidayChime {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.bgmGain = null;
    this.bgmTimer = null;
    this.stepIndex = 0;

    // Gentle music-box arrangement: "Jingle Bells" + "We Wish You a Merry Christmas" (freq Hz, beats)
    const N = {
      C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
      C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
    };
    this.melody = [
      // Jingle Bells chorus
      [N.E5, 1, N.C4], [N.E5, 1, 0], [N.E5, 2, N.G4],
      [N.E5, 1, N.C4], [N.E5, 1, 0], [N.E5, 2, N.G4],
      [N.E5, 1, N.C4], [N.G5, 1, 0], [N.C5, 1.5, N.G4], [N.D5, 0.5, 0], [N.E5, 4, N.C4],
      [N.F5, 1, N.F4], [N.F5, 1, 0], [N.F5, 1.5, N.A4], [N.F5, 0.5, 0],
      [N.F5, 1, N.C4], [N.E5, 1, 0], [N.E5, 1, N.G4], [N.E5, 0.5, 0], [N.E5, 0.5, 0],
      [N.E5, 1, N.G4], [N.D5, 1, 0], [N.D5, 1, N.B4], [N.E5, 1, 0], [N.D5, 2, N.G4], [N.G5, 2, 0],
      [N.E5, 1, N.C4], [N.E5, 1, 0], [N.E5, 2, N.G4],
      [N.E5, 1, N.C4], [N.E5, 1, 0], [N.E5, 2, N.G4],
      [N.E5, 1, N.C4], [N.G5, 1, 0], [N.C5, 1.5, N.G4], [N.D5, 0.5, 0], [N.E5, 4, N.C4],
      [N.F5, 1, N.F4], [N.F5, 1, 0], [N.F5, 1.5, N.A4], [N.F5, 0.5, 0],
      [N.F5, 1, N.C4], [N.E5, 1, 0], [N.E5, 1, N.G4], [N.E5, 0.5, 0], [N.E5, 0.5, 0],
      [N.G5, 1, N.G4], [N.G5, 1, 0], [N.F5, 1, N.B4], [N.D5, 1, 0], [N.C5, 4, N.C4],
      // We Wish You a Merry Christmas
      [N.G4, 1, N.C4], [N.C5, 1, N.E4], [N.C5, 0.5, 0], [N.D5, 0.5, 0], [N.C5, 0.5, 0], [N.B4, 0.5, 0],
      [N.A4, 1, N.F4], [N.A4, 1, 0], [N.A4, 1, N.C4],
      [N.D5, 1, N.G4], [N.D5, 0.5, 0], [N.E5, 0.5, 0], [N.D5, 0.5, 0], [N.C5, 0.5, 0],
      [N.B4, 1, N.G4], [N.G4, 1, 0], [N.G4, 1, 0],
      [N.E5, 1, N.C4], [N.E5, 0.5, 0], [N.F5, 0.5, 0], [N.E5, 0.5, 0], [N.D5, 0.5, 0],
      [N.C5, 1, N.A4], [N.A4, 1, 0], [N.G4, 0.5, 0], [N.G4, 0.5, 0],
      [N.A4, 1, N.F4], [N.D5, 1, N.G4], [N.B4, 1, 0], [N.C5, 3, N.C4],
    ];
    this.beatMs = 360;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      if (!this.ctx) {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.startBgm();
    } else {
      this.stopBgm();
    }
    return this.enabled;
  }

  playMusicBoxNote(freq, durationSec, volume = 0.045) {
    if (!this.enabled || !this.ctx || !this.bgmGain || !freq) return;
    const now = this.ctx.currentTime;

    // Fundamental sine + soft bell harmonic overtone (2x)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = this.ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);

    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(durationSec * 1.4, 0.55));

    osc1.connect(noteGain);
    osc2.connect(overtoneGain);
    overtoneGain.connect(noteGain);
    noteGain.connect(this.bgmGain);

    const stopAt = now + Math.max(durationSec * 1.45, 0.6);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  startBgm() {
    if (!this.ctx) return;
    if (this.bgmGain) {
      try { this.bgmGain.disconnect(); } catch {}
    }
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    this.bgmGain.connect(this.ctx.destination);

    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }

    const scheduleNext = () => {
      if (!this.enabled) return;
      const [melodyFreq, beats, bassFreq] = this.melody[this.stepIndex];
      const durSec = (beats * this.beatMs) / 1000;
      this.playMusicBoxNote(melodyFreq, durSec, 0.042);
      if (bassFreq) {
        this.playMusicBoxNote(bassFreq, durSec * 1.6, 0.022);
      }
      this.stepIndex = (this.stepIndex + 1) % this.melody.length;
      this.bgmTimer = setTimeout(scheduleNext, beats * this.beatMs);
    };

    scheduleNext();
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.bgmGain && this.ctx) {
      try {
        this.bgmGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.bgmGain.disconnect();
      } catch {}
      this.bgmGain = null;
    }
  }

  playNotes(freqs = [523.25, 659.25, 783.99]) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.7);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.75);
    });
  }
}

const chime = new HolidayChime();

// --- Three.js Scene Setup ---
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x040711, 0.018);

const camera = new THREE.PerspectiveCamera(
  52,
  window.innerWidth / window.innerHeight,
  0.1,
  150
);
camera.position.set(0, 2.2, 19.2);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 7;
controls.maxDistance = 30;
controls.target.set(0, 1.35, 0);

// Post-processing Bloom
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.9,
  0.55,
  0.86
);
composer.addPass(bloomPass);

// Lighting for 3D Polaroids & Star
scene.add(new THREE.AmbientLight(0xffffff, 0.85));
const warmLight = new THREE.PointLight(0xfde68a, 2.2, 30);
warmLight.position.set(0, 7.5, 4);
scene.add(warmLight);

// Root group that rotates with hand/auto-spin
const worldGroup = new THREE.Group();
scene.add(worldGroup);

// --- 1. Particle Christmas Tree ---
const PARTICLE_COUNT = 5400;
const treePositions = new Float32Array(PARTICLE_COUNT * 3);
const galaxyPositions = new Float32Array(PARTICLE_COUNT * 3);
const colors = new Float32Array(PARTICLE_COUNT * 3);
const sizes = new Float32Array(PARTICLE_COUNT);
const phases = new Float32Array(PARTICLE_COUNT);

const cEmerald = new THREE.Color('#10b981');
const cDeepPine = new THREE.Color('#047857');
const cMint = new THREE.Color('#6ee7b7');
const cGold = new THREE.Color('#fde047');
const cAmber = new THREE.Color('#f59e0b');
const cRuby = new THREE.Color('#fb7185');
const cSapphire = new THREE.Color('#60a5fa');
const cPearl = new THREE.Color('#f8fafc');

const TREE_HEIGHT = 11.2;
const TREE_BASE_Y = -4.8;
const TREE_MAX_RADIUS = 4.3;

for (let i = 0; i < PARTICLE_COUNT; i++) {
  const i3 = i * 3;
  let tx = 0,
    ty = 0,
    tz = 0;
  let col = cEmerald;
  let size = 1.0;

  if (i < 3750) {
    // Main foliage cone with layered branch tiers
    const t = Math.pow(Math.random(), 0.78); // denser near bottom
    ty = TREE_BASE_Y + t * TREE_HEIGHT;
    const tierWave = 1 + 0.16 * Math.sin(t * Math.PI * 10);
    const maxR = (1 - t) * TREE_MAX_RADIUS * tierWave;
    const r = maxR * (0.32 + 0.68 * Math.sqrt(Math.random()));
    const angle = Math.random() * Math.PI * 2;
    tx = Math.cos(angle) * r;
    tz = Math.sin(angle) * r;

    const mixVal = Math.random();
    if (mixVal < 0.52) col = cEmerald;
    else if (mixVal < 0.85) col = cDeepPine;
    else if (mixVal < 0.96) col = cMint;
    else col = cGold;

    size = 0.75 + Math.random() * 0.9;
  } else if (i < 4700) {
    // Golden spiral garland
    const t = (i - 3750) / 950;
    const angle = t * Math.PI * 13; // 6.5 turns
    const radius = (1 - t) * (TREE_MAX_RADIUS + 0.25) + 0.12;
    ty = TREE_BASE_Y + t * TREE_HEIGHT + (Math.random() - 0.5) * 0.18;
    tx = Math.cos(angle) * radius + (Math.random() - 0.5) * 0.16;
    tz = Math.sin(angle) * radius + (Math.random() - 0.5) * 0.16;
    col = Math.random() > 0.35 ? cGold : cAmber;
    size = 1.15 + Math.random() * 0.8;
  } else if (i < 5180) {
    // Colorful ornaments
    const t = Math.random() * 0.92;
    const angle = Math.random() * Math.PI * 2;
    const radius = (1 - t) * TREE_MAX_RADIUS * (0.85 + Math.random() * 0.2);
    ty = TREE_BASE_Y + t * TREE_HEIGHT;
    tx = Math.cos(angle) * radius;
    tz = Math.sin(angle) * radius;

    const palette = [cRuby, cGold, cSapphire, cPearl];
    col = palette[i % palette.length];
    size = 1.9 + Math.random() * 1.1;
  } else {
    // Topper star particle cluster
    const u = Math.random() * Math.PI * 2;
    const v = Math.acos(2 * Math.random() - 1);
    const spike = (i % 5 === 0 ? 1.15 : 0.45) * Math.random();
    tx = Math.sin(v) * Math.cos(u) * spike;
    ty = TREE_BASE_Y + TREE_HEIGHT + 0.55 + Math.cos(v) * spike;
    tz = Math.sin(v) * Math.sin(u) * spike;
    col = Math.random() > 0.25 ? cGold : cPearl;
    size = 1.5 + Math.random() * 1.3;
  }

  treePositions[i3] = tx;
  treePositions[i3 + 1] = ty;
  treePositions[i3 + 2] = tz;

  // Dispersed Galaxy Cloud Position
  const gRadius = 6.5 + Math.pow(Math.random(), 0.7) * 14.5;
  const gTheta = Math.random() * Math.PI * 2;
  const gPhi = Math.acos(2 * Math.random() - 1);
  galaxyPositions[i3] = gRadius * Math.sin(gPhi) * Math.cos(gTheta);
  galaxyPositions[i3 + 1] = gRadius * Math.cos(gPhi) * 0.65 + 0.5;
  galaxyPositions[i3 + 2] = gRadius * Math.sin(gPhi) * Math.sin(gTheta);

  colors[i3] = col.r;
  colors[i3 + 1] = col.g;
  colors[i3 + 2] = col.b;
  sizes[i] = size;
  phases[i] = Math.random() * Math.PI * 2;
}

const treeGeometry = new THREE.BufferGeometry();
treeGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(treePositions), 3));
treeGeometry.setAttribute('aTreePos', new THREE.BufferAttribute(treePositions, 3));
treeGeometry.setAttribute('aGalaxyPos', new THREE.BufferAttribute(galaxyPositions, 3));
treeGeometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
treeGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
treeGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

const treeMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  uniforms: {
    uTime: { value: 0 },
    uMorph: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
  },
  vertexShader: `
    attribute vec3 aTreePos;
    attribute vec3 aGalaxyPos;
    attribute vec3 aColor;
    attribute float aSize;
    attribute float aPhase;

    uniform float uTime;
    uniform float uMorph;
    uniform float uPixelRatio;

    varying vec3 vColor;
    varying float vAlpha;

    void main() {
      // Smooth cubic ease
      float m = smoothstep(0.0, 1.0, uMorph);
      vec3 pos = mix(aTreePos, aGalaxyPos, m);

      // Swirl vortex during transition
      float swirl = sin(m * 3.14159265) * 2.4;
      float c = cos(swirl);
      float s = sin(swirl);
      pos.xz = mat2(c, -s, s, c) * pos.xz;

      // Gentle breathing float
      pos.y += sin(uTime * 1.4 + aPhase) * (0.04 + 0.14 * m);

      vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mvPosition;

      float twinkle = 0.72 + 0.28 * sin(uTime * 2.6 + aPhase * 3.0);
      gl_PointSize = aSize * (63.0 * uPixelRatio / max(-mvPosition.z, 1.0)) * twinkle;

      vColor = aColor;
      vAlpha = twinkle;
    }
  `,
  fragmentShader: `
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
      float d = length(gl_PointCoord - vec2(0.5));
      if (d > 0.5) discard;
      float glow = pow(1.0 - d * 2.0, 1.8);
      gl_FragColor = vec4(vColor * 1.85, glow * vAlpha);
    }
  `,
});

const treePoints = new THREE.Points(treeGeometry, treeMaterial);
worldGroup.add(treePoints);

// --- 2. Radiant 3D Topper Star ---
const starShape = new THREE.Shape();
const starPoints = 5;
for (let i = 0; i < starPoints * 2; i++) {
  const r = i % 2 === 0 ? 0.72 : 0.30;
  const a = (i * Math.PI) / starPoints - Math.PI / 2;
  const x = Math.cos(a) * r;
  const y = Math.sin(a) * r;
  if (i === 0) starShape.moveTo(x, y);
  else starShape.lineTo(x, y);
}
starShape.closePath();

const starGeo = new THREE.ExtrudeGeometry(starShape, {
  depth: 0.16,
  bevelEnabled: true,
  bevelThickness: 0.05,
  bevelSize: 0.04,
  bevelSegments: 2,
});
starGeo.center();
const starMat = new THREE.MeshStandardMaterial({
  color: 0xfef08a,
  emissive: 0xf59e0b,
  emissiveIntensity: 1.8,
  roughness: 0.2,
  metalness: 0.7,
});
const topperStar = new THREE.Mesh(starGeo, starMat);
topperStar.position.set(0, TREE_BASE_Y + TREE_HEIGHT + 0.55, 0);
worldGroup.add(topperStar);

// --- 2b. "Merry Christmas" 2x Large Topper Title ---
function createMerryChristmasSprite() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.shadowColor = 'rgba(251, 191, 36, 0.85)';
  ctx.shadowBlur = 32;

  const grad = ctx.createLinearGradient(260, 80, 1788, 432);
  grad.addColorStop(0, '#fffbeb');
  grad.addColorStop(0.5, '#fde047');
  grad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = grad;

  ctx.font = 'italic 700 164px "Georgia", "Times New Roman", serif';
  ctx.fillText('Merry Christmas', c.width / 2, c.height / 2 + 6);

  ctx.shadowBlur = 16;
  ctx.font = '76px sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText('✦', 165, c.height / 2 + 4);
  ctx.fillText('✦', c.width - 165, c.height / 2 + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(12.6, 3.15, 1);
  return sprite;
}

const merryTitleSprite = createMerryChristmasSprite();
merryTitleSprite.position.set(0, TREE_BASE_Y + TREE_HEIGHT + 2.45, 0);
worldGroup.add(merryTitleSprite);

// --- 3. Ambient Falling Snow (6-pointed Snowflake Texture) ---
function createSnowflakeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.translate(64, 64);

  // Soft outer halo
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 60);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.35, 'rgba(224, 242, 254, 0.45)');
  grad.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();

  // 6 crystalline snowflake branches
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -46);
    ctx.stroke();

    // Side crystal barbs
    ctx.lineWidth = 2.2;
    for (const [by, len] of [[-18, 12], [-32, 10]]) {
      ctx.beginPath();
      ctx.moveTo(0, by);
      ctx.lineTo(-len, by - len * 0.75);
      ctx.moveTo(0, by);
      ctx.lineTo(len, by - len * 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SNOW_COUNT = 950;
const snowPos = new Float32Array(SNOW_COUNT * 3);
const snowSpeed = new Float32Array(SNOW_COUNT);
for (let i = 0; i < SNOW_COUNT; i++) {
  snowPos[i * 3] = (Math.random() - 0.5) * 42;
  snowPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
  snowPos[i * 3 + 2] = (Math.random() - 0.5) * 36;
  snowSpeed[i] = 0.6 + Math.random() * 1.4;
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowMat = new THREE.PointsMaterial({
  map: createSnowflakeTexture(),
  color: 0xe0f2fe,
  size: 0.48,
  transparent: true,
  opacity: 0.82,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const snowPoints = new THREE.Points(snowGeo, snowMat);
scene.add(snowPoints);

// --- 4. 3D Photo Gallery Cards ---
const photoGroup = new THREE.Group();
worldGroup.add(photoGroup);

let photoCards = [];
let activePhotoIndex = 0;
let isPhotoFocused = false;

const cardGeometry = new THREE.PlaneGeometry(1.75, 2.08);
const cardBackMat = new THREE.MeshStandardMaterial({
  color: 0x1e293b,
  roughness: 0.7,
  metalness: 0.2,
});

function rebuildPhotoCards(items) {
  // Dispose previous meshes
  for (const card of photoCards) {
    photoGroup.remove(card.mesh);
    card.frontMat.dispose();
  }
  photoCards = [];

  const total = items.length;
  items.forEach((item, idx) => {
    const frontMat = new THREE.MeshBasicMaterial({
      map: item.texture,
      color: 0xd4d4d4,
      toneMapped: false,
      side: THREE.FrontSide,
    });

    const cardMesh = new THREE.Group();
    const front = new THREE.Mesh(cardGeometry, frontMat);
    const back = new THREE.Mesh(cardGeometry, cardBackMat);
    back.rotation.y = Math.PI;
    back.position.z = -0.01;
    cardMesh.add(front, back);
    cardMesh.userData = { photoIndex: idx };
    front.userData = { photoIndex: idx };

    // Position on tree (nested along spiral)
    const t = 0.14 + (idx / Math.max(total, 1)) * 0.7;
    const treeAngle = idx * 2.15;
    const treeR = (1 - t) * (TREE_MAX_RADIUS + 0.55);
    const treePos = new THREE.Vector3(
      Math.cos(treeAngle) * treeR,
      TREE_BASE_Y + t * TREE_HEIGHT,
      Math.sin(treeAngle) * treeR
    );

    // Position in dispersed galaxy (orbiting ring)
    const galAngle = (idx / Math.max(total, 1)) * Math.PI * 2;
    const galR = 7.6 + (idx % 2) * 1.8;
    const galPos = new THREE.Vector3(
      Math.cos(galAngle) * galR,
      Math.sin(idx * 1.7) * 2.2 + 0.6,
      Math.sin(galAngle) * galR
    );

    photoGroup.add(cardMesh);
    photoCards.push({
      mesh: cardMesh,
      frontMat,
      caption: item.caption,
      treePos,
      galPos,
      galAngle,
      treeAngle,
    });
  });

  if (activePhotoIndex >= photoCards.length) activePhotoIndex = 0;
}

rebuildPhotoCards(createDefaultPhotoItems());

// Load photos from ./img/ folder automatically (progressive batch update)
loadFolderPhotoItems((folderItems) => {
  if (folderItems.length > 0) {
    rebuildPhotoCards(folderItems);
  }
}).then(() => {
  // Warm browser cache for MediaPipe Hands assets in background after photos finish
  const base = new URL('../vendor/mediapipe-hands/', import.meta.url).href;
  const files = [
    'hands.binarypb',
    'hands_solution_packed_assets_loader.js',
    'hands_solution_packed_assets.data',
    'hands_solution_simd_wasm_bin.js',
    'hands_solution_simd_wasm_bin.wasm',
    'hand_landmark_lite.tflite',
  ];
  files.forEach((f) => fetch(`${base}${f}`).catch(() => {}));
});

// --- State Machine ---
let targetMorph = 0; // 0 = TREE, 1 = DISPERSED
let currentMorph = 0;
let targetRotY = 0;
let targetRotX = 0;
let autoSpin = true;
let lastVictoryTime = 0;
let cameraActive = false;

function setTreeMode(dispersed, playSound = true) {
  targetMorph = dispersed ? 1 : 0;
  btnToggleState.textContent = dispersed ? '🎄 聚拢成树' : '✨ 散开星空';
  if (playSound) {
    chime.playNotes(dispersed ? [523.25, 659.25, 987.77] : [783.99, 659.25, 523.25]);
  }
}

function setPhotoFocus(focused, index = activePhotoIndex) {
  if (photoCards.length === 0) return;
  const changed = isPhotoFocused !== focused || activePhotoIndex !== index;
  isPhotoFocused = focused;
  activePhotoIndex = (index + photoCards.length) % photoCards.length;

  if (isPhotoFocused) {
    photoCaptionText.textContent = photoCards[activePhotoIndex].caption;
    photoCaptionEl.classList.remove('hidden');
    if (changed) chime.playNotes([659.25, 880, 1046.5]);
  } else {
    photoCaptionEl.classList.add('hidden');
  }
}

function cycleNextPhoto() {
  if (photoCards.length === 0) return;
  const next = (activePhotoIndex + 1) % photoCards.length;
  setPhotoFocus(true, next);
}

// --- Raycasting (Click to inspect any photo) ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moved > 8) return; // Was dragging orbit

  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(photoGroup.children, true);
  if (hits.length > 0) {
    const idx = hits[0].object.userData.photoIndex;
    if (typeof idx === 'number') {
      if (isPhotoFocused && activePhotoIndex === idx) {
        setPhotoFocus(false);
      } else {
        setPhotoFocus(true, idx);
      }
      return;
    }
  }

  if (isPhotoFocused) {
    setPhotoFocus(false);
  }
});

// --- UI & Keyboard Events ---
btnToggleState.addEventListener('click', () => {
  setPhotoFocus(false);
  setTreeMode(targetMorph < 0.5);
});

btnSound.addEventListener('click', () => {
  const on = chime.toggle();
  btnSound.textContent = on ? '🔊' : '🔇';
  if (on) chime.playNotes([587.33, 783.99]);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    setPhotoFocus(false);
    setTreeMode(targetMorph < 0.5);
  } else if (e.code === 'ArrowRight') {
    cycleNextPhoto();
  } else if (e.code === 'ArrowLeft') {
    setPhotoFocus(true, activePhotoIndex - 1);
  } else if (e.code === 'Escape') {
    setPhotoFocus(false);
  }
});

// --- MediaPipe Gesture Integration ---
const gestureController = new GestureController({
  videoEl: webcamVideo,
  canvasEl: handOverlay,
  onStatus: (msg) => {
    detectedLabel.textContent = msg;
  },
  onCameraReady: () => {
    webcamPanel.classList.remove('hidden');
  },
  onGesture: ({ detected, gesture, handX, handY }) => {
    if (!detected) {
      detectedLabel.textContent = '未检测到手掌';
      autoSpin = true;
      return;
    }

    autoSpin = false;
    // Map hand X/Y to smooth rotation
    targetRotY = (handX - 0.5) * Math.PI * 2.2;
    targetRotX = (handY - 0.5) * 0.65;

    const labels = {
      FIST: '✊ 握拳 · 聚拢成树',
      OPEN: '🖐️ 张开 · 散开星空',
      PINCH: '👌 捏合 · 放大照片',
      VICTORY: '✌️ 剪刀手 · 切换照片',
      NEUTRAL: '✋ 移动手掌旋转视角',
    };
    detectedLabel.textContent = labels[gesture] || '识别中...';

    if (gesture === 'FIST') {
      if (isPhotoFocused) setPhotoFocus(false);
      if (targetMorph > 0.5) setTreeMode(false);
    } else if (gesture === 'OPEN') {
      if (isPhotoFocused) setPhotoFocus(false);
      if (targetMorph < 0.5) setTreeMode(true);
    } else if (gesture === 'PINCH') {
      if (!isPhotoFocused) {
        setPhotoFocus(true, activePhotoIndex);
      }
    } else if (gesture === 'VICTORY') {
      const now = performance.now();
      if (now - lastVictoryTime > 950) {
        lastVictoryTime = now;
        if (targetMorph < 0.5) setTreeMode(true);
        cycleNextPhoto();
      }
    }
  },
});

async function toggleCamera() {
  if (!cameraActive) {
    try {
      btnCamera.disabled = true;
      btnCamera.textContent = '⏳ 启动中...';
      await gestureController.start();
      cameraActive = true;
      webcamPanel.classList.remove('hidden');
      btnCamera.classList.add('active');
      btnCamera.textContent = '🛑 关闭手势';
    } catch (err) {
      console.error(err);
      let reason = err?.message || '未知错误';
      if (err?.name === 'NotAllowedError') reason = '摄像头权限被拒绝，请在浏览器地址栏允许摄像头';
      else if (err?.name === 'NotFoundError') reason = '未检测到可用摄像头设备';
      else if (err?.name === 'NotReadableError') reason = '摄像头正被其他软件占用';
      detectedLabel.textContent = `无法开启手势：${reason}`;
      webcamPanel.classList.remove('hidden');
      btnCamera.textContent = '🖐️ 开启手势控制';
    } finally {
      btnCamera.disabled = false;
    }
  } else {
    gestureController.stop();
    cameraActive = false;
    autoSpin = true;
    webcamPanel.classList.add('hidden');
    btnCamera.classList.remove('active');
    btnCamera.textContent = '🖐️ 开启手势控制';
  }
}

btnCamera.addEventListener('click', toggleCamera);
btnCloseCam.addEventListener('click', () => {
  if (cameraActive) toggleCamera();
});

// --- Resize Handler ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  treeMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
});

// --- Animation Loop ---
const clock = new THREE.Clock();
const tempVec = new THREE.Vector3();
const camFrontLocal = new THREE.Vector3();
const targetQuat = new THREE.Quaternion();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  // Morph & uniforms
  currentMorph += (targetMorph - currentMorph) * Math.min(1, dt * 3.8);
  treeMaterial.uniforms.uTime.value = elapsed;
  treeMaterial.uniforms.uMorph.value = currentMorph;

  // Rotate worldGroup
  if (!isPhotoFocused) {
    if (autoSpin) {
      worldGroup.rotation.y += dt * 0.22;
      worldGroup.rotation.x += (0 - worldGroup.rotation.x) * dt * 2.0;
    } else {
      worldGroup.rotation.y += (targetRotY - worldGroup.rotation.y) * Math.min(1, dt * 4.5);
      worldGroup.rotation.x += (targetRotX - worldGroup.rotation.x) * Math.min(1, dt * 4.5);
    }
  }

  // Topper star & Merry Christmas title animation
  topperStar.rotation.y = elapsed * 1.1;
  const starScale = 1.0 - currentMorph * 0.35 + Math.sin(elapsed * 2.5) * 0.06;
  topperStar.scale.setScalar(starScale);
  topperStar.position.y = TREE_BASE_Y + TREE_HEIGHT + 0.55 + currentMorph * 1.4;

  merryTitleSprite.position.y = TREE_BASE_Y + TREE_HEIGHT + 2.45 + currentMorph * 1.6;
  merryTitleSprite.material.opacity = isPhotoFocused ? 0.22 : 0.98;

  // Snowfall
  const sPos = snowGeo.attributes.position.array;
  for (let i = 0; i < SNOW_COUNT; i++) {
    const i3 = i * 3;
    sPos[i3 + 1] -= snowSpeed[i] * dt;
    sPos[i3] += Math.sin(elapsed * 0.6 + i) * 0.004;
    if (sPos[i3 + 1] < -12) {
      sPos[i3 + 1] = 14;
    }
  }
  snowGeo.attributes.position.needsUpdate = true;

  // Photo Cards positioning & focus
  // Compute a point right in front of the camera in worldGroup's local space
  const focusWorldPos = new THREE.Vector3(0, 0.15, -5.8).applyMatrix4(camera.matrixWorld);
  camFrontLocal.copy(focusWorldPos);
  worldGroup.worldToLocal(camFrontLocal);

  photoCards.forEach((card, idx) => {
    const isFocusedCard = isPhotoFocused && idx === activePhotoIndex;

    if (isFocusedCard) {
      card.mesh.position.lerp(camFrontLocal, Math.min(1, dt * 6.5));
      const targetScale = 1.65;
      card.mesh.scale.lerp(tempVec.set(targetScale, targetScale, targetScale), Math.min(1, dt * 6.5));
      // Face camera directly
      card.mesh.lookAt(camera.position);
    } else {
      tempVec.lerpVectors(card.treePos, card.galPos, currentMorph);
      tempVec.y += Math.sin(elapsed * 1.3 + idx) * 0.18;
      card.mesh.position.lerp(tempVec, Math.min(1, dt * 4.8));

      const baseScale = THREE.MathUtils.lerp(0.42, 1.05, currentMorph);
      const dimmedScale = isPhotoFocused ? baseScale * 0.65 : baseScale;
      card.mesh.scale.lerp(
        new THREE.Vector3(dimmedScale, dimmedScale, dimmedScale),
        Math.min(1, dt * 5.0)
      );

      // Face outward from center in tree/galaxy mode
      targetQuat.setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.atan2(card.mesh.position.x, card.mesh.position.z)
      );
      card.mesh.quaternion.slerp(targetQuat, Math.min(1, dt * 4.0));
    }
  });

  controls.update();
  composer.render();
}

// Hide loading overlay once first frame is ready
setTimeout(() => {
  loadingOverlay.classList.add('fade-out');
}, 450);

animate();
