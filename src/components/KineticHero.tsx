"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { field } from "@/lib/field/engine";
import { useMotionOff } from "@/lib/useReducedMotion";

/*
  A page's opening screen. Its words, one line each, are set width-justified
  and drawn through a liquid WebGL shader over a topographic contour field:
  the cursor (or a finger) smears the letters, each glyph rises in on load,
  and scrolling melts the type while the screen stays pinned.

  The real <h1> is always in the DOM. With WebGL it is laid out but invisible
  (the canvas draws exactly the same glyphs in the same place); without WebGL,
  with reduced motion, or while the site's pause button is on, the h1 is the
  name and nothing moves on its own.
*/

const N = 14;
const TRACK = -0.045;
const BASE = 100;

const VS = `attribute vec2 aPos;
varying vec2 vUv;
void main(){vUv=aPos*0.5+0.5;gl_Position=vec4(aPos,0.0,1.0);}`;

const FS = `#define N 14
uniform vec2 uRes;uniform float uTime;uniform float uScroll;uniform float uIntro;uniform float uAmbient;
uniform sampler2D uTex;uniform vec4 uRect;uniform vec4 uP[N];uniform float uS[N];
varying vec2 vUv;
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}
float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<3;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=0.5;}return v;}
void main(){
  vec2 uv=vUv;float asp=uRes.x/uRes.y;vec2 st=vec2(uv.x*asp,uv.y);
  vec2 d=vec2(0.0);
  for(int i=0;i<N;i++){vec4 p=uP[i];float s=uS[i];vec2 rel=st-vec2(p.x*asp,p.y);float g=exp(-dot(rel,rel)*58.0)*s;d-=p.zw*g;d-=rel*g*0.5;}
  float ii=1.0-uIntro;
  if(uAmbient>0.5){vec2 q=st*2.2;d+=(vec2(fbm(q+uTime*0.12),fbm(q-uTime*0.1+5.2))-0.5)*0.018;}
  if(ii>0.001){d+=(vec2(fbm(st*3.5+uTime*0.9),fbm(st*3.5-uTime*0.7+3.1))-0.5)*ii*ii*0.22;}
  vec2 dI=d;
  float sc=uScroll*uScroll;
  if(sc>0.0005){d.y+=sc*0.9*(0.35+0.65*fbm(st*5.0+vec2(0.0,-uTime*0.3)));d.x+=(fbm(st*7.0+uTime*0.2)-0.5)*sc*0.4;}
  vec2 duv=vec2(d.x/asp,d.y);
  vec2 dIuv=vec2(dI.x/asp,dI.y);
  vec2 bp=st*1.35+duv*0.5+vec2(0.0,uTime*0.012);
  float h=fbm(bp+0.45*fbm(bp*1.6+2.0));
  float lv=h*17.0;
#ifdef HAS_D
  float fw=fwidth(lv)+0.002;
#else
  float fw=26.0/uRes.y;
#endif
  float c=abs(fract(lv)-0.5);
  float line=smoothstep(0.5-1.7*fw,0.5-0.5*fw,c);
  float major=step(mod(floor(lv+0.5),4.0),0.5);
  float vig=0.55+0.45*smoothstep(0.0,0.5,uv.y);
  vec3 bg=vec3(0.027,0.039,0.071);
  vec3 lc=vec3(0.17,0.22,0.35);
  vec3 col=mix(bg,lc,line*(0.3+0.45*major)*vig*(1.0-0.6*sc));
  vec2 tuv=(uv+duv-uRect.xy)/uRect.zw;
  vec2 ch=(dIuv+(duv-dIuv)*0.03)/uRect.zw*0.11;
  float a=texture2D(uTex,tuv).a;
  float aR=texture2D(uTex,tuv+ch).a;
  float aB=texture2D(uTex,tuv-ch).a;
  float inb=step(0.0,tuv.x)*step(tuv.x,1.0)*step(0.0,tuv.y)*step(tuv.y,1.0);
  float m=length(dI);
  float fr=smoothstep(0.003,0.07,m);
  float edge=clamp(abs(aR-aB)*1.7,0.0,1.0)*max(fr,sc*0.8);
  float fringe=max(aR,aB)*edge;
  float alpha=max(a,fringe)*inb;
  vec3 orange=vec3(1.0,0.416,0.102);
  vec3 ink=vec3(0.955,0.965,0.985);
  vec3 tcol=mix(ink,orange,clamp(fringe*(1.0-a)+fr*0.22+ii*0.55+sc*0.18,0.0,1.0));
  alpha*=1.0-smoothstep(0.2,0.8,uScroll);
  col=mix(col,tcol,alpha);
  gl_FragColor=vec4(col,1.0);
}`;

type Word = {
  str: string;
  xs: number[];
  inkL: number;
  inkW: number;
  cap: number;
  lh: number;
  size: number;
  baseline: number;
};

type Layout = {
  words: Word[];
  tx: number;
  ty: number;
  tw: number;
  th: number;
  M: number;
  cx: number;
  cy: number;
  hw: number;
  hh: number;
};

type Uniforms = Record<"uRes" | "uTime" | "uScroll" | "uIntro" | "uAmbient" | "uTex" | "uRect" | "uP" | "uS", WebGLUniformLocation | null>;

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Each headline's intro plays once per visit, not again after the pause button is toggled. */
const introPlayed = new Set<string>();

export type KineticAction = {
  label: string;
  href: string;
  primary?: boolean;
  /** Opens in a new tab and gets the outward arrow. */
  external?: boolean;
};

type Props = {
  /** The headline, one entry per line. Drawn in capitals. */
  lines: string[];
  tagline: ReactNode;
  proof?: { value: string; label: string }[];
  actions?: KineticAction[];
  /** Label at the bottom right, naming what comes after the hero. */
  next?: string;
};

export function KineticHero({ lines, tagline, proof = [], actions = [], next }: Props) {
  const motionOff = useMotionOff();
  const rootRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const foldRef = useRef<HTMLDivElement>(null);
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const affRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const key = lines.join("\n");

  useEffect(() => {
    const root = rootRef.current;
    const hero = pinRef.current;
    const stage = stageRef.current;
    const fold = foldRef.current;
    const h1 = h1Ref.current;
    const aff = affRef.current;
    if (!root || !hero || !stage || !fold || !h1 || !aff) return;
    const WORDS = key.split("\n").map((w) => w.toUpperCase());
    const lineEls = Array.from(h1.querySelectorAll<HTMLElement>(".khero-line"));
    if (lineEls.length !== WORDS.length) return;

    // Read the live state too: on hydration the hook reports the server value first.
    const still = motionOff || field.motionOff;
    const canvas = still ? null : canvasRef.current;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    aff.textContent = coarse ? "Drag across the name" : "Move your cursor";

    // The same Archivo face next/font loaded for the page, by its generated family name.
    const family =
      getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() ||
      "Archivo, system-ui, sans-serif";
    const FONT = ` ${family}`;

    let cancelled = false;
    let raf = 0;
    let fontTimer = 0;
    let ro: ResizeObserver | null = null;
    const cleanups: (() => void)[] = [];

    if (still) root.setAttribute("data-still", "");
    else root.removeAttribute("data-still");

    /* ---------- type layout (canvas is the source of truth) ---------- */
    const mctx = document.createElement("canvas").getContext("2d");
    const measure = (str: string): Word => {
      const xs: number[] = [];
      if (!mctx) return { str, xs: [...str].map((_, i) => i * 60), inkL: 0, inkW: str.length * 60, cap: 72, lh: 1, size: BASE, baseline: 0 };
      mctx.font = `800 ${BASE}px${FONT}`;
      for (let i = 0; i < str.length; i++) xs.push(mctx.measureText(str.slice(0, i)).width + i * TRACK * BASE);
      const m0 = mctx.measureText(str[0]);
      const mL = mctx.measureText(str[str.length - 1]);
      const mA = mctx.measureText(str);
      const inkL = -m0.actualBoundingBoxLeft;
      const inkR = xs[str.length - 1] + mL.actualBoundingBoxRight;
      const asc = mA.fontBoundingBoxAscent || BASE * 0.9;
      const desc = mA.fontBoundingBoxDescent || BASE * 0.2;
      return {
        str,
        xs,
        inkL,
        inkW: inkR - inkL,
        cap: mA.actualBoundingBoxAscent || BASE * 0.72,
        lh: (2 * mA.actualBoundingBoxAscent - asc + desc) / BASE,
        size: BASE,
        baseline: 0,
      };
    };

    let L: Layout | null = null;
    let W = 1;
    let H = 1;
    let useGL = false;

    const layout = () => {
      W = hero.clientWidth || 1;
      H = hero.clientHeight || 1;
      const avail = stage.clientWidth;
      const cs = getComputedStyle(hero);
      const stageH = H - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - fold.offsetHeight;
      // Each line is scaled to fill the measure; a gap sized to the line below separates them.
      const words = WORDS.map(measure);
      const gapR = 0.075;
      const caps = words.map((w) => w.cap / BASE);
      const sizes = words.map((w) => (BASE * avail) / w.inkW);
      const total = () => sizes.reduce((h, sz, i) => h + caps[i] * sz + (i > 0 ? gapR * sz : 0), 0);
      let blockH = total();
      const maxH = stageH * 0.88;
      if (blockH > maxH) {
        const k = maxH / blockH;
        for (let i = 0; i < sizes.length; i++) sizes[i] *= k;
        blockH = total();
      }
      let y = 0;
      words.forEach((w, i) => {
        const el = lineEls[i];
        const sz = sizes[i];
        const gap = i > 0 ? gapR * sz : 0;
        el.style.fontSize = `${sz}px`;
        el.style.height = `${caps[i] * sz}px`;
        el.style.lineHeight = String(w.lh);
        el.style.marginTop = i > 0 ? `${gap}px` : "";
        y += gap + caps[i] * sz;
        w.size = sz;
        w.baseline = y;
      });
      h1.style.height = `${blockH}px`;
      if (!useGL) {
        // DOM fallback: the browser-rendered lines must never run past the gutters.
        for (const el of lineEls) {
          const rg = document.createRange();
          rg.selectNodeContents(el);
          const w = rg.getBoundingClientRect().width;
          if (w > avail + 0.5) el.style.fontSize = `${(parseFloat(el.style.fontSize) * avail) / w}px`;
        }
      }
      const hr = hero.getBoundingClientRect();
      const r = h1.getBoundingClientRect();
      const left = r.left - hr.left;
      const top = r.top - hr.top;
      const M = Math.round(Math.min(200, Math.max(60, H * 0.14)));
      L = {
        words,
        M,
        tx: left - M,
        ty: top - M,
        tw: avail + 2 * M,
        th: blockH + 2 * M,
        cx: (left + avail / 2) / W,
        cy: 1 - (top + blockH / 2) / H,
        hw: avail / 2 / W,
        hh: blockH / 2 / H,
      };
    };

    /* ---------- WebGL ---------- */
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    const uni = {} as Uniforms;
    let tex: WebGLTexture | null = null;
    let tcan: HTMLCanvasElement | null = null;
    let tctx: CanvasRenderingContext2D | null = null;
    let texW = 0;
    let texH = 0;
    let gdpr = Math.min(2, window.devicePixelRatio || 1);
    const P = new Float32Array(N * 4);
    const S = new Float32Array(N);
    let head = -1;
    let lastSpawn: { x: number; y: number } | null = null;

    const compile = (g: WebGLRenderingContext, type: number, src: string) => {
      const s = g.createShader(type);
      if (!s) return null;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) {
        console.warn(g.getShaderInfoLog(s));
        return null;
      }
      return s;
    };

    const initGL = (cv: HTMLCanvasElement) => {
      const opts: WebGLContextAttributes = {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        powerPreference: "high-performance",
      };
      let g: WebGLRenderingContext | WebGL2RenderingContext | null = null;
      let v2 = false;
      try {
        g = cv.getContext("webgl2", opts);
        v2 = !!g;
      } catch {
        g = null;
      }
      if (!g) {
        try {
          g = cv.getContext("webgl", opts);
        } catch {
          g = null;
        }
      }
      if (!g) return false;
      const hasD = v2 || !!g.getExtension("OES_standard_derivatives");
      const prec = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";
      const vsrc = (v2 ? "#version 300 es\n#define attribute in\n#define varying out\n" : "") + VS;
      const fsrc = v2
        ? "#version 300 es\n#define HAS_D\nprecision highp float;\nout vec4 fragColor;\n#define gl_FragColor fragColor\n#define texture2D texture\n#define varying in\n" +
          FS
        : (hasD ? "#extension GL_OES_standard_derivatives : enable\n#define HAS_D\n" : "") + prec + FS;
      const vs = compile(g, g.VERTEX_SHADER, vsrc);
      const fs = compile(g, g.FRAGMENT_SHADER, fsrc);
      if (!vs || !fs) return false;
      const prog = g.createProgram();
      if (!prog) return false;
      g.attachShader(prog, vs);
      g.attachShader(prog, fs);
      g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS)) {
        console.warn(g.getProgramInfoLog(prog));
        return false;
      }
      g.useProgram(prog);
      const buf = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const loc = g.getAttribLocation(prog, "aPos");
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      for (const n of ["uRes", "uTime", "uScroll", "uIntro", "uAmbient", "uTex", "uRect"] as const) {
        uni[n] = g.getUniformLocation(prog, n);
      }
      uni.uP = g.getUniformLocation(prog, "uP[0]") || g.getUniformLocation(prog, "uP");
      uni.uS = g.getUniformLocation(prog, "uS[0]") || g.getUniformLocation(prog, "uS");
      tex = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, tex);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      g.uniform1i(uni.uTex, 0);
      tcan = document.createElement("canvas");
      tctx = tcan.getContext("2d");
      if (!tctx) return false;
      gl = g;
      return true;
    };

    const resizeGL = () => {
      if (!canvas) return;
      canvas.width = Math.round(W * gdpr);
      canvas.height = Math.round(H * gdpr);
    };

    const uploadText = () => {
      if (!gl || !tcan) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (tcan.width === texW && tcan.height === texH) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, tcan);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tcan);
        texW = tcan.width;
        texH = tcan.height;
      }
    };

    const textDpr = (hi: boolean) => {
      const d = Math.min(window.devicePixelRatio || 1, 2, 3072 / (L?.tw || 1));
      return hi ? d : Math.min(d, 1);
    };

    /** `elapsed` is seconds since the intro started; Infinity means settled. */
    const drawText = (elapsed: number, dpr: number) => {
      if (!L || !tcan || !tctx) return;
      const w = Math.round(L.tw * dpr);
      const h = Math.round(L.th * dpr);
      if (tcan.width !== w || tcan.height !== h) {
        tcan.width = w;
        tcan.height = h;
      }
      const x = tctx;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.clearRect(0, 0, L.tw, L.th);
      x.fillStyle = "#fff";
      x.textBaseline = "alphabetic";
      let gi = 0;
      for (const wd of L.words) {
        x.font = `800 ${wd.size}px${FONT}`;
        for (let i = 0; i < wd.str.length; i++, gi++) {
          let q = 1;
          if (elapsed !== Infinity) {
            const st = 0.1 + gi * 0.055;
            q = easeOutExpo(Math.min(1, Math.max(0, (elapsed - st) / 0.95)));
          }
          if (q <= 0) continue;
          const px = L.M + ((wd.xs[i] - wd.inkL) * wd.size) / BASE;
          const py = L.M + wd.baseline;
          x.globalAlpha = q;
          x.setTransform(dpr, 0, 0, dpr * (1 + (1 - q) * 0.5), px * dpr, (py + (1 - q) * wd.size * 0.5) * dpr);
          x.fillText(wd.str[i], 0, 0);
        }
      }
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalAlpha = 1;
    };

    const render = (t: number, sp: number, intro: number) => {
      if (!gl || !canvas) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uni.uRes, canvas.width, canvas.height);
      gl.uniform1f(uni.uTime, t);
      gl.uniform1f(uni.uScroll, sp);
      gl.uniform1f(uni.uIntro, intro);
      gl.uniform1f(uni.uAmbient, 1);
      if (L) gl.uniform4f(uni.uRect, L.tx / W, 1 - (L.ty + L.th) / H, L.tw / W, L.th / H);
      else gl.uniform4f(uni.uRect, 0, 0, 1, 1);
      gl.uniform4fv(uni.uP, P);
      gl.uniform1fv(uni.uS, S);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    /* ---------- interaction: liquid points ---------- */
    const spawn = (x: number, y: number, vx: number, vy: number, s: number) => {
      head = (head + 1) % N;
      P[head * 4] = x;
      P[head * 4 + 1] = y;
      P[head * 4 + 2] = vx;
      P[head * 4 + 3] = vy;
      S[head] = s;
      lastSpawn = { x, y };
    };
    const place = (x: number, y: number, vx: number, vy: number, s: number) => {
      if (!lastSpawn || head < 0 || Math.hypot(x - lastSpawn.x, y - lastSpawn.y) > 0.012) {
        spawn(x, y, vx, vy, s);
      } else {
        const o = head * 4;
        P[o] = x;
        P[o + 1] = y;
        P[o + 2] = P[o + 2] * 0.5 + vx * 0.5;
        P[o + 3] = P[o + 3] * 0.5 + vy * 0.5;
        S[head] = Math.max(S[head], s);
      }
    };

    let lp: { x: number; y: number; t: number } | null = null;
    let lastInput = -1e9;
    let affGone = false;
    let auto: { x: number; y: number; t: number } | null = null;
    const toUV = (cx: number, cy: number) => {
      const r = hero.getBoundingClientRect();
      return { x: (cx - r.left) / W, y: 1 - (cy - r.top) / H };
    };
    const onMove = (cx: number, cy: number, now: number, scale: number) => {
      const { x, y } = toUV(cx, cy);
      if (y < -0.1 || y > 1.1) {
        lp = null;
        return;
      }
      lastInput = now;
      if (!affGone) {
        affGone = true;
        aff.classList.add("is-gone");
      }
      if (lp && now - lp.t < 200) {
        const dt = Math.max(0.004, (now - lp.t) / 1000);
        const dx = (x - lp.x) * (W / H);
        const dy = y - lp.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.0004) {
          const spd = Math.min(1, d / dt / 2.2);
          const k = (0.015 + 0.075 * spd) / d;
          place(x, y, dx * k, dy * k, (0.35 + 0.65 * spd) * scale);
        }
      }
      lp = { x, y, t: now };
    };
    const burst = (cx: number, cy: number) => {
      const u = toUV(cx, cy);
      lastInput = performance.now();
      spawn(u.x, u.y, 0, 0, 1.4);
    };
    const autoPointer = (t: number, now: number) => {
      if (!L) return;
      const a = t * 0.42;
      const x = L.cx + Math.sin(a * 0.9) * L.hw * 0.8 + Math.sin(a * 2.7) * L.hw * 0.08;
      const y = L.cy + Math.cos(a * 0.63) * L.hh * 1.1;
      if (auto && now - auto.t < 400) {
        const dx = (x - auto.x) * (W / H);
        const dy = y - auto.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        place(x, y, (dx / d) * 0.03, (dy / d) * 0.03, 0.3);
      }
      auto = { x, y, t: now };
    };

    /* ---------- loop ---------- */
    let t0 = 0;
    let last = 0;
    let tStart = -1;
    let introDone = false;
    let sp = -1;
    let frames = 0;
    let acc = 0;
    let drops = 0;
    let fontsReady = false;

    // How far through the pinned run the visitor has scrolled, 0 to 1.
    const progress = () => {
      const run = root.offsetHeight - H;
      if (run <= 0) return 0;
      return Math.min(1, Math.max(0, -root.getBoundingClientRect().top / Math.min(run, H)));
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!t0) {
        t0 = now;
        last = now;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = (now - t0) / 1000;
      const nsp = progress();
      if (nsp !== sp) {
        sp = nsp;
        fold.style.opacity = String(Math.max(0, 1 - sp * 1.6));
        fold.style.transform = `translate3d(0,${(-sp * 70).toFixed(2)}px,0)`;
        fold.style.visibility = sp >= 0.62 ? "hidden" : "";
        // Past the melt, the hero hands the screen back to the site's own ground.
        if (canvas) canvas.style.opacity = String(1 - smoothstep(0.45, 0.95, sp));
      }
      if (document.hidden || sp >= 1) return;
      const decay = Math.exp(-dt * 2.4);
      for (let i = 0; i < N; i++) S[i] *= decay;
      if (L && now - lastInput > 2000) autoPointer(t, now);
      let intro = 1;
      if (tStart < 0) intro = 0;
      else if (!introDone) {
        const e = (now - tStart) / 1000;
        intro = easeOutCubic(Math.min(1, e / 1.9));
        if (e >= 1.75) {
          introDone = true;
          introPlayed.add(key);
          drawText(Infinity, textDpr(true));
          uploadText();
        } else {
          drawText(e, textDpr(false));
          uploadText();
        }
      }
      render(t, sp, intro);
      if (introDone) {
        acc += dt;
        frames++;
        if (frames >= 80) {
          if (acc / frames > 0.0185 && gdpr > 1 && drops < 2) {
            gdpr = Math.max(1, gdpr - 0.5);
            drops++;
            resizeGL();
          }
          frames = 0;
          acc = 0;
        }
      }
    };

    /* ---------- boot ---------- */
    const forceNoGL = /[?&]nogl/.test(window.location.search);
    useGL = !!canvas && !forceNoGL && initGL(canvas);

    const stopGL = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      useGL = false;
      root.removeAttribute("data-gl");
      fold.style.opacity = "";
      fold.style.transform = "";
      fold.style.visibility = "";
    };

    if (useGL && canvas) {
      root.setAttribute("data-gl", "");
      W = hero.clientWidth;
      H = hero.clientHeight;
      resizeGL();
      raf = requestAnimationFrame(frame);

      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        onMove(e.clientX, e.clientY, performance.now(), 1);
      };
      const onPointerDown = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        burst(e.clientX, e.clientY);
      };
      const onTouchStart = (e: TouchEvent) => {
        lp = null;
        const tc = e.touches[0];
        if (tc) burst(tc.clientX, tc.clientY);
      };
      const onTouchMove = (e: TouchEvent) => {
        const tc = e.touches[0];
        if (tc) onMove(tc.clientX, tc.clientY, performance.now(), 1.3);
      };
      const onVisibility = () => {
        last = performance.now();
      };
      // If the GPU drops the context, fall back to the DOM name.
      const onLost = (e: Event) => {
        e.preventDefault();
        stopGL();
        gl = null;
        if (fontsReady) layout();
      };
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerdown", onPointerDown, { passive: true });
      hero.addEventListener("touchstart", onTouchStart, { passive: true });
      hero.addEventListener("touchmove", onTouchMove, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      canvas.addEventListener("webglcontextlost", onLost);
      cleanups.push(() => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerdown", onPointerDown);
        hero.removeEventListener("touchstart", onTouchStart);
        hero.removeEventListener("touchmove", onTouchMove);
        document.removeEventListener("visibilitychange", onVisibility);
        canvas.removeEventListener("webglcontextlost", onLost);
      });
    } else {
      stopGL();
    }

    const relayout = () => {
      layout();
      if (useGL) {
        resizeGL();
        if (introDone) {
          drawText(Infinity, textDpr(true));
          uploadText();
        }
      }
    };

    const fontsP: Promise<unknown> = document.fonts?.load
      ? Promise.race([
          document.fonts.ready.then(() => document.fonts.load(`800 100px${FONT}`)),
          new Promise((r) => {
            fontTimer = window.setTimeout(r, 3000);
          }),
        ])
      : Promise.resolve();

    fontsP
      .catch(() => {})
      .then(() => {
        if (cancelled) return;
        fontsReady = true;
        layout();
        if (useGL) {
          if (introPlayed.has(key)) {
            // Coming back from a pause: settle straight into the finished name.
            tStart = performance.now() - 2000;
            introDone = true;
            drawText(Infinity, textDpr(true));
            uploadText();
          } else tStart = performance.now();
        }
        root.setAttribute("data-ready", "");
        if (typeof ResizeObserver !== "undefined") {
          ro = new ResizeObserver(() => {
            if (fontsReady) relayout();
          });
          ro.observe(hero);
        } else {
          window.addEventListener("resize", relayout);
          cleanups.push(() => window.removeEventListener("resize", relayout));
        }
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(fontTimer);
      ro?.disconnect();
      for (const fn of cleanups) fn();
      if (gl) {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        gl = null;
      }
      if (canvas) canvas.style.opacity = "";
      fold.style.opacity = "";
      fold.style.transform = "";
      fold.style.visibility = "";
      root.removeAttribute("data-gl");
    };
  }, [motionOff, key]);


  return (
    <div ref={rootRef} className="khero">
      <section ref={pinRef} className="khero-pin" aria-label="Intro">
        {/* A fresh canvas each time motion comes back on: a lost context cannot be reused. */}
        {!motionOff && <canvas ref={canvasRef} className="khero-canvas" aria-hidden="true" />}

        <div ref={stageRef} className="khero-stage">
          <h1 ref={h1Ref} className="khero-name">
            {lines.map((line, i) => (
              <span key={`${i}-${line}`} className="khero-line">
                {i > 0 && <span className="sr-only"> </span>}
                {line}
              </span>
            ))}
          </h1>
        </div>

        <div ref={foldRef} className="khero-fold">
          <div className="khero-below">
            <p className="khero-tag">{tagline}</p>
            {proof.length > 0 && (
              <ul className="khero-proof" aria-label="Proof points">
                {proof.map((p) => (
                  <li key={p.label}>
                    <span className="khero-v">{p.value}</span>
                    <span className="khero-k">{p.label}</span>
                  </li>
                ))}
              </ul>
            )}
            {actions.length > 0 && (
              <div className="khero-cta">
                {actions.map((action) => {
                  const cls = action.primary ? "khero-btn khero-btn-primary" : "khero-btn";
                  const arrow = action.primary ? null : (
                    <span className="khero-arr" aria-hidden="true">
                      {action.external ? "↗" : "→"}
                    </span>
                  );
                  if (action.external || !action.href.startsWith("/")) {
                    return (
                      <a
                        key={action.href}
                        className={cls}
                        href={action.href}
                        {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      >
                        {action.label}
                        {arrow}
                      </a>
                    );
                  }
                  return (
                    <Link key={action.href} className={cls} href={action.href}>
                      {action.label}
                      {arrow}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
          <div className="khero-hint">
            <span className="khero-sc">
              <span className="khero-bar" aria-hidden="true" />
              Scroll
            </span>
            <span className="khero-aff" aria-hidden="true">
              <span ref={affRef}>Move your cursor</span>
            </span>
            <span className="khero-nx">{next}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
