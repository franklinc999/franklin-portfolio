import Link from "next/link";
import { Badge } from "@/components/Badge";
import { FieldHeading } from "@/components/FieldHeading";
import { Glass, GlassLink } from "@/components/Glass";
import { HeroName } from "@/components/HeroName";
import { Rotator } from "@/components/Rotator";
import { GameCards } from "@/components/GameCards";
import { TOOLS } from "@/lib/tools";
import { Contact, PageWrapper } from "@/components/Shared";
import { Stickers } from "@/components/Stickers";
import { Trail } from "@/components/Trail";
import { Zone } from "@/components/Zone";
import { PenFactory } from "@/components/lab/PenFactory";
import { PATH } from "@/lib/work";

const ROLES = ["a product manager", "a builder of agents", "a maker of small games", "a Valorant and League regular", "a tea person"];

const SELECTED = ["Activision (Microsoft Gaming)", "Sia (formerly Kaiser Associates)", "Meta News"];

const LOVES = ["Valorant", "League of Legends", "Call of Duty", "Cooking", "Tea", "Pickleball", "Credit card points"];

export default function Home() {
  return (
    <PageWrapper ground="sunset">
      <Trail />
      <Zone theme="abyss">
        <section className="hero">
          <Badge />
          <div className="hero-copy wrap">
            <HeroName lines={["Franklin", "Cheng"]} />
            <p className="lede on-map">
              <span className="rotator-line">
                I&rsquo;m <Rotator items={ROLES} />
              </span>
              By day I work on Call of Duty at Activision (Microsoft Gaming). The rest of the time I build AI agents, make small games,
              and brew a lot of tea.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-solid" href="/projects">
                See what I build
              </Link>
              <Link className="btn btn-glass" href="/play">
                Play a game I made
              </Link>
            </div>
          </div>
        </section>

        <Stickers />
      </Zone>

      <Zone theme="blueprint" id="workshop">
        <div className="wrap stack">
          <div className="zone-intro">
            <p className="annot on-map">fig. 1: a model of a real system I run at work</p>
            <FieldHeading className="h-zone">From the workshop</FieldHeading>
            <p className="lede on-map">
              I build agents for work that repeats. The agent is the easy part. What decides whether you can trust
              the output is everything around it: the check, the retry, the watchdog.
            </p>
          </div>

          <Glass kind="sheet" className="demo">
            <div className="demo-head">
              <h3 className="h3">The Pen Factory</h3>
              <p>
                The always-on team of AI agents I built for my product job on Call of Duty: one process, nine
                operators, 26 scheduled jobs, about 15 hours of my week back. The real work stays private,
                so this is a working model of it.{" "}
                <Link className="text-link" href="/work/pen-factory">
                  Read how it works
                </Link>
              </p>
            </div>
            <PenFactory />
            <ul className="pen-rules">
              <li>Every finished report lands in Deliverables, self-checked.</li>
              <li>Exit 0 is not success: the fixer watches outcomes.</li>
              <li>One click stands everything down. Nothing posts without my approval.</li>
            </ul>
          </Glass>

          <section aria-labelledby="selected-work">
            <div className="section-head">
              <h3 id="selected-work" className="h2 on-map">
                Selected work
              </h3>
              <Link className="text-link on-map" href="/work">
                How I work
              </Link>
            </div>
            <div className="card-grid">
              {PATH.filter((item) => SELECTED.includes(item.org)).map((item) => (
                <GlassLink key={item.org} href="/work" className="tile">
                  <p className="meta">{item.when}</p>
                  <h4 className="h3">{item.org}</h4>
                  <p>{item.role}</p>
                  {item.proof && <p className="proof-line">{item.proof[0]}</p>}
                </GlassLink>
              ))}
            </div>
          </section>

          <section aria-labelledby="other-builds">
            <div className="section-head">
              <h3 id="other-builds" className="h2 on-map">
                Other builds
              </h3>
              <Link className="text-link on-map" href="/projects">
                All projects
              </Link>
            </div>
            <div className="card-grid compact">
              <GlassLink href="/projects#pipeline" className="tile">
                <h4 className="h3">Try to break this pipeline</h4>
                <p>A toy agent line you can poke: send a bad task, switch the checker off, and watch what it does.</p>
                <p className="meta">Interactive</p>
              </GlassLink>
              {TOOLS.map((tool) => (
                <GlassLink key={tool.slug} href={`/tools/${tool.slug}`} className="tile">
                  <h4 className="h3">{tool.name}</h4>
                  <p>{tool.blurb}</p>
                  <p className="meta">{tool.note}</p>
                </GlassLink>
              ))}
            </div>
          </section>
        </div>
      </Zone>

      <Zone theme="arcade" id="arcade">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-pixel">Press start</FieldHeading>
            <p className="lede on-map">
              Games I made, playable right here. Building one is the fastest way to learn why a good one feels good.{" "}
              <Link className="text-link" href="/play">
                All games
              </Link>
            </p>
          </div>
          <GameCards compact lazy />
        </div>
      </Zone>

      <Zone theme="paper" id="off-the-clock">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-voice">Off the clock</FieldHeading>
          </div>

          <div className="about">
            <Glass kind="sheet" className="prose voice">
              <p className="voice">
                I grew up in the San Gabriel Valley and studied Philosophy, Politics and Economics at Penn, with minors
                in Consumer Psychology and East Asian Area Studies. That mix is why I look at a product from two sides:
                how people behave, and how the market around them is built.
              </p>
              <p className="voice">
                I started in strategy consulting, kept building tools on the side, and moved into games in 2026 to
                work on one I actually play. I speak English and Mandarin.
              </p>
              <div className="loves">
                {LOVES.map((item) => (
                  <span key={item} className="chip">
                    {item}
                  </span>
                ))}
                <span className="note">ask me about any of these</span>
              </div>
            </Glass>
            <Glass kind="card" className="portrait">
              <span className="portrait-frame">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/assets/portrait.jpg" alt="Franklin in sunglasses and a leather jacket on a path above the sea" width={880} height={1100} loading="lazy" />
              </span>
              <p className="note">that&rsquo;s me, by the sea</p>
            </Glass>
          </div>
        </div>
      </Zone>

      <Zone theme="sunset" className="zone-last">
        <div className="wrap">
          <Contact />
        </div>
      </Zone>
    </PageWrapper>
  );
}
