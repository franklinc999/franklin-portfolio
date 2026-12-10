import type { Metadata } from "next";
import Link from "next/link";
import { ControlRoom } from "@/components/ControlRoom";
import { FieldHeading } from "@/components/FieldHeading";
import { Glass } from "@/components/Glass";
import { PageIntro, PageWrapper } from "@/components/Shared";
import { Zone } from "@/components/Zone";

export const metadata: Metadata = {
  title: "The Pen Factory",
  description:
    "Case study: the always-on team of AI agents Franklin Cheng built and runs for his product job on Call of Duty, and what it takes to trust one.",
};

const STATS = [
  { value: "15 h", label: "a week back, after reviewing their work" },
  { value: "9", label: "agents, each with one job" },
  { value: "26", label: "scheduled jobs" },
  { value: "12+", label: "pipelines with an outcome contract" },
];

const OPERATORS = [
  { who: "Ops lead", does: "Routes work between the others and enforces the AI budget." },
  { who: "Analyst", does: "Checks data freshness and quality every hour, and writes the performance readouts." },
  { who: "Scout", does: "Reconciles release schedules across systems and watches my ticket queue." },
  { who: "Writer", does: "Drafts announcements and builds the weekly deck when its source changes." },
  { who: "QA", does: "Reviews drafts and runs the factory's own test suite every morning." },
  { who: "Courier", does: "Sends what's approved. Nothing leaves without a click from me." },
  { who: "Archivist", does: "Keeps the inventory and the decision log." },
  { who: "Assistant", does: "Writes an hourly briefing: calendar, to-dos, approvals, anything new." },
  { who: "Fixer", does: "Retries transient errors, watches for silent failures, and escalates what it can't fix." },
];

const GUARDRAILS = [
  {
    note: "trust",
    title: "Autonomy is earned, per agent",
    body: "Each agent has a level: observe, draft, act after approval, or act alone on internal, reversible work. Anything outward-facing waits for Approve.",
  },
  {
    note: "data",
    title: "Read-only, aggregates only",
    body: "Agents query data read-only and never see player-level rows. Secrets live in the environment, not the repo.",
  },
  {
    note: "off",
    title: "One switch stands it all down",
    body: "A Stand down button, or one file on disk, pauses every job. A watchdog restarts the process if it dies, at most six times an hour.",
  },
];

export default function PenFactoryPage() {
  return (
    <PageWrapper ground="blueprint">
      <Zone theme="abyss">
        <PageIntro title="The Pen Factory" back={{ href: "/work", label: "Work" }}>
          An always-on team of AI agents I built for my product job on Call of Duty. It pulls the data, writes the
          readouts, watches the schedule and drafts the replies, so I spend my time on the decisions. It gives me back about 15 hours a week, net of the time I spend checking its work. The agent is the
          easy part. This page is about the rest.
        </PageIntro>

        <ControlRoom />

        <section className="wrap card-grid stats" aria-label="By the numbers">
          {STATS.map((stat) => (
            <Glass key={stat.label} kind="card" className="tile">
              <p className="stat-value">{stat.value}</p>
              <p>{stat.label}</p>
            </Glass>
          ))}
        </section>
      </Zone>

      <Zone theme="blueprint">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-zone">The team</FieldHeading>
            <p className="lede on-map">
              One Node process with no dependencies is the scheduler, the API and the dashboard: a pixel-art office
              where each agent sits at a desk, lights up while it works and raises a hand when it needs me.
            </p>
          </div>
          <Glass kind="sheet" className="prose">
            <ol className="timeline">
              {OPERATORS.map((op) => (
                <li key={op.who}>
                  <span className="org">{op.who}</span>
                  <span className="role">{op.does}</span>
                </li>
              ))}
            </ol>
          </Glass>
          <p className="on-map">
            <Link className="text-link" href="/#workshop">
              Play with a model of it on the home page
            </Link>
          </p>
        </div>
      </Zone>

      <Zone theme="paper">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-voice">Exit 0 is not success</FieldHeading>
          </div>
          <Glass kind="sheet" className="prose voice">
            <p className="voice">
              For three days, a daily sync reported success while doing nothing. Its tool had failed to load, so it
              logged &ldquo;skipped&rdquo; and exited cleanly. A daylight-saving change had also moved its trigger an
              hour early. The dashboard said it ran. Nobody was told, and nothing tried to fix it.
            </p>
            <p className="voice">
              So every pipeline now has an outcome contract: the file it must refresh, how fresh that file must be,
              and the signal that real work happened, because an exit code can lie. A watcher checks every contract
              every 30 minutes. When one fails, it tries one safe, reversible fix: rerun, reinstall the task, or clear
              a stuck browser. If the pipeline is still failing 25 minutes later, I get a short incident note with the
              evidence, what was tried and the runbook.
            </p>
            <p className="voice">
              The watcher has a watcher, too. A dead-man switch pushes a Slack reminder an hour ahead every 15 minutes.
              If the whole machine freezes, the reminder fires anyway. And every day before noon a health digest lists
              each pipeline&rsquo;s last real work, so a missing green mail is itself the alarm.
            </p>
          </Glass>
        </div>
      </Zone>

      <Zone theme="arcade">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-zone">Guardrails</FieldHeading>
          </div>
          <section className="card-grid facets" aria-label="Guardrails">
            {GUARDRAILS.map((rail) => (
              <Glass key={rail.title} as="article" kind="card" className="tile">
                <p className="note">{rail.note}</p>
                <h2 className="h3">{rail.title}</h2>
                <p>{rail.body}</p>
              </Glass>
            ))}
          </section>
        </div>
      </Zone>

      <Zone theme="sunset" className="zone-last">
        <div className="wrap stack">
          <div className="zone-intro">
            <FieldHeading className="h-voice">Running AI on a budget</FieldHeading>
          </div>
          <Glass kind="sheet" className="prose voice">
            <p className="voice">
              One month, the team blew through its AI credits well before the month ended, mostly on one job that
              used a model where a script would do. Now an hourly pacer compares spend against a straight line to the
              reset date. Over the line, optional AI work pauses. Nearly out, only essential jobs run. Every job has its
              own cap, every run logs what it cost, and the expensive job was rewritten without AI.
            </p>
            <p className="voice">
              Every report also goes through one template that checks itself before it ships: the page parses, every
              section has content, nothing says &ldquo;undefined&rdquo;, every link resolves. If a check fails, the
              mail is blocked and the banner turns red.
            </p>
            <p className="voice">
              What I took from it: the agent is the easy part. Trust comes from the check, the retry, the watchdog,
              and knowing exactly what each one cost.
            </p>
          </Glass>
        </div>
      </Zone>
    </PageWrapper>
  );
}
