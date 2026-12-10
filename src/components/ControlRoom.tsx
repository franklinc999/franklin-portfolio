"use client";

import { useEffect, useRef, useState } from "react";
import { useMotionOff } from "@/lib/useReducedMotion";

/*
  The Pen Factory as an isometric glass building. Nine agents sit at desks on
  four floors. A desk lights up while its agent works, and finished work flies
  to the next desk as an orange arc. The roles are real; every job shown here
  is made up on the spot.
*/

type Room = { name: string; agents: string[] };
type Floor = { name: string; tag: string; rooms: Room[] };

const FLOORS: Floor[] = [
  { name: "Ops room", tag: "L1", rooms: [{ name: "Ops room", agents: ["Ops lead", "Fixer"] }] },
  {
    name: "Data + Intel",
    tag: "L2",
    rooms: [
      { name: "Data lab", agents: ["Analyst"] },
      { name: "Intel library", agents: ["Scout", "Archivist"] },
    ],
  },
  {
    name: "Writers + QA",
    tag: "L3",
    rooms: [
      { name: "Writers room", agents: ["Writer"] },
      { name: "QA range", agents: ["QA"] },
    ],
  },
  { name: "Comms + Exec", tag: "L4", rooms: [{ name: "Comms + Exec office", agents: ["Courier", "Assistant"] }] },
];

const NAMES = FLOORS.flatMap((f) => f.rooms.flatMap((r) => r.agents));
const HANDOFF = new RegExp(`→ (${NAMES.join("|")})`);

type Job = { busy: string; line: string; to?: string };

type Agent = {
  name: string;
  floor: number;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  z: number;
  state: "idle" | "work";
  glow: number;
  t0: number;
  dur: number;
  job: Job | null;
  pending: boolean;
  last: string | null;
  seed: number;
};

type Particle = { a: Agent; b: Agent; t: number; dur: number; lift: number; done: boolean };
type Ripple = { a: Agent; t: number };

type FeedItem = { id: number; time: string; who: string; line: string; animate: boolean };
type Tip = { name: string; where: string; status: string; idle: boolean; x: number; y: number };

/* Building geometry, in world units. */
const W = 300;
const D = 96;
const DW = 54;
const DD = 42;
const Y0 = (D - DD) / 2;
const FH = 116;
const T = 7;
const DH = 9;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;
const FLOOR_COUNT = FLOORS.length;

/* Palette: the site's signal orange. */
const ACC = "255,138,61";
const ACC_HI = "255,170,110";

const pick = <X,>(arr: X[]): X => arr[Math.floor(Math.random() * arr.length)];
const ri = (n: number) => Math.floor(Math.random() * n);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* Sample jobs, in the spirit of the real ones. `to` is who gets the handoff. */
const JOBS: Record<string, () => Job> = {
  "Ops lead": () =>
    pick([
      { busy: `routing ${2 + ri(4)} requests`, line: "routed the morning's requests → Analyst", to: "Analyst" },
      { busy: "checking the AI budget", line: "spend at 58% of the line to reset · all jobs allowed" },
      { busy: "pacing spend", line: "over the line · paused optional AI work until tomorrow" },
      { busy: "routing a ticket", line: "new ticket routed → Scout", to: "Scout" },
    ]),
  Fixer: () =>
    pick([
      { busy: "rerunning a silent job", line: "caught a job that exited 0 but did no work, reran it, passed" },
      { busy: "retrying a timeout", line: "retried a transient error · passed on attempt 2" },
      { busy: "checking 12 contracts", line: "12 outcome contracts checked · 0 stale" },
      { busy: "escalating a stuck job", line: "could not fix a stuck pipeline · incident note → Assistant", to: "Assistant" },
    ]),
  Analyst: () =>
    pick([
      { busy: "checking data freshness", line: "data fresh, readout drafted → Writer", to: "Writer" },
      { busy: "hourly freshness check", line: "hourly check: every source fresh" },
      { busy: "writing a readout", line: "performance readout ready → QA", to: "QA" },
    ]),
  Scout: () =>
    pick([
      { busy: "reconciling schedules", line: "schedule mismatch found → Assistant", to: "Assistant" },
      { busy: "watching the ticket queue", line: `${1 + ri(4)} new tickets triaged → Ops lead`, to: "Ops lead" },
      { busy: "cross-checking dates", line: "release dates agree across 3 systems" },
    ]),
  Archivist: () =>
    pick([
      { busy: "updating the inventory", line: `inventory updated · ${1 + ri(3)} items retired` },
      { busy: "logging a decision", line: "decision logged with its evidence" },
      { busy: "filing readouts", line: "filed this week's readouts" },
    ]),
  Writer: () =>
    pick([
      { busy: "drafting an announcement", line: "announcement drafted → QA", to: "QA" },
      { busy: "rebuilding the weekly deck", line: "source changed · weekly deck rebuilt → QA", to: "QA" },
    ]),
  QA: () =>
    pick([
      { busy: "reviewing a draft", line: `draft reviewed · ${1 + ri(3)} fixes → Courier`, to: "Courier" },
      { busy: "running the self-test", line: "self-test 20/20 passed" },
      { busy: "checking the template", line: "every section filled, every link resolves" },
    ]),
  Courier: () =>
    pick([
      { busy: "holding for approval", line: `holding ${1 + ri(3)} drafts for approval` },
      { busy: "sending what's approved", line: "sent 1 approved update → Archivist", to: "Archivist" },
    ]),
  Assistant: () =>
    pick([
      { busy: "writing the hourly briefing", line: `hourly briefing written · ${1 + ri(4)} approvals waiting` },
      { busy: "noting a mismatch", line: "schedule mismatch flagged in the briefing" },
      { busy: "closing the hour", line: "briefing out · 1 incident noted → Archivist", to: "Archivist" },
    ]),
};

/* Oldest first; they land in the feed in this order. */
const SEED_FEED: [string, string][] = [
  ["Assistant", "hourly briefing written · 2 approvals waiting"],
  ["Archivist", "decision logged with its evidence"],
  ["Fixer", "caught a job that exited 0 but did no work, reran it, passed"],
  ["Analyst", "data fresh, readout drafted → Writer"],
  ["QA", "self-test 20/20 passed"],
  ["Scout", "schedule mismatch found → Assistant"],
  ["Courier", "holding 2 drafts for approval"],
];

function buildAgents(): Agent[] {
  const list: Agent[] = [];
  FLOORS.forEach((f, fi) => {
    const total = f.rooms.reduce((n, r) => n + r.agents.length, 0);
    let x = 0;
    for (const room of f.rooms) {
      const width = (W * room.agents.length) / total;
      const spacing = width / room.agents.length;
      room.agents.forEach((name, k) => {
        const cx = x + spacing * (k + 0.5);
        const x0 = cx - DW / 2;
        list.push({
          name,
          floor: fi,
          x0,
          y0: Y0,
          cx,
          cy: Y0 + DD / 2,
          z: fi * FH,
          state: "idle",
          glow: 0,
          t0: 0,
          dur: 0,
          job: null,
          pending: false,
          last: null,
          seed: Math.random() * 10,
        });
      });
      x += width;
    }
  });
  return list;
}

/* Where the walls between rooms stand on a floor, in world x. */
function partitions(f: Floor): number[] {
  const total = f.rooms.reduce((n, r) => n + r.agents.length, 0);
  const xs: number[] = [];
  let x = 0;
  f.rooms.forEach((room, i) => {
    if (i > 0) xs.push(x);
    x += (W * room.agents.length) / total;
  });
  return xs;
}

function roomSpans(f: Floor): { name: string; x0: number; x1: number }[] {
  const total = f.rooms.reduce((n, r) => n + r.agents.length, 0);
  const spans: { name: string; x0: number; x1: number }[] = [];
  let x = 0;
  for (const room of f.rooms) {
    const w = (W * room.agents.length) / total;
    spans.push({ name: room.name, x0: x, x1: x + w });
    x += w;
  }
  return spans;
}

function clock() {
  return new Date().toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** The highlighted "→ Name" in a feed line. */
function FeedLine({ line }: { line: string }) {
  const m = line.match(HANDOFF);
  if (!m || m.index === undefined) return <span>{line}</span>;
  const i = m.index;
  return (
    <span>
      {line.slice(0, i)}→ <em>{m[1]}</em>
      {line.slice(i + m[0].length)}
    </span>
  );
}

export function ControlRoom() {
  const viewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const motionOff = useMotionOff();

  const [working, setWorking] = useState(0);
  const [runs, setRuns] = useState(0);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [tip, setTip] = useState<Tip | null>(null);
  const [explored, setExplored] = useState(false);
  const seeded = useRef(false);
  const serial = useRef(0);

  useEffect(() => {
    const view = viewRef.current;
    const canvas = canvasRef.current;
    if (!view || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = motionOff;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const sans = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim() || "Archivo, sans-serif";
    const mono = '"JetBrains Mono", ui-monospace, monospace';

    const agents = buildAgents();
    const byName = (n: string) => agents.find((a) => a.name === n) as Agent;
    const byFloor = (f: number) => agents.filter((a) => a.floor === f);

    /* ---------- state ---------- */
    let particles: Particle[] = [];
    let ripples: Ripple[] = [];
    let runCount = seeded.current ? 0 : SEED_FEED.length;
    let hover: Agent | null = null;
    let tipKey = "";
    let cw = 1;
    let ch = 1;
    let dpr = 1;
    let S = 1;
    let ox = 0;
    let oy = 0;
    let showTags = true;
    const statics: HTMLCanvasElement[] = [];
    let tEnter = 0;
    let mx = 0;
    let my = 0;
    let mxT = 0;
    let myT = 0;
    let raf = 0;
    let visible = true;
    let alive = true;
    let nextSpawn = 0;

    const P = (x: number, y: number, z: number): [number, number] => [ox + (x - y) * COS * S, oy + ((x + y) * SIN - z) * S];
    const par = (i: number): [number, number] => [mx * (3 + i * 3), my * (2 + i * 2)];
    const parZ = (z: number): [number, number] => {
      const f = z / ((FLOOR_COUNT - 1) * FH);
      return [mx * (3 + 9 * f), my * (2 + 6 * f)];
    };

    /* ---------- feed + stats ---------- */
    const pushFeed = (who: string, line: string, animate: boolean) => {
      const item: FeedItem = { id: serial.current++, time: clock(), who, line, animate: animate && !still };
      setFeed((f) => [item, ...f].slice(0, 14));
    };
    const bump = () => {
      setWorking(agents.filter((a) => a.state === "work").length);
      setRuns(runCount);
    };

    /* ---------- simulation ---------- */
    const startJob = (a: Agent, now: number) => {
      a.job = JOBS[a.name]();
      a.state = "work";
      a.t0 = now;
      a.dur = 2600 + Math.random() * 3600;
      a.pending = false;
      bump();
    };
    const deliver = (b: Agent, now: number) => {
      ripples.push({ a: b, t: 0 });
      if (b.state === "idle") startJob(b, now);
      else b.pending = true;
    };
    const makeParticle = (a: Agent, b: Agent): Particle => {
      const dz = Math.abs(a.z - b.z);
      return { a, b, t: 0, dur: 0.95 + (dz / FH) * 0.22, lift: 44 + dz * 0.22, done: false };
    };
    const finishJob = (a: Agent, now: number) => {
      const j = a.job as Job;
      a.state = "idle";
      a.last = j.line;
      a.job = null;
      runCount++;
      pushFeed(a.name, j.line, true);
      if (j.to) {
        if (still) deliver(byName(j.to), now);
        else particles.push(makeParticle(a, byName(j.to)));
      }
      bump();
    };
    const ppos = (p: Particle, s: number): [number, number, number] => {
      const A = [p.a.cx, p.a.cy, p.a.z + DH];
      const B = [p.b.cx, p.b.cy, p.b.z + DH];
      const top = Math.max(A[2], B[2]) + p.lift;
      const u = 1 - s;
      const w0 = u * u * u;
      const w1 = 3 * u * u * s;
      const w2 = 3 * u * s * s;
      const w3 = s * s * s;
      return [A[0] * w0 + A[0] * w1 + B[0] * w2 + B[0] * w3, A[1] * w0 + A[1] * w1 + B[1] * w2 + B[1] * w3, A[2] * w0 + top * w1 + top * w2 + B[2] * w3];
    };
    const update = (now: number, dt: number) => {
      for (const a of agents) {
        if (a.state === "work" && now >= a.t0 + a.dur) {
          finishJob(a, now);
          if (a.pending) startJob(a, now);
        }
      }
      const target = 2 + Math.round(Math.sin(now / 11000) + 1);
      if (now > nextSpawn) {
        nextSpawn = now + 700 + Math.random() * 1000;
        const w = agents.filter((a) => a.state === "work").length;
        if (w < target) {
          const idle = agents.filter((a) => a.state === "idle");
          const lead = byName("Ops lead");
          startJob(lead.state === "idle" && Math.random() < 0.34 ? lead : pick(idle), now);
        }
      }
      const k = Math.min(1, dt * 5);
      for (const a of agents) a.glow += ((a.state === "work" ? 1 : 0) - a.glow) * k;
      for (const p of particles) {
        p.t += dt / p.dur;
        if (p.t >= 1 && !p.done) {
          p.done = true;
          deliver(p.b, now);
        }
      }
      particles = particles.filter((p) => !p.done);
      for (const r of ripples) r.t += dt / 0.9;
      ripples = ripples.filter((r) => r.t < 1);
      mx += (mxT - mx) * Math.min(1, dt * 3.5);
      my += (myT - my) * Math.min(1, dt * 3.5);
    };

    /* ---------- static floors, drawn once per resize ---------- */
    const drawFloorStatic = (g: CanvasRenderingContext2D, i: number) => {
      const z = i * FH;
      const f = FLOORS[i];
      const line = (a: [number, number, number], b: [number, number, number]) => {
        const p = P(...a);
        const q = P(...b);
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      };
      const poly = (pts: [number, number, number][], fill: string | CanvasGradient | null, stroke: string | null) => {
        g.beginPath();
        pts.forEach((pt, j) => {
          const q = P(...pt);
          if (j) g.lineTo(q[0], q[1]);
          else g.moveTo(q[0], q[1]);
        });
        g.closePath();
        if (fill) {
          g.fillStyle = fill;
          g.fill();
        }
        if (stroke) {
          g.strokeStyle = stroke;
          g.stroke();
        }
      };
      g.lineWidth = 1;
      g.lineJoin = "round";
      if (i > 0) {
        g.strokeStyle = "rgba(255,255,255,.07)";
        for (const [cx, cy] of [
          [0, 0],
          [W, 0],
          [0, D],
          [W, D],
        ] as [number, number][]) {
          line([cx, cy, z - FH], [cx, cy, z - T]);
        }
      }
      if (i === 0) {
        const [sx, sy] = P(W / 2, D / 2, -T - 6);
        g.save();
        g.translate(sx, sy + 6);
        g.scale(1, 0.5);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 240 * S);
        gr.addColorStop(0, "rgba(0,0,0,.55)");
        gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 240 * S, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      poly([[W, 0, z], [W, D, z], [W, D, z - T], [W, 0, z - T]], "rgba(6,18,30,.9)", "rgba(255,255,255,.10)");
      poly([[0, D, z], [W, D, z], [W, D, z - T], [0, D, z - T]], "rgba(12,30,46,.9)", "rgba(255,255,255,.10)");
      const a0 = P(0, 0, z);
      const b0 = P(W, D, z);
      const grd = g.createLinearGradient(a0[0], a0[1], b0[0], b0[1]);
      grd.addColorStop(0, "rgba(150,205,222,.16)");
      grd.addColorStop(1, "rgba(150,205,222,.05)");
      poly([[0, 0, z], [W, 0, z], [W, D, z], [0, D, z]], grd, "rgba(255,255,255,.18)");
      g.strokeStyle = "rgba(255,255,255,.045)";
      for (let x = 30; x < W; x += 30) line([x, 0, z], [x, D, z]);
      for (let y = 24; y < D; y += 24) line([0, y, z], [W, y, z]);
      g.strokeStyle = "rgba(255,255,255,.26)";
      line([0, 0, z], [W, 0, z]);
      line([0, 0, z], [0, D, z]);

      // Low glass walls between rooms that share a floor.
      for (const bx of partitions(f)) {
        const h = z + DH * 1.9;
        poly([[bx, 0, z], [bx, D, z], [bx, D, h], [bx, 0, h]], "rgba(150,205,222,.07)", "rgba(255,255,255,.16)");
      }

      for (const a of byFloor(i)) {
        const x0 = a.x0;
        const y0 = a.y0;
        const x1 = x0 + DW;
        const y1 = y0 + DD;
        const zt = z + DH;
        poly([[x1, y0, zt], [x1, y1, zt], [x1, y1, z], [x1, y0, z]], "rgba(255,255,255,.035)", "rgba(255,255,255,.10)");
        poly([[x0, y1, zt], [x1, y1, zt], [x1, y1, z], [x0, y1, z]], "rgba(255,255,255,.06)", "rgba(255,255,255,.10)");
        poly([[x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt]], "rgba(255,255,255,.09)", "rgba(255,255,255,.24)");
        poly([[x0 + 7, y0 + 7, zt], [x1 - 7, y0 + 7, zt], [x1 - 7, y1 - 7, zt], [x0 + 7, y1 - 7, zt]], "rgba(3,10,20,.4)", null);
        if (showTags) {
          const [tx, ty] = P(a.cx, a.cy, zt);
          g.font = `500 10px ${mono}`;
          g.textAlign = "center";
          g.textBaseline = "alphabetic";
          g.fillStyle = "rgba(255,255,255,.55)";
          g.fillText(a.name, tx, ty - 13);
        }
      }

      // Room names, along the back wall of floors with more than one room.
      if (showTags && f.rooms.length > 1) {
        g.font = `500 8.5px ${mono}`;
        g.textAlign = "left";
        g.textBaseline = "bottom";
        g.fillStyle = "rgba(255,255,255,.34)";
        if ("letterSpacing" in g) g.letterSpacing = "0.08em";
        for (const span of roomSpans(f)) {
          const [rx, ry] = P(span.x0 + 6, 0, z);
          g.fillText(span.name.toUpperCase(), rx, ry - 3);
        }
        if ("letterSpacing" in g) g.letterSpacing = "0px";
      }

      // Floor label, off the left corner.
      const [lx, ly] = P(0, D, z);
      const count = byFloor(i).length;
      g.textAlign = "right";
      g.textBaseline = "middle";
      const gapL = showTags ? 22 : 14;
      if ("letterSpacing" in g) g.letterSpacing = showTags ? "0.14em" : "0.08em";
      g.font = `600 ${showTags ? 11 : 9.5}px ${sans}`;
      g.fillStyle = "rgba(255,255,255,.82)";
      g.fillText(f.name.toUpperCase(), lx - gapL, ly - 7);
      if ("letterSpacing" in g) g.letterSpacing = "0px";
      g.font = `500 ${showTags ? 10 : 9}px ${mono}`;
      g.fillStyle = "rgba(255,255,255,.4)";
      g.fillText(`${f.tag} · ${count} agent${count === 1 ? "" : "s"}`, lx - gapL, ly + 8);
      g.strokeStyle = "rgba(255,255,255,.2)";
      g.beginPath();
      g.moveTo(lx - gapL + 6, ly);
      g.lineTo(lx - 4, ly);
      g.stroke();
    };
    const prerender = () => {
      for (let i = 0; i < FLOOR_COUNT; i++) {
        const c = statics[i] || (statics[i] = document.createElement("canvas"));
        c.width = Math.round(cw * dpr);
        c.height = Math.round(ch * dpr);
        const g = c.getContext("2d");
        if (!g) continue;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, cw, ch);
        drawFloorStatic(g, i);
      }
    };

    /* ---------- dynamic layer ---------- */
    const deskTop = (a: Agent): [number, number, number][] => {
      const z = a.z + DH;
      return [[a.x0, a.y0, z], [a.x0 + DW, a.y0, z], [a.x0 + DW, a.y0 + DD, z], [a.x0, a.y0 + DD, z]];
    };
    const polyC = (pts: [number, number, number][]) => {
      ctx.beginPath();
      pts.forEach((pt, j) => {
        const q = P(...pt);
        if (j) ctx.lineTo(q[0], q[1]);
        else ctx.moveTo(q[0], q[1]);
      });
      ctx.closePath();
    };
    const drawAgent = (a: Agent, now: number) => {
      const [x, y] = P(a.cx, a.cy, a.z + DH);
      const g = a.glow;
      if (g > 0.01) {
        const [fx, fy] = P(a.cx, a.cy, a.z);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(fx, fy);
        ctx.scale(1, 0.58);
        const r = 60 * S;
        const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        gr.addColorStop(0, `rgba(${ACC},${0.3 * g})`);
        gr.addColorStop(1, `rgba(${ACC},0)`);
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = `rgba(${ACC},${0.34 * g})`;
        polyC(deskTop(a));
        ctx.fill();
        ctx.strokeStyle = `rgba(${ACC_HI},${0.55 * g})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        if (!still) {
          const ph = (now / 1500 + a.seed) % 1;
          const rr = 4 + ph * 18;
          ctx.strokeStyle = `rgba(${ACC_HI},${(1 - ph) * 0.7 * g})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(x, y, rr, rr * 0.58, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        const gl = ctx.createRadialGradient(x, y, 0, x, y, 15);
        gl.addColorStop(0, `rgba(255,150,70,${0.95 * g})`);
        gl.addColorStop(1, `rgba(${ACC},0)`);
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.arc(x, y, 15, 0, Math.PI * 2);
        ctx.fill();
      }
      const breathe = still ? 0 : Math.sin(now / 1700 + a.seed) * 0.12;
      const gg = Math.round(255 - (255 - 140) * g);
      const b = Math.round(255 - (255 - 60) * g);
      ctx.fillStyle = `rgba(255,${gg},${b},${0.5 + breathe + 0.5 * g})`;
      ctx.beginPath();
      ctx.arc(x, y, 2.4 + 1.6 * g, 0, Math.PI * 2);
      ctx.fill();
    };
    const drawRipple = (r: Ripple) => {
      const [x, y] = P(r.a.cx, r.a.cy, r.a.z + DH);
      const rr = 4 + r.t * 36;
      ctx.strokeStyle = `rgba(${ACC_HI},${(1 - r.t) * 0.8})`;
      ctx.lineWidth = 1.6 - r.t;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    };
    const proj3 = (v: [number, number, number]): [number, number] => {
      const [dx, dy] = parZ(v[2]);
      const q = P(v[0], v[1], v[2]);
      return [q[0] + dx, q[1] + dy];
    };
    const drawParticle = (p: Particle) => {
      const s = ease(clamp01(p.t));
      ctx.lineCap = "round";
      for (let k = 12; k >= 1; k--) {
        const s0 = clamp01(s - k * 0.028);
        const s1 = clamp01(s - (k - 1) * 0.028);
        if (s1 <= s0) continue;
        const q0 = proj3(ppos(p, s0));
        const q1 = proj3(ppos(p, s1));
        const a = 1 - k / 13;
        ctx.strokeStyle = `rgba(255,140,60,${a * 0.85})`;
        ctx.lineWidth = 0.5 + 2.2 * a;
        ctx.beginPath();
        ctx.moveTo(q0[0], q0[1]);
        ctx.lineTo(q1[0], q1[1]);
        ctx.stroke();
      }
      const h = proj3(ppos(p, s));
      const gl = ctx.createRadialGradient(h[0], h[1], 0, h[0], h[1], 12);
      gl.addColorStop(0, "rgba(255,160,90,.9)");
      gl.addColorStop(1, `rgba(${ACC},0)`);
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(h[0], h[1], 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe8d6";
      ctx.beginPath();
      ctx.arc(h[0], h[1], 2.4, 0, Math.PI * 2);
      ctx.fill();
    };
    const drawBusy = (a: Agent) => {
      if (!a.job) return;
      const [px, py] = par(a.floor);
      const q = P(a.cx, a.cy, a.z + DH);
      const x = q[0] + px;
      const y = q[1] + py + 30;
      const al = (a.glow - 0.6) / 0.4;
      ctx.font = `500 10px ${mono}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const w = ctx.measureText(a.job.busy).width + 14;
      const h = 17;
      ctx.fillStyle = `rgba(4,16,28,${0.84 * al})`;
      ctx.strokeStyle = `rgba(${ACC_HI},${0.45 * al})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = `rgba(255,196,160,${al})`;
      ctx.fillText(a.job.busy, x, y + 0.5);
    };
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      for (let i = 0; i < FLOOR_COUNT; i++) {
        const e = still ? 1 : ease(clamp01((now - tEnter - i * 130) / 850));
        const [px, py] = par(i);
        const ey = (1 - e) * 34;
        ctx.globalAlpha = e;
        ctx.drawImage(statics[i], 0, 0, statics[i].width, statics[i].height, px, py + ey, cw, ch);
        ctx.save();
        ctx.translate(px, py + ey);
        for (const a of byFloor(i)) drawAgent(a, now);
        for (const r of ripples) if (r.a.floor === i) drawRipple(r);
        if (hover && hover.floor === i) {
          ctx.strokeStyle = "rgba(255,255,255,.9)";
          ctx.lineWidth = 1.2;
          polyC(deskTop(hover));
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      for (const p of particles) drawParticle(p);
      if (showTags) for (const a of agents) if (a.glow > 0.6 && a.job) drawBusy(a);
    };

    /* ---------- layout ---------- */
    const resize = () => {
      const r = view.getBoundingClientRect();
      cw = Math.max(1, Math.round(r.width));
      ch = Math.max(1, Math.round(r.height));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      // Phones lose the desk names and busy pills; anything wider keeps them.
      const small = cw < 460;
      showTags = !small;
      const labelW = small ? 104 : 124;
      const padR = small ? 6 : 20;
      // The stats panel sits top-left; on anything wider than a phone the
      // building is centred well clear of it, so it needs little headroom.
      const padT = cw < 640 ? 84 : 40;
      const padB = small ? 14 : 36;
      const minX = -D * COS;
      const maxX = W * COS;
      const minY = -((FLOOR_COUNT - 1) * FH + DH + 24);
      const maxY = (W + D) * SIN + T + 8;
      const availW = cw - labelW - padR;
      const availH = ch - padT - padB;
      S = Math.max(0.2, Math.min(availW / (maxX - minX), availH / (maxY - minY)));
      ox = labelW + (availW - (maxX - minX) * S) / 2 - minX * S;
      oy = padT + (availH - (maxY - minY) * S) / 2 - minY * S;
      prerender();
      if (still) draw(0);
    };

    /* ---------- hover ---------- */
    const refreshTip = () => {
      if (!hover) {
        if (tipKey) {
          tipKey = "";
          setTip(null);
        }
        return;
      }
      const a = hover;
      const [px, py] = par(a.floor);
      const q = P(a.cx, a.cy, a.z + DH);
      const f = FLOORS[a.floor];
      const status = a.state === "work" && a.job ? a.job.busy : a.last ? `idle · last: ${a.last}` : "idle";
      const key = `${a.name}|${status}|${Math.round(q[0] + px)}|${Math.round(q[1] + py)}`;
      if (key === tipKey) return;
      tipKey = key;
      setExplored(true);
      setTip({ name: a.name, where: `${f.name} · ${f.tag}`, status, idle: a.state !== "work", x: q[0] + px, y: q[1] + py });
    };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      let best: Agent | null = null;
      let bd = 22 * 22;
      for (const a of agents) {
        const [px, py] = par(a.floor);
        const q = P(a.cx, a.cy, a.z + DH);
        const dx = q[0] + px - x;
        const dy = q[1] + py - y;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      hover = best;
      canvas.style.cursor = best ? "pointer" : "";
      refreshTip();
      if (still) draw(0);
    };
    const onLeave = () => {
      hover = null;
      canvas.style.cursor = "";
      refreshTip();
      if (still) draw(0);
    };
    const onParallax = (e: PointerEvent) => {
      mxT = (e.clientX / window.innerWidth - 0.5) * 2;
      myT = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    if (!still && !coarse) window.addEventListener("pointermove", onParallax, { passive: true });

    /* ---------- boot ---------- */
    const ro = new ResizeObserver(() => resize());
    let io: IntersectionObserver | null = null;
    let last = 0;

    const frame = (t: number) => {
      if (!alive) return;
      if (!visible) {
        raf = 0;
        return;
      }
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      update(t, dt);
      draw(t);
      refreshTip();
      raf = requestAnimationFrame(frame);
    };
    const startLoop = () => {
      if (raf || !alive) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    let booted = false;
    const boot = () => {
      if (booted || !alive) return;
      booted = true;
      resize();
      ro.observe(view);
      if (!seeded.current) {
        seeded.current = true;
        SEED_FEED.forEach(([n, l]) => pushFeed(n, l, false));
      }
      const now = performance.now();
      tEnter = now;
      if (still) {
        ["Fixer", "Analyst", "Writer"].forEach((n) => startJob(byName(n), 0));
        agents.forEach((a) => (a.glow = a.state === "work" ? 1 : 0));
        draw(0);
        return;
      }
      (
        [
          ["Ops lead", 0.15],
          ["Analyst", 0.55],
          ["QA", 0.8],
        ] as [string, number][]
      ).forEach(([n, f], i) => {
        const a = byName(n);
        startJob(a, now + 600 + i * 350);
        a.t0 -= a.dur * f;
      });
      io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) startLoop();
      });
      io.observe(view);
      startLoop();
    };

    // Draw with the site's own faces: wait for them, but never for long.
    const fontsReady = document.fonts
      ? Promise.all([document.fonts.load(`600 11px ${sans}`), document.fonts.load(`500 10px ${mono}`), document.fonts.ready]).catch(() => undefined)
      : Promise.resolve();
    const fallback = window.setTimeout(boot, 1800);
    fontsReady.then(() => {
      window.clearTimeout(fallback);
      boot();
    });

    return () => {
      alive = false;
      window.clearTimeout(fallback);
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io?.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointermove", onParallax);
      canvas.style.cursor = "";
    };
  }, [motionOff]);

  return (
    <figure
      className="control-room wrap"
      data-still={motionOff ? "" : undefined}
      aria-label="A model of the Pen Factory: an isometric glass building where nine agents sit at desks on four floors, light up as they take sample jobs, and hand work to each other."
    >
      <div className="cr-stage">
        <div className="cr-view" ref={viewRef}>
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Four floors of agent desks. Ops room on the first, Data lab and Intel library on the second, Writers room and QA range on the third, Comms and Exec office on top. Desks glow orange while their agent works and arcs carry work between them."
          />
          <div className="cr-stats cr-panel" aria-live="off">
            <div>
              <span key={working} className="cr-num cr-pop">
                {working}
              </span>
              <span className="cr-lbl">
                <i aria-hidden="true" />
                agents working
                <br />
                right now
              </span>
            </div>
            <div className="cr-sep" aria-hidden="true" />
            <div>
              <span className="cr-num cr-num-sm">{runs.toLocaleString("en-US")}</span>
              <span className="cr-lbl">
                jobs finished
                <br />
                since you arrived
              </span>
            </div>
          </div>
          <div className={`cr-hint${explored ? " is-gone" : ""}`} aria-hidden="true">
            <i />
            Hover or tap a desk
          </div>
          {tip && (
            <div className="cr-tip cr-panel" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
              <b>{tip.name}</b>
              <span className="cr-tip-fl">{tip.where}</span>
              <div className={`cr-tip-st${tip.idle ? " is-idle" : ""}`}>
                {tip.idle ? "" : "● "}
                {tip.status}
              </div>
            </div>
          )}
        </div>
        <div className="cr-feed cr-panel">
          <div className="cr-feed-h">
            <span className="cr-live">
              <i aria-hidden="true" />
              Agent feed
            </span>
            <span className="cr-sample">sample data · simulated</span>
          </div>
          <ol role="log" aria-live="off">
            {feed.map((item) => (
              <li key={item.id} className={item.animate ? "is-in" : undefined}>
                <time>{item.time}</time>
                <b>{item.who}</b>
                <FeedLine line={item.line} />
              </li>
            ))}
          </ol>
        </div>
      </div>
      <figcaption className="cr-caption on-map">
        A live model of the Pen Factory, with sample work. The real jobs stay private.
      </figcaption>
    </figure>
  );
}
