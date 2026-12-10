import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/**
 * The home hero's 3D scene: an orange lanyard badge on two verlet-simulated
 * straps that can be grabbed, flung and left to swing and settle, in front of
 * a schematic agent loop (plan, build, check, retry, ship) with packets
 * flowing along it. Textures are drawn on 2D canvases with the site's own
 * fonts. Everything created here is released again in dispose().
 */

export type BadgeSceneOptions = {
  /** The element whose box the scene fills. */
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  /** "Drag the badge" label, placed beside the badge until it is first grabbed. */
  hint: HTMLElement | null;
  /** Ambient motion is off: reduced motion, or the site's pause button. */
  still: boolean;
  /** Font family lists for canvas text. */
  fonts: { sans: string; mono: string };
};

type NodeName = "plan" | "build" | "check" | "ship" | "retry";
type Pt = [number, number];
type Edge = { to: NodeName; pts: Pt[]; cum: number[]; len: number };
type Packet = { e: number; s: number; v: number; a: number; dying: boolean };
type Node = { sp: THREE.Sprite; lab: THREE.Sprite; base: THREE.Color; pulse: number; x: number; y: number };

const ACCENT_HEX = "#ff6a1a";
const PX = 1024;
const PY = 1536;

// Badge dimensions in scene units.
const W = 1.0;
const H = 1.5;
const D = 0.035;
const R = 0.075;
const RING_OFF = 0.12;
const PEND = H + RING_OFF;
const ROPE_N = 16;
const G = 36;
const DT = 1 / 120;
const VMAX = 40 * DT;
const MAXP = 7;

const TERM = { x: 72, y: 360, w: 880, h: 480 };
const TERM_LINES: [string, "muted" | "ink" | "warn" | "accent"][] = [
  ['$ agent run "patch-notes tool"', "muted"],
  ["plan    ✓  4 steps", "ink"],
  ["build   ✓  7 files · 212 loc", "ink"],
  ["check   ✗  1 test failing", "warn"],
  ["retry   ↻  fix applied, re-running", "ink"],
  ["check   ✓  all green", "ink"],
  ["ship    ✓  live → franklin.rocks", "accent"],
];
const TERM_COLORS = { muted: "#8a97b5", ink: "#e6ebf5", warn: ACCENT_HEX, accent: ACCENT_HEX };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A verlet particle. `im` is the inverse mass; 0 pins it in place. */
class P {
  p: THREE.Vector3;
  pp: THREE.Vector3;
  im: number;
  constructor(x: number, y: number, z: number, im: number) {
    this.p = new THREE.Vector3(x, y, z);
    this.pp = new THREE.Vector3(x, y, z);
    this.im = im;
  }
}

function mk(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement) {
  const x = c.getContext("2d");
  if (!x) throw new Error("2d canvas unavailable");
  return x;
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function spacing(c: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in c) c.letterSpacing = `${px}px`;
}

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function remapUV(g: THREE.BufferGeometry, w: number, h: number) {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
}

function hash(x: number, y: number) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function elbow(a: Pt, b: Pt): Pt[] {
  const mx = (a[0] + b[0]) / 2;
  return [
    [a[0], a[1]],
    [mx, a[1]],
    [mx, b[1]],
    [b[0], b[1]],
  ];
}

export class BadgeScene {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private hint: HTMLElement | null;
  private still: boolean;
  private fonts: { sans: string; mono: string };
  private finePointer: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  private envTex: THREE.Texture;
  private disposables: { dispose(): void }[] = [];

  // Canvas textures
  private frontCanvas = mk(PX, PY);
  private backCanvas = mk(PX, PY);
  private strapCanvas = mk(1024, 128);
  private frontTex: THREE.CanvasTexture;
  private backTex: THREE.CanvasTexture;
  private strapTex: THREE.CanvasTexture;
  private termShown = 1;
  private cursorOn = true;

  // Badge
  private badge = new THREE.Group();
  private ring: THREE.Mesh;
  private hitbox: THREE.Mesh;
  private ribA: THREE.Mesh;
  private ribB: THREE.Mesh;

  // Physics
  private anchorL!: P;
  private anchorR!: P;
  private clip!: P;
  private bottom!: P;
  private ropeA: P[] = [];
  private ropeB: P[] = [];
  private all: P[] = [];
  private SEG = 0.1;
  private theta = 0;
  private thetaV = 0;
  private simBuilt = false;
  private L = { ax: 0, anchorY: 3, clipY: 0.8, spread: 0.55, narrow: false };

  // Frame vectors (reused every frame)
  private up = new THREE.Vector3();
  private right0 = new THREE.Vector3();
  private fwd0 = new THREE.Vector3();
  private right = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private center = new THREE.Vector3();
  private M = new THREE.Matrix4();
  private Z = new THREE.Vector3(0, 0, 1);
  private _d = new THREE.Vector3();
  private _g = new THREE.Vector3();
  private _t = new THREE.Vector3();
  private _s = new THREE.Vector3();
  private _end = new THREE.Vector3();
  private _tmp = new THREE.Vector3();
  private _pt = new THREE.Vector3();
  private _c = new THREE.Color();
  private hp = new THREE.Vector3();

  // Drag
  private drag: { id: number; gx: number; gy: number } | null = null;
  private dragTarget = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private par = { x: 0, y: 0, tx: 0, ty: 0 };
  private hintDone = false;
  private hintTimer = 0;

  // Background
  private bg = new THREE.Group();
  private NODE: Record<NodeName, Pt> = { plan: [-3.6, -1.2], build: [-1.2, -0.4], check: [1.2, 0.4], ship: [4.4, 1.9], retry: [0.2, -1.7] };
  private EDGES: Edge[];
  private edots: { e: number; s: number }[] = [];
  private edGeo = new THREE.BufferGeometry();
  private pkGeo = new THREE.BufferGeometry();
  private nodes = {} as Record<NodeName, Node>;
  private packets: Packet[] = [];
  private spawnT = 0.4;
  private labOff = new THREE.Vector3(0, -0.42, 0);
  private ACCENT = new THREE.Color(0xff6a1a);
  private edDim = new THREE.Color(0x364569);
  private edHot = new THREE.Color(0xff8a4a);

  // Loop
  private raf = 0;
  private last = 0;
  private acc = 0;
  private simT = 0;
  private termT = 0;
  private blinkT = 0;
  private visible = true;
  private calm = 0;
  private asleep = false;
  private disposed = false;
  private rzT = 0;
  private ro: ResizeObserver;

  constructor(opts: BadgeSceneOptions) {
    this.host = opts.host;
    this.canvas = opts.canvas;
    this.hint = opts.hint;
    this.still = opts.still;
    this.fonts = opts.fonts;
    this.finePointer = window.matchMedia("(pointer: fine)").matches;
    this.termShown = this.still ? TERM_LINES.length : 1;

    /* ---------------- renderer / scene ---------------- */
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer = renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.finePointer ? 2 : 1.6));
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.envTex = pmrem.fromScene(room, 0.04).texture;
    pmrem.dispose();
    room.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.5;
    const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
    key.position.set(-3, 5, 6);
    const fill = new THREE.DirectionalLight(0x9fb4ff, 0.6);
    fill.position.set(4, 1, 5);
    const rim = new THREE.DirectionalLight(0xff6a1a, 1.4);
    rim.position.set(3, -3, -4);
    this.scene.add(key, fill, rim);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    /* ---------------- canvas textures ---------------- */
    const tex = (c: HTMLCanvasElement, repeat?: boolean) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      if (repeat) t.wrapS = THREE.RepeatWrapping;
      return t;
    };
    this.drawFront();
    this.drawBack();
    this.drawStrap();
    this.frontTex = tex(this.frontCanvas);
    this.backTex = tex(this.backCanvas);
    this.strapTex = tex(this.strapCanvas, true);

    /* ---------------- badge ---------------- */
    const bodyGeo = new THREE.ExtrudeGeometry(roundedRect(W, H, R), {
      depth: D,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
      curveSegments: 10,
    });
    bodyGeo.translate(0, 0, -D / 2);
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshPhysicalMaterial({ color: 0x121a2c, roughness: 0.5, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
    const fw = W - 0.012;
    const fh = H - 0.012;
    const faceGeo = new THREE.ShapeGeometry(roundedRect(fw, fh, R - 0.004), 10);
    remapUV(faceGeo, fw, fh);
    const faceZ = D / 2 + 0.005 + 0.0015;
    const frontMesh = new THREE.Mesh(faceGeo, new THREE.MeshPhysicalMaterial({ map: this.frontTex, roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 }));
    frontMesh.position.z = faceZ;
    const backMesh = new THREE.Mesh(faceGeo, new THREE.MeshPhysicalMaterial({ map: this.backTex, roughness: 0.35, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }));
    backMesh.position.z = -faceZ;
    backMesh.rotation.y = Math.PI;
    const metal = new THREE.MeshStandardMaterial({ color: 0xd6dae3, metalness: 1, roughness: 0.22 });
    const clampM = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.075, D + 0.03), metal);
    clampM.position.y = H / 2 - 0.005;
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 8), metal);
    nub.position.y = H / 2 + 0.06;
    this.hitbox = new THREE.Mesh(new THREE.BoxGeometry(W + 0.25, H + 0.35, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    this.badge.add(body, frontMesh, backMesh, clampM, nub, this.hitbox);
    this.badge.matrixAutoUpdate = false;
    this.scene.add(this.badge);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 10, 36), metal);
    this.ring.matrixAutoUpdate = false;
    this.scene.add(this.ring);

    /* ---------------- lanyard ribbons ---------------- */
    const strapMat = new THREE.MeshStandardMaterial({ map: this.strapTex, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    const makeRibbon = () => {
      const n = ROPE_N + 1;
      const pos = new Float32Array(n * 6);
      const uv = new Float32Array(n * 4);
      const idx: number[] = [];
      for (let i = 0; i < n; i++) {
        uv[i * 4 + 1] = 0;
        uv[i * 4 + 3] = 1;
        if (i < n - 1) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, strapMat);
      m.frustumCulled = false;
      return m;
    };
    this.ribA = makeRibbon();
    this.ribB = makeRibbon();
    this.scene.add(this.ribA, this.ribB);

    /* ---------------- background: agent pipeline ---------------- */
    this.bg.position.z = -3.5;
    this.scene.add(this.bg);
    const N = this.NODE;
    this.EDGES = [
      { to: "build", pts: elbow(N.plan, N.build), cum: [], len: 0 },
      { to: "check", pts: elbow(N.build, N.check), cum: [], len: 0 },
      { to: "ship", pts: elbow(N.check, N.ship), cum: [], len: 0 },
      { to: "retry", pts: [N.check, [N.check[0], N.retry[1]], N.retry], cum: [], len: 0 },
      { to: "build", pts: [N.retry, [N.build[0], N.retry[1]], N.build], cum: [], len: 0 },
    ];

    const disc = (() => {
      const c = mk(64, 64);
      const x = ctx2d(c);
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.5, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    const glowT = (() => {
      const c = mk(64, 64);
      const x = ctx2d(c);
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,240,225,1)");
      g.addColorStop(0.22, "rgba(255,140,70,.95)");
      g.addColorStop(0.55, "rgba(255,106,26,.25)");
      g.addColorStop(1, "rgba(255,106,26,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const ringT = (() => {
      const c = mk(128, 128);
      const x = ctx2d(c);
      x.strokeStyle = "#fff";
      x.lineWidth = 11;
      x.beginPath();
      x.arc(64, 64, 46, 0, 6.283);
      x.stroke();
      x.fillStyle = "#fff";
      x.beginPath();
      x.arc(64, 64, 13, 0, 6.283);
      x.fill();
      return new THREE.CanvasTexture(c);
    })();
    this.disposables.push(disc, glowT, ringT);

    // field dots
    {
      const fp: number[] = [];
      const fcol: number[] = [];
      const dim = new THREE.Color(0x111a2e);
      const bright = new THREE.Color(0x263352);
      for (let y = -4; y <= 4.01; y += 0.55) {
        for (let x = -7; x <= 7.01; x += 0.55) {
          const jx = (hash(x, y) - 0.5) * 0.14;
          const jy = (hash(y, x) - 0.5) * 0.14;
          const r = Math.hypot(x / 7, y / 4);
          const c = dim.clone().lerp(bright, Math.max(0, 1 - r));
          fp.push(x + jx, y + jy, -0.05);
          fcol.push(c.r, c.g, c.b);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(fcol, 3));
      this.bg.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.055, map: disc, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.2 })));
    }

    // edges, edge dots
    const segs: number[] = [];
    this.EDGES.forEach((E, ei) => {
      E.cum = [0];
      for (let i = 1; i < E.pts.length; i++) {
        const a = E.pts[i - 1];
        const b = E.pts[i];
        E.cum.push(E.cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
        segs.push(a[0], a[1], 0, b[0], b[1], 0);
      }
      E.len = E.cum[E.cum.length - 1];
      for (let s = 0.2; s < E.len - 0.12; s += 0.2) this.edots.push({ e: ei, s });
    });
    {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
      this.bg.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1c2744, transparent: true, opacity: 0.95 })));
    }
    {
      const pp = new Float32Array(this.edots.length * 3);
      const cc = new Float32Array(this.edots.length * 3);
      this.edots.forEach((d, i) => {
        this.pointAt(this.EDGES[d.e], d.s, this._pt);
        pp[i * 3] = this._pt.x;
        pp[i * 3 + 1] = this._pt.y;
        pp[i * 3 + 2] = 0;
      });
      this.edGeo.setAttribute("position", new THREE.BufferAttribute(pp, 3));
      this.edGeo.setAttribute("color", new THREE.BufferAttribute(cc, 3));
      this.bg.add(new THREE.Points(this.edGeo, new THREE.PointsMaterial({ size: 0.075, map: disc, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.2 })));
    }

    // nodes + labels
    const labelSprite = (text: string, color: string) => {
      const c = mk(512, 128);
      const x = ctx2d(c);
      x.font = `500 46px ${this.fonts.mono}`;
      spacing(x, 8);
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillStyle = color;
      x.fillText(text, 256, 66);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
      sp.scale.set(1.0, 0.25, 1);
      return sp;
    };
    for (const name of Object.keys(this.NODE) as NodeName[]) {
      const [x, y] = this.NODE[name];
      const isShip = name === "ship";
      const base = new THREE.Color(isShip ? 0xff6a1a : 0x8a97b5);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringT, color: base.clone(), transparent: true, depthWrite: false }));
      sp.position.set(x, y, 0.02);
      sp.scale.setScalar(0.17);
      const lab = labelSprite(name.toUpperCase(), isShip ? ACCENT_HEX : "#7c89a8");
      lab.position.set(x, y, 0.02);
      this.bg.add(sp, lab);
      this.nodes[name] = { sp, lab, base, pulse: 0, x, y };
    }

    // packets
    this.pkGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
    this.pkGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
    const pkPts = new THREE.Points(this.pkGeo, new THREE.PointsMaterial({ size: 0.4, map: glowT, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    pkPts.frustumCulled = false;
    this.bg.add(pkPts);
    if (this.still) this.restPackets();

    /* ---------------- layout ---------------- */
    this.onResize();
    this.ro = new ResizeObserver(() => {
      clearTimeout(this.rzT);
      this.rzT = window.setTimeout(() => this.onResize(), 120);
    });
    this.ro.observe(this.host);

    /* ---------------- interaction ---------------- */
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onRelease);
    this.canvas.addEventListener("pointercancel", this.onRelease);
    this.canvas.addEventListener("lostpointercapture", this.onRelease);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("touchstart", this.onTouchStart, { passive: false });
    this.canvas.addEventListener("touchmove", this.onTouchMove, { passive: false });
    document.addEventListener("visibilitychange", this.onVisibility);

    /* ---------------- loop ---------------- */
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.hintTimer = window.setTimeout(
      () => {
        if (!this.hintDone) this.hint?.classList.add("show");
      },
      this.still ? 400 : 1600,
    );
  }

  /* ================= public ================= */

  /** Ambient motion on or off. Dragging always works. */
  setStill(still: boolean) {
    if (this.still === still) return;
    this.still = still;
    if (still) {
      this.termShown = TERM_LINES.length;
      this.cursorOn = true;
      this.drawTerm();
      this.frontTex.needsUpdate = true;
      this.restPackets();
      for (const n of Object.values(this.nodes)) {
        n.pulse = 0;
        n.sp.scale.setScalar(0.17);
        n.sp.material.color.copy(n.base);
      }
    } else {
      this.termShown = 1;
      this.termT = 0;
      this.packets = [];
      this.spawnT = 0.4;
      this.drawTerm();
      this.frontTex.needsUpdate = true;
    }
    this.par.tx = this.par.ty = 0;
    this.wake();
  }

  /** Stop rendering while the hero is off screen. */
  setVisible(visible: boolean) {
    if (this.visible === visible) return;
    this.visible = visible;
    if (visible) this.wake();
    else this.stopLoop();
  }

  /** Redraw the canvas textures, for when the web fonts arrive late. */
  refreshTextures() {
    if (this.disposed) return;
    this.drawFront();
    this.drawBack();
    this.drawStrap();
    this.frontTex.needsUpdate = this.backTex.needsUpdate = this.strapTex.needsUpdate = true;
    this.wake();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    clearTimeout(this.rzT);
    clearTimeout(this.hintTimer);
    this.ro.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onRelease);
    this.canvas.removeEventListener("pointercancel", this.onRelease);
    this.canvas.removeEventListener("lostpointercapture", this.onRelease);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("touchstart", this.onTouchStart);
    this.canvas.removeEventListener("touchmove", this.onTouchMove);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.canvas.classList.remove("grab", "grabbing");

    const seen = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      const obj = o as THREE.Mesh | THREE.Points | THREE.LineSegments | THREE.Sprite;
      if ("geometry" in obj && obj.geometry) obj.geometry.dispose();
      if ("material" in obj && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (seen.has(m)) continue;
          seen.add(m);
          const withMap = m as THREE.Material & { map?: THREE.Texture | null };
          withMap.map?.dispose();
          m.dispose();
        }
      }
    });
    this.scene.clear();
    for (const d of this.disposables) d.dispose();
    this.envTex.dispose();
    this.scene.environment = null;
    this.renderer.dispose();
  }

  /* ================= textures ================= */

  private drawTerm() {
    const c = ctx2d(this.frontCanvas);
    const { x, y, w, h } = TERM;
    c.save();
    rr(c, x, y, w, h, 28);
    c.fillStyle = "#0b1020";
    c.fill();
    c.clip();
    c.fillStyle = "rgba(255,255,255,.028)";
    for (let yy = y; yy < y + h; yy += 6) c.fillRect(x, yy, w, 2);
    c.fillStyle = "#1e2a44";
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(x + 40 + i * 26, y + 42, 7, 0, Math.PI * 2);
      c.fill();
    }
    c.font = `400 22px ${this.fonts.mono}`;
    spacing(c, 3);
    c.fillStyle = "#4b5570";
    c.textAlign = "right";
    c.fillText("AGENT · LIVE", x + w - 40, y + 50);
    c.textAlign = "left";
    c.font = `500 32px ${this.fonts.mono}`;
    spacing(c, 0);
    let ly = y + 114;
    for (let i = 0; i < this.termShown; i++) {
      const [t, k] = TERM_LINES[i];
      c.fillStyle = TERM_COLORS[k];
      c.fillText(t, x + 40, ly);
      ly += 48;
    }
    if (this.cursorOn) {
      c.fillStyle = ACCENT_HEX;
      c.fillRect(x + 40, ly - 27, 18, 32);
    }
    c.restore();
  }

  private drawFront() {
    const c = ctx2d(this.frontCanvas);
    const { sans, mono } = this.fonts;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = "#f4f1ea";
    c.fillRect(0, 0, PX, PY);
    const g = c.createLinearGradient(0, 0, PX, PY);
    g.addColorStop(0, "rgba(255,255,255,.4)");
    g.addColorStop(1, "rgba(0,0,0,.06)");
    c.fillStyle = g;
    c.fillRect(0, 0, PX, PY);
    c.fillStyle = ACCENT_HEX;
    c.fillRect(0, 0, PX, 300);
    rr(c, 432, 40, 160, 28, 14);
    c.fillStyle = "rgba(20,8,0,.45)";
    c.fill();
    c.fillStyle = "#fff";
    c.font = `800 176px ${sans}`;
    spacing(c, -9);
    c.fillText("FC", 62, 252);
    spacing(c, 3);
    c.font = `500 30px ${mono}`;
    c.textAlign = "right";
    c.fillStyle = "rgba(255,255,255,.95)";
    c.fillText("ACTIVISION", 952, 198);
    c.fillStyle = "rgba(255,255,255,.72)";
    c.fillText("CALL OF DUTY", 952, 242);
    c.textAlign = "left";
    c.fillStyle = "#0c1324";
    c.font = `800 128px ${sans}`;
    spacing(c, -5);
    c.fillText("Franklin", 62, 975);
    c.fillText("Cheng", 62, 1105);
    spacing(c, 2);
    c.font = `500 30px ${mono}`;
    c.fillStyle = "#4b5570";
    c.fillText("PRODUCT MANAGER · CALL OF DUTY", 72, 1192);
    c.fillStyle = ACCENT_HEX;
    c.fillText("AI AGENTS · GAMES · TOOLS", 72, 1240);
    c.fillStyle = "rgba(12,19,36,.14)";
    c.fillRect(72, 1296, 880, 2);
    // A barcode, from a fixed seed so it is the same every visit.
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    c.fillStyle = "#0c1324";
    let bx = 72;
    while (bx < 540) {
      const bw = 2 + Math.floor(rnd() * 7);
      if (rnd() > 0.42) c.fillRect(bx, 1346, bw, 90);
      bx += bw + 2;
    }
    c.textAlign = "right";
    spacing(c, 3);
    c.font = `500 26px ${mono}`;
    c.fillStyle = "#4b5570";
    c.fillText("NO. FC-0001", 952, 1385);
    c.fillStyle = "#0c1324";
    c.fillText("FRANKLIN.ROCKS", 952, 1432);
    c.textAlign = "left";
    this.drawTerm();
  }

  private drawBack() {
    const c = ctx2d(this.backCanvas);
    const { sans, mono } = this.fonts;
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    c.fillStyle = "#0f1626";
    c.fillRect(0, 0, PX, PY);
    c.fillStyle = ACCENT_HEX;
    c.fillRect(0, 0, PX, 26);
    c.fillStyle = "#070b16";
    c.fillRect(0, 170, PX, 130);
    c.fillStyle = "rgba(138,151,181,.16)";
    for (let yy = 380; yy < 1180; yy += 48) {
      for (let xx = 72 + (Math.round(yy / 48) % 2) * 24; xx < 960; xx += 48) {
        c.beginPath();
        c.arc(xx, yy, 2.2, 0, 6.283);
        c.fill();
      }
    }
    c.fillStyle = ACCENT_HEX;
    c.font = `800 440px ${sans}`;
    spacing(c, -26);
    c.textAlign = "center";
    c.fillText("FC", 512, 930);
    spacing(c, 4);
    c.font = `500 28px ${mono}`;
    c.fillStyle = "#8a97b5";
    c.fillText("IF FOUND, RETURN TO", 512, 1300);
    c.font = `500 40px ${mono}`;
    c.fillStyle = "#eef2fa";
    c.fillText("FRANKLIN.ROCKS", 512, 1358);
    c.textAlign = "left";
    c.font = `500 26px ${mono}`;
    spacing(c, 3);
    c.fillStyle = "#8a97b5";
    c.fillText("AGENTS · GAMES · TOOLS", 72, 110);
    c.textAlign = "right";
    c.fillText("FC-0001", 952, 110);
    c.textAlign = "left";
  }

  private drawStrap() {
    const c = ctx2d(this.strapCanvas);
    c.fillStyle = ACCENT_HEX;
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = "rgba(0,0,0,.07)";
    for (let x = 0; x < 1024; x += 4) c.fillRect(x, 0, 1, 128);
    c.fillStyle = "rgba(255,255,255,.05)";
    for (let y = 0; y < 128; y += 5) c.fillRect(0, y, 1024, 1);
    c.fillStyle = "#cf4f0b";
    c.fillRect(0, 0, 1024, 9);
    c.fillRect(0, 119, 1024, 9);
    c.fillStyle = "rgba(255,255,255,.95)";
    c.font = `500 34px ${this.fonts.mono}`;
    spacing(c, 6);
    c.textBaseline = "middle";
    c.textAlign = "left";
    const s = "FRANKLIN.ROCKS   ◆   AGENTS · GAMES · TOOLS   ◆   ";
    const tw = c.measureText(s).width || 1;
    c.save();
    c.translate(0, 66);
    c.scale(1024 / tw, 1);
    c.fillText(s, 0, 0);
    c.restore();
  }

  /* ================= ribbons ================= */

  private updateRibbon(mesh: THREE.Mesh, rope: P[], upV: THREE.Vector3, rightV: THREE.Vector3) {
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const uvAttr = mesh.geometry.attributes.uv as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const uv = uvAttr.array as Float32Array;
    const n = rope.length;
    let s = 0;
    this._end.copy(rope[n - 1].p).addScaledVector(upV, 0.055);
    const P_ = (i: number) => (i === n - 1 ? this._end : rope[i].p);
    for (let i = 0; i < n; i++) {
      const p = P_(i);
      const a = P_(Math.max(0, i - 1));
      const b = P_(Math.min(n - 1, i + 1));
      this._t.subVectors(b, a).normalize();
      this._s.crossVectors(this._t, this.Z);
      if (this._s.lengthSq() < 1e-6) this._s.set(1, 0, 0);
      this._s.normalize();
      const k = Math.pow(i / (n - 1), 3) * 0.85;
      this._tmp.copy(rightV).addScaledVector(this._t, -rightV.dot(this._t));
      if (this._tmp.lengthSq() > 1e-4) {
        this._tmp.normalize();
        if (this._tmp.dot(this._s) < 0 && k < 0.5) this._tmp.negate();
        this._s.lerp(this._tmp, k);
        if (this._s.lengthSq() < 1e-4) this._s.crossVectors(this._t, this.Z);
        this._s.normalize();
      }
      if (i > 0) s += p.distanceTo(P_(i - 1));
      const hw = 0.065;
      pos[i * 6] = p.x - this._s.x * hw;
      pos[i * 6 + 1] = p.y - this._s.y * hw;
      pos[i * 6 + 2] = p.z - this._s.z * hw;
      pos[i * 6 + 3] = p.x + this._s.x * hw;
      pos[i * 6 + 4] = p.y + this._s.y * hw;
      pos[i * 6 + 5] = p.z + this._s.z * hw;
      uv[i * 4] = s / 0.9;
      uv[i * 4 + 2] = s / 0.9;
    }
    posAttr.needsUpdate = true;
    uvAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }

  /* ================= physics ================= */

  private buildSim(rest: boolean) {
    const L = this.L;
    this.anchorL = new P(L.ax - L.spread, L.anchorY, 0, 0);
    this.anchorR = new P(L.ax + L.spread, L.anchorY, 0, 0);
    this.clip = new P(L.ax, L.clipY, 0, 1);
    this.bottom = new P(L.ax, L.clipY - PEND, 0, 0.6);
    this.theta = 0;
    this.thetaV = 0;
    if (!rest) {
      // Arrive mid-swing, so the first thing seen is the badge settling.
      this.clip.p.add(new THREE.Vector3(1.0, 0.6, 0.4));
      this.clip.pp.copy(this.clip.p);
      const d = new THREE.Vector3(0.62, -0.75, -0.22).normalize().multiplyScalar(PEND);
      this.bottom.p.copy(this.clip.p).add(d);
      this.bottom.pp.copy(this.bottom.p);
      this.theta = 1.1;
      this.thetaV = -3;
    }
    this.ropeA = [this.anchorL];
    this.ropeB = [this.anchorR];
    for (let i = 1; i < ROPE_N; i++) {
      const t = i / ROPE_N;
      this.ropeA.push(new P(lerp(this.anchorL.p.x, this.clip.p.x, t), lerp(this.anchorL.p.y, this.clip.p.y, t), lerp(0, this.clip.p.z, t), 2.5));
      this.ropeB.push(new P(lerp(this.anchorR.p.x, this.clip.p.x, t), lerp(this.anchorR.p.y, this.clip.p.y, t), lerp(0, this.clip.p.z, t), 2.5));
    }
    this.ropeA.push(this.clip);
    this.ropeB.push(this.clip);
    this.SEG = (Math.hypot(L.spread, L.anchorY - L.clipY) / ROPE_N) * 0.995;
    this.all = [this.anchorL, this.anchorR, ...this.ropeA.slice(1, -1), ...this.ropeB.slice(1, -1), this.clip, this.bottom];
    this.simBuilt = true;
    this.wake();
  }

  private dist(a: P, b: P, len: number) {
    this._d.subVectors(b.p, a.p);
    const l = this._d.length();
    if (l < 1e-6) return;
    const ws = a.im + b.im;
    if (!ws) return;
    const diff = (l - len) / l;
    a.p.addScaledVector(this._d, diff * (a.im / ws));
    b.p.addScaledVector(this._d, -diff * (b.im / ws));
  }

  private solveRope(r: P[]) {
    for (let i = 0; i < r.length - 1; i++) this.dist(r[i], r[i + 1], this.SEG);
  }

  private computeFrame() {
    this.up.subVectors(this.clip.p, this.bottom.p).normalize();
    this.right0.crossVectors(this.up, this.Z);
    if (this.right0.lengthSq() < 1e-6) this.right0.set(1, 0, 0);
    this.right0.normalize();
    this.fwd0.crossVectors(this.right0, this.up).normalize();
    const c = Math.cos(this.theta);
    const s = Math.sin(this.theta);
    this.right.copy(this.right0).multiplyScalar(c).addScaledVector(this.fwd0, s);
    this.fwd.copy(this.fwd0).multiplyScalar(c).addScaledVector(this.right0, -s);
    this.center.copy(this.clip.p).addScaledVector(this.up, -(RING_OFF + H / 2));
  }

  private applyGrab() {
    if (!this.drag) return;
    this.computeFrame();
    this._g.copy(this.center).addScaledVector(this.right, this.drag.gx).addScaledVector(this.up, this.drag.gy);
    this._d.subVectors(this.dragTarget, this._g).multiplyScalar(0.5);
    this.clip.p.add(this._d);
    this.bottom.p.add(this._d);
  }

  private step(dt: number, t: number) {
    const breeze = !this.still && !this.drag;
    for (const q of this.all) {
      if (q.im === 0) continue;
      const heavy = q === this.clip || q === this.bottom;
      const damp = heavy ? 0.997 : 0.99;
      let vx = (q.p.x - q.pp.x) * damp;
      let vy = (q.p.y - q.pp.y) * damp;
      let vz = (q.p.z - q.pp.z) * damp;
      const sp = Math.hypot(vx, vy, vz);
      if (sp > VMAX) {
        const k = VMAX / sp;
        vx *= k;
        vy *= k;
        vz *= k;
      }
      let ax = 0;
      let az = 0;
      if (breeze && q === this.bottom) {
        ax = Math.sin(t * 0.9) * 1.1 + Math.sin(t * 2.3) * 0.4;
        az = Math.cos(t * 0.7) * 0.6;
      }
      q.pp.copy(q.p);
      q.p.x += vx + ax * dt * dt;
      q.p.y += vy - G * dt * dt;
      q.p.z += vz + az * dt * dt;
    }
    for (let it = 0; it < 10; it++) {
      this.solveRope(this.ropeA);
      this.solveRope(this.ropeB);
      this.dist(this.clip, this.bottom, PEND);
      if (this.drag) this.applyGrab();
    }
    this.clip.p.z = clamp(this.clip.p.z, -3, 4);
    this.bottom.p.z = clamp(this.bottom.p.z, -3, 4);
    const vcx = (this.clip.p.x - this.clip.pp.x) / dt;
    this.thetaV += vcx * 0.7 * dt;
    this.thetaV += -7 * Math.sin(2 * this.theta) * dt;
    this.thetaV *= Math.exp(-1.7 * dt);
    this.theta += this.thetaV * dt;
  }

  /** How much is still moving. Used to let the scene go to sleep when motion is off. */
  private energy() {
    return this.clip.p.distanceTo(this.clip.pp) + this.bottom.p.distanceTo(this.bottom.pp) + Math.abs(this.thetaV) * 0.01;
  }

  /* ================= background ================= */

  private pointAt(E: Edge, s: number, out: THREE.Vector3) {
    const c = E.cum;
    let i = 1;
    while (i < c.length - 1 && c[i] < s) i++;
    const t = clamp((s - c[i - 1]) / Math.max(1e-6, c[i] - c[i - 1]), 0, 1);
    const a = E.pts[i - 1];
    const b = E.pts[i];
    return out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0);
  }

  private placeLabels() {
    const o = this.labOff.clone().applyAxisAngle(this.Z, -this.bg.rotation.z);
    for (const n of Object.values(this.nodes)) n.lab.position.set(n.x + o.x, n.y + o.y, 0.02);
  }

  /** With motion off, a few packets sit on the lines instead of travelling. */
  private restPackets() {
    const rest: [number, number][] = [
      [0, 0.55],
      [1, 0.5],
      [2, 0.45],
      [4, 0.5],
    ];
    this.packets = rest.map(([e, f]) => ({ e, s: this.EDGES[e].len * f, v: 0, a: 1, dying: false }));
  }

  private spawn() {
    if (this.packets.length >= MAXP) return;
    this.packets.push({ e: 0, s: 0, v: 1.4 + Math.random() * 0.6, a: 1, dying: false });
    this.nodes.plan.pulse = 1;
  }

  private nextEdge(to: NodeName) {
    if (to === "build") return 1;
    if (to === "check") return Math.random() < 0.32 ? 3 : 2;
    if (to === "retry") return 4;
    return -1;
  }

  private updateBg(dt: number) {
    if (!this.still) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawn();
        this.spawnT = 1.3 + Math.random() * 0.9;
      }
      for (let i = this.packets.length - 1; i >= 0; i--) {
        const p = this.packets[i];
        if (p.dying) {
          p.a -= dt * 3;
          if (p.a <= 0) this.packets.splice(i, 1);
          continue;
        }
        p.s += p.v * dt;
        const E = this.EDGES[p.e];
        if (p.s >= E.len) {
          this.nodes[E.to].pulse = 1;
          const n = this.nextEdge(E.to);
          if (n < 0) {
            p.dying = true;
            p.s = E.len;
          } else {
            p.e = n;
            p.s = 0;
          }
        }
      }
      for (const n of Object.values(this.nodes)) {
        n.pulse *= Math.exp(-4 * dt);
        n.sp.scale.setScalar(0.17 * (1 + 0.7 * n.pulse));
        n.sp.material.color.copy(n.base).lerp(this.ACCENT, n.pulse);
      }
    }
    const pkPos = this.pkGeo.attributes.position as THREE.BufferAttribute;
    const pkCol = this.pkGeo.attributes.color as THREE.BufferAttribute;
    const pp = pkPos.array as Float32Array;
    const pc = pkCol.array as Float32Array;
    for (let i = 0; i < MAXP; i++) {
      const p = this.packets[i];
      if (!p) {
        pp[i * 3] = 0;
        pp[i * 3 + 1] = 0;
        pp[i * 3 + 2] = -50;
        pc[i * 3] = pc[i * 3 + 1] = pc[i * 3 + 2] = 0;
        continue;
      }
      this.pointAt(this.EDGES[p.e], p.s, this._pt);
      pp[i * 3] = this._pt.x;
      pp[i * 3 + 1] = this._pt.y;
      pp[i * 3 + 2] = 0.03;
      pc[i * 3] = pc[i * 3 + 1] = pc[i * 3 + 2] = p.a;
    }
    pkPos.needsUpdate = true;
    pkCol.needsUpdate = true;
    const edCol = this.edGeo.attributes.color as THREE.BufferAttribute;
    const cc = edCol.array as Float32Array;
    for (let i = 0; i < this.edots.length; i++) {
      const d = this.edots[i];
      let g = 0;
      for (const p of this.packets) {
        if (p.e !== d.e) continue;
        const dd = d.s - p.s;
        const sig = dd < 0 ? 0.5 : 0.14;
        const v = Math.exp(-(dd * dd) / (2 * sig * sig)) * p.a;
        if (v > g) g = v;
      }
      this._c.copy(this.edDim).lerp(this.edHot, g);
      cc[i * 3] = this._c.r;
      cc[i * 3 + 1] = this._c.g;
      cc[i * 3 + 2] = this._c.b;
    }
    edCol.needsUpdate = true;
  }

  /* ================= layout ================= */

  private computeLayout(w: number, h: number) {
    const aspect = w / h;
    const narrow = w <= 820 || aspect < 0.95;
    const cam = this.camera;
    cam.aspect = aspect;
    const camZ = narrow ? 9.0 : 7.5;
    const tanH = Math.tan(THREE.MathUtils.degToRad(16));
    const halfH = camZ * tanH;
    const halfW = halfH * aspect;
    const L = this.L;
    L.narrow = narrow;
    L.ax = narrow ? 0 : halfW * 0.5;
    L.anchorY = halfH * 1.25;
    // On a phone the words sit under the badge, so it hangs in the top two fifths.
    L.clipY = narrow ? halfH * 0.78 : halfH * 0.36;
    L.spread = narrow ? 0.36 : 0.55;
    if (narrow) {
      // Shift lens: the eye sits level with the badge, so its clearcoat reflects the
      // room the way it does on a wide screen instead of catching the bright panel
      // straight ahead, while the frame itself still centres on y = 0.
      const camY = L.clipY - (RING_OFF + H / 2);
      cam.position.set(0, camY, camZ);
      cam.lookAt(0, camY, 0);
      cam.setViewOffset(w, h, 0, (camY / (2 * halfH)) * h, w, h);
    } else {
      cam.position.set(0, 0, camZ);
      cam.lookAt(0, 0, 0);
      cam.clearViewOffset();
    }
    cam.updateProjectionMatrix();
    const bgHalfH = (cam.position.z + 3.5) * tanH;
    const bgHalfW = bgHalfH * aspect;
    if (narrow) {
      this.bg.rotation.z = -Math.PI / 2;
      this.bg.scale.setScalar(clamp(bgHalfH / 4.6, 0.5, 1));
    } else {
      this.bg.rotation.z = 0;
      this.bg.scale.setScalar(clamp(bgHalfW / 5.4, 0.6, 1));
    }
    this.placeLabels();
    this.renderer.setSize(w, h, false);
  }

  private onResize() {
    if (this.disposed) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    const old = { ax: this.L.ax, ay: this.L.anchorY, narrow: this.L.narrow };
    this.computeLayout(w, h);
    if (!this.simBuilt) {
      this.buildSim(this.still);
      return;
    }
    const big = old.narrow !== this.L.narrow || Math.abs(old.ax - this.L.ax) > 0.6 || Math.abs(old.ay - this.L.anchorY) > 0.6;
    if (big) {
      this.buildSim(true);
      return;
    }
    const dx = this.L.ax - old.ax;
    const dy = this.L.anchorY - old.ay;
    for (const q of this.all) {
      q.p.x += dx;
      q.p.y += dy;
      q.pp.x += dx;
      q.pp.y += dy;
    }
    this.anchorL.p.set(this.L.ax - this.L.spread, this.L.anchorY, 0);
    this.anchorR.p.set(this.L.ax + this.L.spread, this.L.anchorY, 0);
    this.SEG = (Math.hypot(this.L.spread, this.L.anchorY - this.L.clipY) / ROPE_N) * 0.995;
    this.wake();
  }

  /* ================= interaction ================= */

  private setNdc(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  private hitBadge() {
    this.ray.setFromCamera(this.ndc, this.camera);
    const h = this.ray.intersectObject(this.hitbox, false);
    return h.length ? h[0] : null;
  }

  private clampTarget() {
    if (!this.drag) return;
    const mx = (this.anchorL.p.x + this.anchorR.p.x) / 2;
    const my = this.anchorL.p.y;
    const maxR = this.SEG * ROPE_N + RING_OFF + H / 2 - this.drag.gy + 0.05;
    const dx = this.dragTarget.x - mx;
    const dy = this.dragTarget.y - my;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      this.dragTarget.x = mx + (dx / d) * maxR;
      this.dragTarget.y = my + (dy / d) * maxR;
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    this.setNdc(e);
    const h = this.hitBadge();
    if (!h) return;
    e.preventDefault();
    const lp = this.badge.worldToLocal(h.point.clone());
    this.drag = { id: e.pointerId, gx: clamp(lp.x, -W / 2, W / 2), gy: clamp(lp.y, -H / 2, H / 2) };
    if (!this.ray.ray.intersectPlane(this.plane, this.dragTarget)) this.dragTarget.copy(h.point);
    this.clampTarget();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety; the drag works without it.
    }
    this.canvas.classList.add("grabbing");
    this.canvas.classList.remove("grab");
    this.hintDone = true;
    this.hint?.classList.remove("show");
    this.wake();
  };

  private onPointerMove = (e: PointerEvent) => {
    this.setNdc(e);
    this.par.tx = this.ndc.x;
    this.par.ty = this.ndc.y;
    if (this.drag) {
      if (e.pointerId !== this.drag.id) return;
      this.ray.setFromCamera(this.ndc, this.camera);
      if (this.ray.ray.intersectPlane(this.plane, this.dragTarget)) this.clampTarget();
    } else if (this.finePointer) {
      this.canvas.classList.toggle("grab", !!this.hitBadge());
    }
    if (!this.still) this.wake();
  };

  private onRelease = (e?: Event) => {
    const pe = e as PointerEvent | undefined;
    if (!this.drag || (pe && pe.pointerId !== undefined && pe.pointerId !== this.drag.id)) return;
    this.drag = null;
    this.canvas.classList.remove("grabbing");
    this.wake();
  };

  private onPointerLeave = () => {
    this.par.tx = 0;
    this.par.ty = 0;
    if (!this.drag) this.canvas.classList.remove("grab");
  };

  private onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    this.setNdc(t);
    if (this.hitBadge() || this.drag) e.preventDefault();
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.drag) e.preventDefault();
  };

  private onVisibility = () => {
    if (document.hidden) this.stopLoop();
    else this.wake();
  };

  /* ================= loop ================= */

  private stopLoop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Make sure frames are running again after a pause, resize or touch. */
  private wake() {
    this.asleep = false;
    this.calm = 0;
    if (this.disposed || this.raf || !this.visible || document.hidden) return;
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // With motion off and nothing in hand, the scene settles and then stops drawing.
    if (this.asleep) return;

    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 6) {
      this.step(DT, this.simT);
      this.simT += DT;
      this.acc -= DT;
      n++;
    }
    if (n === 6) this.acc = 0;
    this.computeFrame();
    this.M.makeBasis(this.right, this.up, this.fwd);
    this.M.setPosition(this.center);
    this.badge.matrix.copy(this.M);
    this.badge.matrixWorldNeedsUpdate = true;
    this.badge.updateMatrixWorld(true);
    this.M.setPosition(this.clip.p);
    this.ring.matrix.copy(this.M);
    this.ring.matrixWorldNeedsUpdate = true;
    this.updateRibbon(this.ribA, this.ropeA, this.up, this.right);
    this.updateRibbon(this.ribB, this.ropeB, this.up, this.right);

    if (!this.still) {
      this.par.x += (this.par.tx - this.par.x) * 0.04;
      this.par.y += (this.par.ty - this.par.y) * 0.04;
      const drift = this.finePointer ? 0 : Math.sin(this.simT * 0.15) * 0.4;
      this.bg.position.x = this.par.x * 0.35 + drift;
      this.bg.position.y = this.par.y * 0.25;
      this.termT += dt;
      this.blinkT += dt;
      let dirty = false;
      if (this.termShown < TERM_LINES.length && this.termT > 0.7) {
        this.termShown++;
        this.termT = 0;
        dirty = true;
      } else if (this.termShown === TERM_LINES.length && this.termT > 4.6) {
        this.termShown = 1;
        this.termT = 0;
        dirty = true;
      }
      if (this.blinkT > 0.53) {
        this.blinkT = 0;
        this.cursorOn = !this.cursorOn;
        dirty = true;
      }
      if (dirty) {
        this.drawTerm();
        this.frontTex.needsUpdate = true;
      }
    }
    this.updateBg(dt);

    // The hint sits beside the badge, or under it when there is no room.
    if (!this.hintDone && this.hint) {
      const w = this.host.clientWidth;
      const h = this.host.clientHeight;
      this.hp.copy(this.center).addScaledVector(this.right, W / 2 + 0.12).project(this.camera);
      let x = ((this.hp.x + 1) / 2) * w;
      let y = ((1 - this.hp.y) / 2) * h - 8;
      const below = this.L.narrow || x > w - 190;
      if (below) {
        this.hp.copy(this.center).addScaledVector(this.up, -(H / 2 + (this.L.narrow ? 0.12 : 0.2))).project(this.camera);
        x = ((this.hp.x + 1) / 2) * w;
        y = ((1 - this.hp.y) / 2) * h;
      }
      this.hint.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${below ? " translate(-50%,0)" : ""}`;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.still && !this.drag) {
      this.calm = this.energy() < 0.0004 ? this.calm + 1 : 0;
      if (this.calm > 40) this.asleep = true;
    }
  };
}
