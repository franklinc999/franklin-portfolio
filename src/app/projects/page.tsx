import type { Metadata } from "next";
import Link from "next/link";
import { GameCards } from "@/components/GameCards";
import { Glass, GlassLink } from "@/components/Glass";
import { PageWrapper } from "@/components/Shared";
import { KineticHero } from "@/components/KineticHero";
import type { KineticAction } from "@/components/KineticHero";
import { Zone } from "@/components/Zone";
import { TOOLS } from "@/lib/tools";
import { AgentLine } from "@/components/lab/AgentLine";
import { PenFactory } from "@/components/lab/PenFactory";
import { GlassPlayground } from "@/components/lab/GlassPlayground";
import { SlabAnatomy } from "@/components/lab/SlabAnatomy";

export const metadata: Metadata = {
  title: "Projects",
  description: "Things Franklin Cheng has built: four browser games, an always-on team of agents, and a few small tools you can use.",
};

const PROOF = [
  { value: "9", label: "agents in production" },
  { value: "~15 h", label: "a week back" },
  { value: "4", label: "games shipped" },
];

const ACTIONS: KineticAction[] = [
  { label: "See the agents", href: "/work/pen-factory", primary: true },
  { label: "Play a game", href: "/play" },
];

const HERE = [
  { name: "The Pen Factory", where: "/work/pen-factory", description: "The always-on agent team I run at work: nine operators, a self-check, a fixer, and one switch that stands it all down.", meta: "Case study" },
  { name: "Sensitivity converter", where: "/play#sens", description: "Carries your mouse sensitivity from one shooter to another by matching the distance of a full turn.", meta: "On the Play page" },
];

export default function ProjectsPage() {
  return (
    <PageWrapper ground="blueprint">
      <Zone theme="blueprint" className="zone-last">
        <KineticHero
          lines={["Things", "I built"]}
          tagline={
            <>
              Side projects and work tools: <strong>AI agents</strong> that run every day, four browser games, and
              small tools you can use.
            </>
          }
          proof={PROOF}
          actions={ACTIONS}
          next="Next: the games"
        />

        <div className="wrap stack">
          <section aria-label="Games">
            <GameCards as="h2" />
          </section>

          <section id="pen-factory" aria-labelledby="pen-title">
            <Glass kind="sheet" className="demo">
              <div className="demo-head">
                <p className="annot">fig. 1: a model of a real system I run at work</p>
                <h2 id="pen-title" className="h3">
                  The Pen Factory
                </h2>
                <p>
                  The always-on team of AI agents I built for my product job: one process, nine operators, 26
                  scheduled jobs. Always on, draft first, self-healing. The real work stays private, so this is a
                  working model.{" "}
                  <Link className="text-link" href="/work/pen-factory">
                    Read the case study
                  </Link>
                </p>
              </div>
              <PenFactory />
            </Glass>
          </section>

          <section id="pipeline" aria-labelledby="line-title">
            <Glass kind="sheet" className="demo">
              <div className="demo-head">
                <p className="annot">fig. 2: a toy model, not a real system</p>
                <h2 id="line-title" className="h3">
                  Try to break this pipeline
                </h2>
                <p>
                  The way I think about agents, as something you can poke. Send a bad task, switch the checker off, or
                  stall the writer, and watch what the line does about it.
                </p>
              </div>
              <AgentLine />
            </Glass>
          </section>

          <section id="glass" aria-labelledby="glass-title">
            <Glass kind="sheet" className="demo">
              <div className="demo-head">
                <p className="annot">fig. 3: the glass on this site</p>
                <h2 id="glass-title" className="h3">
                  How the glass works
                </h2>
                <p>
                  None of the glass here is a blur filter. One shader draws the ground and every slab on it, and bends
                  the ground under each slab&rsquo;s rim the way a thick lens would. The numbers below are read from
                  the running code.
                </p>
              </div>
              <SlabAnatomy />
            </Glass>
            <GlassPlayground />
          </section>

          <section aria-labelledby="more-title">
            <div className="section-head">
              <h2 id="more-title" className="h2 on-map">
                Tools you can use
              </h2>
            </div>
            <div className="card-grid">
              {TOOLS.map((tool) => (
                <GlassLink key={tool.slug} href={`/tools/${tool.slug}`} className="tile">
                  <h3 className="h3">{tool.name}</h3>
                  <p>{tool.blurb}</p>
                  <p className="meta">{tool.note}</p>
                </GlassLink>
              ))}
            </div>
          </section>

          <section aria-labelledby="here-title">
            <div className="section-head">
              <h2 id="here-title" className="h2 on-map">
                Built into this site
              </h2>
            </div>
            <div className="card-grid">
              {HERE.map((item) => (
                <GlassLink key={item.name} href={item.where} className="tile">
                  <h3 className="h3">{item.name}</h3>
                  <p>{item.description}</p>
                  <p className="meta">{item.meta}</p>
                </GlassLink>
              ))}
            </div>
          </section>
        </div>
      </Zone>
    </PageWrapper>
  );
}
