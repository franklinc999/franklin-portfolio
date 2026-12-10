/** Where Franklin has worked, newest first. Shown in full on /work and in part on the home page. */
export type Role = { org: string; role: string; when: string; proof?: string[] };

export const PATH: Role[] = [
  {
    org: "Activision (Microsoft Gaming)",
    role: "Product Manager, Call of Duty",
    when: "2026 to now",
    proof: [
      "Built a team of nine AI agents that runs 26 scheduled jobs and gives back about 15 hours a week",
      "Runs the in-game store schedule across 140+ bundles, with daily audits against the live store",
      "Automated hourly launch-night reporting on players and revenue against prior titles",
    ],
  },
  {
    org: "Sia (formerly Kaiser Associates)",
    role: "Associate Consultant",
    when: "2024 to 2026",
    proof: [
      "Designed a framework to test four competitor LLM workspace tools for a major tech client",
      "Built an automation that saved a team about 10 hours a week of manual entry",
      "Validated a $9B market for a Fortune 500 client's new credit vertical",
    ],
  },
  {
    org: "RSM",
    role: "AI Consulting Intern",
    when: "2024",
    proof: ["Tested an internal generative AI feature with 300+ beta users; it cut report writing time by 30%"],
  },
  { org: "OptimizeAI", role: "Product Lead, pre-seed", when: "2024" },
  {
    org: "Meta News",
    role: "Product and Strategy",
    when: "2022 to 2024",
    proof: [
      "Launched an in-app LLM product at NFT.NYC 2024: 10,000 signups in one week",
      "Built a tracker that sorts 500+ articles a day by sentiment and topic",
    ],
  },
  { org: "Museum of Future Experiences (YC)", role: "Growth and Product", when: "2023" },
];
