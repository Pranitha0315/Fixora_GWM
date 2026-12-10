import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TEAL = new THREE.Color('#0D9488');
const TURQ = new THREE.Color('#2DD4BF');

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aHome;
  attribute vec3 aScatter;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uDisperse;
  uniform float uRepelStrength;
  uniform vec2 uMouse;
  uniform float uMouseOn;
  uniform float uRotation;

  varying vec3 vColor;
  varying float vAlpha;

  mat2 rot(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, -s, s, c);
  }

  void main() {
    vColor = aColor;

    vec3 home = aHome;

    float d = clamp(uDisperse, 0.0, 1.0);
    float stagger = fract(aSeed * 17.13);
    float local = smoothstep(stagger * 0.35, 0.35 + stagger * 0.65, d);

    vec3 scatter = aScatter;
    scatter.xz = rot(uTime * 0.15) * scatter.xz;
    vec3 pos = mix(home, scatter, local);

    // Tiny idle shimmer — atoms, not floaty cloud
    pos.y += sin(uTime * 1.05 + aSeed * 6.28) * 0.008 * (1.0 - local);

    if (uMouseOn > 0.5 && local < 0.85) {
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      vec4 clip = projectionMatrix * mv;
      vec2 ndc = clip.xy / clip.w;
      vec2 delta = ndc - uMouse;
      float dist = length(delta);
      float force = uRepelStrength * smoothstep(0.42, 0.0, dist);
      vec3 push = normalize(vec3(delta.x, delta.y * 0.55, 0.12) + 0.0001) * force * (1.0 - local);
      pos += push;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float size = aSize * uPixelRatio * (240.0 / max(1.0, -mvPosition.z));
    gl_PointSize = clamp(size, 1.2, 6.0);
    vAlpha = mix(0.85, 0.08, local);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r = dot(c, c);
    if (r > 1.0) discard;
    float soft = smoothstep(1.0, 0.22, r);
    float core = smoothstep(0.45, 0.0, r);
    vec3 col = vColor * (0.65 + soft * 0.55 + core * 0.9);
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

/** Procedural BMW M4–like coupe shell for surface sampling (kidneys, lamps, wheels). */
function createM4ProxyMesh(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.BoxGeometry(4.6, 0.95, 1.95, 10, 3, 6);
  body.translate(0, 0.55, 0);
  parts.push(body);

  const hood = new THREE.BoxGeometry(1.7, 0.28, 1.75, 4, 1, 4);
  hood.translate(1.35, 0.95, 0);
  parts.push(hood);

  const cabin = new THREE.BoxGeometry(1.9, 0.7, 1.55, 5, 2, 4);
  cabin.translate(-0.15, 1.25, 0);
  parts.push(cabin);

  const roof = new THREE.BoxGeometry(1.5, 0.18, 1.35, 4, 1, 3);
  roof.translate(-0.35, 1.65, 0);
  parts.push(roof);

  const trunk = new THREE.BoxGeometry(1.1, 0.35, 1.7, 3, 1, 4);
  trunk.translate(-1.75, 0.9, 0);
  parts.push(trunk);

  // Dual kidney grilles (front)
  const kidneyL = new THREE.CapsuleGeometry(0.14, 0.22, 4, 8);
  kidneyL.rotateZ(Math.PI / 2);
  kidneyL.scale(1, 1.4, 0.55);
  kidneyL.translate(2.32, 0.62, 0.22);
  parts.push(kidneyL);
  const kidneyR = kidneyL.clone();
  kidneyR.translate(0, 0, -0.44);
  parts.push(kidneyR);

  // Headlights
  const lampL = new THREE.SphereGeometry(0.16, 10, 8);
  lampL.scale(1.6, 0.7, 0.55);
  lampL.translate(2.2, 0.72, 0.72);
  parts.push(lampL);
  const lampR = lampL.clone();
  lampR.translate(0, 0, -1.44);
  parts.push(lampR);

  // Wheels
  const wheel = new THREE.TorusGeometry(0.38, 0.12, 8, 18);
  wheel.rotateY(Math.PI / 2);
  const wheelPos: [number, number, number][] = [
    [1.35, 0.38, 0.95],
    [1.35, 0.38, -0.95],
    [-1.45, 0.38, 0.95],
    [-1.45, 0.38, -0.95],
  ];
  for (const [x, y, z] of wheelPos) {
    const w = wheel.clone();
    w.translate(x, y, z);
    parts.push(w);
    const hub = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12);
    hub.rotateZ(Math.PI / 2);
    hub.translate(x, y, z);
    parts.push(hub);
  }

  // Side skirts / rockers
  const rocker = new THREE.BoxGeometry(3.6, 0.12, 0.12, 6, 1, 1);
  rocker.translate(0, 0.28, 0.98);
  parts.push(rocker);
  const rocker2 = rocker.clone();
  rocker2.translate(0, 0, -1.96);
  parts.push(rocker2);

  const merged = mergeGeometries(parts, false);
  if (!merged) {
    return new THREE.Mesh(new THREE.BoxGeometry(4, 1, 2), new THREE.MeshBasicMaterial());
  }
  merged.computeVertexNormals();
  return new THREE.Mesh(merged, new THREE.MeshBasicMaterial());
}

export type ParticleSceneApi = {
  setPointer: (nx: number, ny: number, active: boolean, dy: number) => void;
  setCollapsed: (collapsed: boolean) => void;
  /** 0 = assembled BMW, 1 = fully dispersed */
  setDisperseTarget: (v: number) => void;
  resize: () => void;
  dispose: () => void;
};

type SilhouettePixel = {
  x: number;
  y: number;
  lum: number;
  edge: boolean;
  r: number;
  g: number;
  b: number;
  thick: number;
};

type SilhouetteCloud = {
  home: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
};

async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/**
 * Sample the real BMW cutout into a dense atom cloud.
 * Alpha-aware + light-BG fallback so the car shape stays crisp.
 */
async function sampleSilhouetteCloud(
  url: string,
  count: number,
): Promise<SilhouetteCloud | null> {
  try {
    const img = await loadImage(url);
    const maxW = 720;
    const scale = Math.min(1, maxW / img.naturalWidth);
    const w = Math.max(2, Math.round(img.naturalWidth * scale));
    const h = Math.max(2, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    const rgba = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return [0, 0, 0, 0] as const;
      const i = (y * w + x) * 4;
      return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!] as const;
    };

    // True cutout if corners are transparent / near-empty
    const cornerAlpha =
      (rgba(0, 0)[3] +
        rgba(w - 1, 0)[3] +
        rgba(0, h - 1)[3] +
        rgba(w - 1, h - 1)[3] +
        rgba((w / 2) | 0, 0)[3] +
        rgba(0, (h / 2) | 0)[3]) /
      6;
    const useAlpha = cornerAlpha < 24;

    const lumAt = (x: number, y: number) => {
      const [r, g, b] = rgba(x, y);
      return (r * 0.35 + g * 0.45 + b * 0.2) / 255;
    };
    const isCar = (x: number, y: number) => {
      const [r, g, b, a] = rgba(x, y);
      if (useAlpha) return a > 40;
      const lum = (r * 0.35 + g * 0.45 + b * 0.2) / 255;
      return lum < 0.72;
    };

    const edges: SilhouettePixel[] = [];
    const fill: SilhouettePixel[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!isCar(x, y)) continue;
        const [r, g, b] = rgba(x, y);
        const lum = lumAt(x, y);
        if (!useAlpha && lum > 0.74) continue;
        const edge =
          !isCar(x - 1, y) ||
          !isCar(x + 1, y) ||
          !isCar(x, y - 1) ||
          !isCar(x, y + 1);
        let thick = 0;
        if (!edge) {
          // Cheap inward probe — enough volume without a full distance field
          let d = 0;
          while (d < 8) {
            d++;
            if (
              !isCar(x - d, y) ||
              !isCar(x + d, y) ||
              !isCar(x, y - d) ||
              !isCar(x, y + d)
            ) {
              break;
            }
          }
          thick = d / 8;
        }
        (edge ? edges : fill).push({ x, y, lum, edge, r, g, b, thick });
      }
    }
    if (!edges.length && !fill.length) return null;

    const home = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const carW = 7.2;
    const carH = 2.85;
    const aspect = w / h;
    const spanX = aspect >= carW / carH ? carW : carH * aspect;
    const spanY = aspect >= carW / carH ? carW / aspect : carH;

    const pick = (bucket: SilhouettePixel[]) =>
      bucket[Math.floor(Math.random() * bucket.length)]!;

    for (let i = 0; i < count; i++) {
      // Edge-heavy glow coat over the real photo (attractive + readable)
      const useEdge = edges.length > 0 && (fill.length === 0 || Math.random() < 0.52);
      const p = useEdge ? pick(edges) : pick(fill.length ? fill : edges);
      const nx = p.x / (w - 1) - 0.5;
      const ny = 1 - p.y / (h - 1);

      const shell = (Math.random() - 0.5) * (0.12 + p.thick * 0.55);
      const panelPush = (0.5 - p.lum) * 0.35;
      const depth = shell + panelPush + nx * 0.2 + (Math.random() - 0.5) * 0.03;

      home[i * 3] = nx * spanX;
      home[i * 3 + 1] = (ny - 0.42) * spanY;
      home[i * 3 + 2] = depth;

      // Clean teal atom palette — photo underneath carries realism
      const hi = p.edge || p.lum > 0.55 || Math.random() < 0.18;
      const brand = hi ? TURQ : TEAL;
      const boost = hi ? 1.25 : 0.85 + p.thick * 0.35;
      colors[i * 3] = Math.min(1, brand.r * boost);
      colors[i * 3 + 1] = Math.min(1, brand.g * boost);
      colors[i * 3 + 2] = Math.min(1, brand.b * boost * 0.95);

      sizes[i] = p.edge
        ? 0.85 + Math.random() * 0.45
        : 0.35 + Math.random() * 0.35 + p.thick * 0.15;
    }
    return { home, colors, sizes };
  } catch {
    return null;
  }
}

/**
 * Interactive turquoise/teal BMW particle cloud (Three.js Points + surface sampling).
 */
export async function createBmwParticleScene(
  canvas: HTMLCanvasElement,
  opts?: {
    glbUrl?: string;
    silhouetteUrl?: string;
    count?: number;
    preferGlb?: boolean;
  },
): Promise<ParticleSceneApi> {
  const count = opts?.count ?? 36000;
  const glbUrl = opts?.glbUrl ?? '/models/sports-coupe.glb';
  const silhouetteUrl = opts?.silhouetteUrl ?? '/images/fixora-hero-bmw.png';
  const preferGlb = opts?.preferGlb ?? false;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();

  // Framed for hero-visual box — matches BMW photo crop
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);
  const carAnchor = new THREE.Vector3(0, 0.15, 0);
  camera.position.set(0.15, 0.85, 8.6);
  camera.lookAt(carAnchor);

  const root = new THREE.Group();
  root.position.copy(carAnchor);
  scene.add(root);

  // Soft ambient sparkles around the car
  {
    const n = 160;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 10;
      pos[i * 3 + 1] = Math.random() * 4 - 0.6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    root.add(
      new THREE.Points(
        g,
        new THREE.PointsMaterial({
          color: TURQ,
          size: 0.018,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
  }

  type SamplerEntry = {
    sampler: MeshSurfaceSampler;
    matrix: THREE.Matrix4;
    weight: number;
  };

  const sampleMesh = createM4ProxyMesh();
  let home: Float32Array | null = null;
  let photoColors: Float32Array | null = null;
  let photoSizes: Float32Array | null = null;
  const normalsOut = new Float32Array(count * 3);
  let usedGlb = false;
  let usedPhoto = false;

  // 1) Dense atoms from the real BMW cutout (clearest car read)
  if (!preferGlb) {
    const cloud = await sampleSilhouetteCloud(silhouetteUrl, count);
    if (cloud) {
      home = cloud.home;
      photoColors = cloud.colors;
      photoSizes = cloud.sizes;
      usedPhoto = true;
    }
  }

  // 2) GLB surface when preferred, or as fallback if photo sampling failed
  if (!home) {
    try {
      const gltf = await new GLTFLoader().loadAsync(glbUrl);
      gltf.scene.updateMatrixWorld(true);
      const entries: SamplerEntry[] = [];
      gltf.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const name = (mesh.name || '').toLowerCase();
        if (/shadow|plane|accent|sombra/i.test(name)) return;
        const geo = mesh.geometry;
        const pos = geo.getAttribute('position');
        if (!pos || pos.count < 3) return;
        if (!geo.index) {
          const idx = new Uint32Array(pos.count);
          for (let i = 0; i < pos.count; i++) idx[i] = i;
          geo.setIndex(new THREE.BufferAttribute(idx, 1));
        }
        if (!geo.getAttribute('normal')) geo.computeVertexNormals();
        const box = new THREE.Box3().setFromObject(mesh);
        const size = new THREE.Vector3();
        box.getSize(size);
        const area = Math.max(1e-6, size.x * size.y + size.y * size.z + size.z * size.x);
        const wheelBoost = /wheel|rubber|alloy|steel/i.test(name) ? 1.15 : 1;
        try {
          entries.push({
            sampler: new MeshSurfaceSampler(mesh).build(),
            matrix: mesh.matrixWorld.clone(),
            weight: area * wheelBoost,
          });
        } catch {
          // skip
        }
      });

      if (entries.length) {
        const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
        const pickEntry = () => {
          let r = Math.random() * totalWeight;
          for (const e of entries) {
            r -= e.weight;
            if (r <= 0) return e;
          }
          return entries[entries.length - 1]!;
        };

        const probe = new THREE.Vector3();
        const probeN = new THREE.Vector3();
        const nMat = new THREE.Matrix3();
        const worldBox = new THREE.Box3();
        for (let i = 0; i < 1400; i++) {
          const e = pickEntry();
          e.sampler.sample(probe, probeN);
          probe.applyMatrix4(e.matrix);
          worldBox.expandByPoint(probe);
        }
        const worldSize = new THREE.Vector3();
        worldBox.getSize(worldSize);
        const worldCenter = new THREE.Vector3();
        worldBox.getCenter(worldCenter);
        // Fit length on Z (coupe nose–tail)
        const fit = 5.9 / Math.max(worldSize.x, worldSize.y * 1.08, worldSize.z, 0.001);
        const yaw = -Math.PI * 0.38;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);

        home = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const e = pickEntry();
          e.sampler.sample(probe, probeN);
          probe.applyMatrix4(e.matrix);
          nMat.getNormalMatrix(e.matrix);
          probeN.applyMatrix3(nMat).normalize();

          let x = (probe.x - worldCenter.x) * fit;
          let y = (probe.y - worldBox.min.y) * fit - 0.55;
          let z = (probe.z - worldCenter.z) * fit;
          const rx = x * cosY - z * sinY;
          const rz = x * sinY + z * cosY;
          home[i * 3] = rx;
          home[i * 3 + 1] = y;
          home[i * 3 + 2] = rz;

          const nx = probeN.x * cosY - probeN.z * sinY;
          const nz = probeN.x * sinY + probeN.z * cosY;
          normalsOut[i * 3] = nx;
          normalsOut[i * 3 + 1] = probeN.y;
          normalsOut[i * 3 + 2] = nz;
        }
        usedGlb = true;
      }
    } catch {
      usedGlb = false;
    }
  }

  // 3) BMW photo if GLB path failed
  if (!home) {
    const cloud = await sampleSilhouetteCloud(silhouetteUrl, count);
    if (cloud) {
      home = cloud.home;
      photoColors = cloud.colors;
      photoSizes = cloud.sizes;
      usedPhoto = true;
    }
  }

  // 4) Procedural proxy last resort
  if (!home) {
    const sampler = new MeshSurfaceSampler(sampleMesh).build();
    const tmp = new THREE.Vector3();
    home = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      sampler.sample(tmp);
      home[i * 3] = tmp.x;
      home[i * 3 + 1] = tmp.y - 0.4;
      home[i * 3 + 2] = tmp.z;
    }
  }

  const scatter = new Float32Array(count * 3);
  const colors = photoColors ?? new Float32Array(count * 3);
  const sizes = photoSizes ?? new Float32Array(count);
  const seeds = new Float32Array(count);
  const lightDir = new THREE.Vector3(0.55, 0.65, 0.52).normalize();

  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const elev = (Math.random() - 0.35) * Math.PI;
    const rad = 3.5 + Math.random() * 7;
    scatter[i * 3] = Math.cos(ang) * Math.cos(elev) * rad;
    scatter[i * 3 + 1] = Math.sin(elev) * rad + 1.2;
    scatter[i * 3 + 2] = Math.sin(ang) * Math.cos(elev) * rad;
    seeds[i] = Math.random();

    if (usedPhoto) continue;

    let shade = 0.72;
    if (usedGlb) {
      const ndot = Math.max(
        0,
        normalsOut[i * 3]! * lightDir.x +
          normalsOut[i * 3 + 1]! * lightDir.y +
          normalsOut[i * 3 + 2]! * lightDir.z,
      );
      shade = 0.38 + ndot * 0.85;
      shade *= 0.75 + Math.max(0, Math.min(1, (home[i * 3 + 1]! + 0.2) * 0.55));
    } else {
      shade = 0.55 + Math.max(0, Math.min(1, home[i * 3 + 1]! * 0.35 + 0.35));
    }

    const c = shade > 0.7 ? TURQ : TEAL;
    const hi = shade > 0.88 ? 1.15 : 1;
    colors[i * 3] = Math.min(1, c.r * shade * hi);
    colors[i * 3 + 1] = Math.min(1, c.g * shade * hi);
    colors[i * 3 + 2] = Math.min(1, c.b * shade * hi);
    sizes[i] = 0.55 + Math.random() * 0.55 + (usedGlb ? 0.15 : 0.25);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(home.slice(), 3));
  geometry.setAttribute('aHome', new THREE.BufferAttribute(home, 3));
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uDisperse: { value: 0 },
      uRepelStrength: { value: 1.35 },
      uMouse: { value: new THREE.Vector2(10, 10) },
      uMouseOn: { value: 0 },
      uRotation: { value: 0 },
    },
  });

  const points = new THREE.Points(geometry, material);
  root.add(points);

  let disperse = 0;
  let targetDisperse = 0;
  let rotation = 0;
  let collapsed = false;
  let raf = 0;
  let lastY = 0;
  let hasY = false;
  const mouseNdc = new THREE.Vector2(10, 10);
  let mouseOn = false;

  const resize = () => {
    const parent = canvas.parentElement ?? canvas;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    material.uniforms['uPixelRatio'].value = renderer.getPixelRatio();
  };
  resize();

  const tick = (t: number) => {
    const time = t * 0.001;
    material.uniforms['uTime'].value = time;

    if (!collapsed) {
      // Car stays fixed — no turntable spin
      rotation = 0;
      root.rotation.y = 0;
      disperse += (targetDisperse - disperse) * 0.08;
    } else {
      disperse += (1 - disperse) * 0.1;
    }

    material.uniforms['uDisperse'].value = disperse;
    material.uniforms['uRotation'].value = 0;
    material.uniforms['uMouse'].value.copy(mouseNdc);
    material.uniforms['uMouseOn'].value = mouseOn && !collapsed ? 1 : 0;

    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    setPointer(nx, ny, active, dy) {
      mouseNdc.set(nx, ny);
      mouseOn = active;
      if (!active || collapsed) {
        if (!collapsed) targetDisperse *= 0.92;
        return;
      }

      // Downward cursor motion → disintegrate; upward → reassemble
      if (hasY) {
        const delta = ny - lastY;
        if (Math.abs(delta) > 0.002) {
          targetDisperse = THREE.MathUtils.clamp(targetDisperse - delta * 2.8, 0, 1);
        }
      }
      // Also bias by absolute Y: lower third more dispersed
      if (dy !== 0) {
        targetDisperse = THREE.MathUtils.clamp(targetDisperse + dy * 0.015, 0, 1);
      }
      lastY = ny;
      hasY = true;
    },
    setCollapsed(v) {
      collapsed = v;
      if (v) targetDisperse = 1;
      else targetDisperse = 0;
    },
    setDisperseTarget(v) {
      if (!collapsed) targetDisperse = THREE.MathUtils.clamp(v, 0, 1);
    },
    resize,
    dispose() {
      cancelAnimationFrame(raf);
      geometry.dispose();
      material.dispose();
      sampleMesh.geometry.dispose();
      renderer.dispose();
    },
  };
}
