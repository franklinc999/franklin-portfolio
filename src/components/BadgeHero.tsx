"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EMAIL, LINKEDIN } from "@/components/Shared";
import { useMotionOff } from "@/lib/useReducedMotion";
import type { BadgeScene } from "@/components/hero/badgeScene";

const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const SANS_FALLBACK = 'Archivo, "Helvetica Neue", Arial, sans-serif';

const PROOF = ["9 agents in production", "~15 h a week back", "4 games shipped"];

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** The site's self-hosted Archivo, under whatever family name next/font gave it. */
function siteSans() {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").trim();
  return v ? `${v}, "Helvetica Neue", Arial, sans-serif` : SANS_FALLBACK;
}

async function waitFonts(sans: string) {
  if (!document.fonts) return;
  const loads = [document.fonts.load(`800 100px ${sans}`), document.fonts.load(`500 30px ${MONO}`), document.fonts.load(`400 30px ${MONO}`)];
  await Promise.race([Promise.all(loads).catch(() => undefined), new Promise((r) => setTimeout(r, 2500))]);
}

/**
 * The home hero. An orange lanyard badge hangs on two straps in a WebGL scene
 * behind the headline: grab it, fling it, flip it over. Behind that, the
 * agent loop the site keeps coming back to. Without WebGL (or if three fails
 * to load) a CSS badge stands in. With motion off, by system setting or the
 * site's pause button, the badge hangs still and nothing moves on its own,
 * but it can still be dragged.
 */
export function BadgeHero() {
  const hostRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BadgeScene | null>(null);
  const [fallback, setFallback] = useState(false);
  const still = useMotionOff();
  const stillRef = useRef(still);

  useEffect(() => {
    stillRef.current = still;
    sceneRef.current?.setStill(still);
  }, [still]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    let gone = false;
    let scene: BadgeScene | null = null;
    let io: IntersectionObserver | null = null;
    let onFonts: (() => void) | null = null;

    if (!hasWebGL() || /[?&]nogl\b/.test(window.location.search)) {
      setFallback(true);
      return;
    }

    const timer = window.setTimeout(() => {
      if (!scene && !gone) setFallback(true);
    }, 10000);

    (async () => {
      try {
        // three.js is only fetched here, once the hero is on the page.
        const [{ BadgeScene }] = await Promise.all([import("@/components/hero/badgeScene"), waitFonts(siteSans())]);
        if (gone) return;
        scene = new BadgeScene({ host, canvas, hint: hintRef.current, still: stillRef.current, fonts: { sans: siteSans(), mono: MONO } });
        sceneRef.current = scene;
        io = new IntersectionObserver(([entry]) => scene?.setVisible(entry.isIntersecting), { rootMargin: "80px" });
        io.observe(host);
        // If a font arrives after the first draw, redraw the badge with it.
        onFonts = () => scene?.refreshTextures();
        document.fonts?.addEventListener("loadingdone", onFonts);
        document.fonts?.ready.then(() => scene?.refreshTextures()).catch(() => undefined);
        host.dataset.ready = "";
        if (new URLSearchParams(window.location.search).has("debug")) {
          (window as unknown as { __bhero?: unknown }).__bhero = scene;
        }
      } catch (err) {
        console.warn("[hero] falling back to the flat badge:", err);
        if (!gone) setFallback(true);
      } finally {
        clearTimeout(timer);
      }
    })();

    return () => {
      gone = true;
      clearTimeout(timer);
      io?.disconnect();
      if (onFonts) document.fonts?.removeEventListener("loadingdone", onFonts);
      scene?.dispose();
      scene = null;
      sceneRef.current = null;
      delete host.dataset.ready;
    };
  }, []);

  return (
    <section ref={hostRef} className={`bhero${fallback ? " bhero-flat" : ""}`} aria-labelledby="hero-title">
      <canvas ref={canvasRef} className="bhero-gl" aria-hidden="true" />
      <div className="bhero-scrim" aria-hidden="true" />

      {fallback && (
        <div className="bhero-fallback" aria-hidden="true">
          <svg className="bhero-fb-pipe" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid meet">
            <g fill="none" stroke="#263352" strokeWidth="2">
              <path d="M180 480 H300 V400 H420 H540 V320 H660 H780 V240 H900" />
              <path d="M660 320 V560 H420 V400" />
            </g>
            <g fontSize="13" letterSpacing="2" fill="#8a97b5" textAnchor="middle">
              <circle cx="180" cy="480" r="6" fill="none" stroke="#8a97b5" strokeWidth="2" />
              <text x="180" y="516">PLAN</text>
              <circle cx="420" cy="400" r="6" fill="none" stroke="#8a97b5" strokeWidth="2" />
              <text x="420" y="436">BUILD</text>
              <circle cx="660" cy="320" r="6" fill="none" stroke="#8a97b5" strokeWidth="2" />
              <text x="660" y="356">CHECK</text>
              <circle cx="540" cy="560" r="6" fill="none" stroke="#8a97b5" strokeWidth="2" />
              <text x="540" y="596">RETRY</text>
              <circle cx="900" cy="240" r="6" fill="none" stroke="#ff6a1a" strokeWidth="2" />
              <text x="900" y="276" fill="#ff6a1a">SHIP</text>
              <circle cx="300" cy="450" r="4" fill="#ff6a1a" />
              <circle cx="600" cy="320" r="4" fill="#ff6a1a" />
              <circle cx="820" cy="240" r="4" fill="#ff6a1a" />
            </g>
          </svg>
          <div className="bhero-fb-straps">
            <i />
            <i />
          </div>
          <div className="bhero-fb-badge">
            <div className="bhero-fb-band">
              <span className="bhero-fb-slot" />
              <b>FC</b>
              <span>
                ACTIVISION
                <br />
                CALL OF DUTY
              </span>
            </div>
            <div className="bhero-fb-term">
              <em>$ agent run &quot;patch-notes tool&quot;</em>
              {"\nplan    ✓  4 steps\nbuild   ✓  7 files · 212 loc\ncheck   "}
              <i>✗</i>
              {"  1 test failing\nretry   ↻  fix applied, re-running\ncheck   ✓  all green\n"}
              <i>ship    ✓  live → franklin.rocks</i>
            </div>
            <div className="bhero-fb-name">
              Franklin
              <br />
              Cheng
            </div>
            <div className="bhero-fb-role">
              PRODUCT MANAGER · CALL OF DUTY
              <br />
              <em>AI AGENTS · GAMES · TOOLS</em>
            </div>
            <div className="bhero-fb-bar" />
            <div className="bhero-fb-id">
              NO. FC-0001
              <br />
              FRANKLIN.ROCKS
            </div>
          </div>
        </div>
      )}

      <div className="bhero-copy">
        <p className="bhero-kicker">Product manager · Activision (Microsoft Gaming)</p>
        <h1 id="hero-title" className="bhero-title">
          Franklin Cheng
        </h1>
        <p className="bhero-lede">
          PM on Call of Duty. <strong>I build AI agents that do real work.</strong>
        </p>
        <ul className="bhero-proof" aria-label="In numbers">
          {PROOF.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <nav className="bhero-cta" aria-label="Primary">
          <Link className="btn btn-solid bhero-btn-primary" href="/work/pen-factory">
            See the agents
          </Link>
          <a className="btn btn-glass" href={LINKEDIN} target="_blank" rel="noopener noreferrer">
            LinkedIn
          </a>
          <a className="btn btn-glass" href={`mailto:${EMAIL}`}>
            Email
          </a>
        </nav>
      </div>

      <div ref={hintRef} className="bhero-hint" aria-hidden="true">
        <span className="bhero-arrow" />
        drag the badge
      </div>

      <div className="bhero-foot" aria-hidden="true">
        <span className="bhero-flow">
          plan <i>→</i> build <i>→</i> check <i>→</i> retry <i>→</i> ship
        </span>
      </div>
    </section>
  );
}
