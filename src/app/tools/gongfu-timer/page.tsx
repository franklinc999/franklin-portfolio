import type { Metadata } from "next";
import { Glass } from "@/components/Glass";
import { PageIntro, PageWrapper } from "@/components/Shared";
import { Zone } from "@/components/Zone";
import { TeaTimer } from "@/components/lab/TeaTimer";

export const metadata: Metadata = {
  title: "Gongfu Timer",
  description: "A gongfu tea timer that counts the steeps in a glass cup that fills as the seconds run.",
};

export default function Page() {
  return (
    <PageWrapper ground="paper">
      <Zone theme="paper" as="div" className="zone-last">
        <PageIntro title="Gongfu Timer" titleClass="h-voice" back={{ href: "/projects", label: "All projects" }}>
          I make a lot of tea. This counts the steeps so I don&rsquo;t have to. The times are starting points: the
          leaf decides the rest.
        </PageIntro>
        <div className="wrap stack">
          <Glass kind="card" className="demo">
            <TeaTimer />
          </Glass>
        </div>
      </Zone>
    </PageWrapper>
  );
}
