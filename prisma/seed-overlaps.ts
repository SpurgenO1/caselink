// Two fresh complaints that land in the Overlaps inbox, so it is not empty on first open.
// Saved through createCase, the same code the "New case" form uses, so the overlap engine
// raises the cards itself. Safe to run again: a complaint already on file is skipped.
// Run on its own: tsx --env-file=.env prisma/seed-overlaps.ts (the seed also calls it).
import { userById } from "@/lib/auth";
import { addDays, now, toDateOnly } from "@/lib/clock";
import { prisma } from "@/lib/db";
import type { CreateCaseInput } from "@/lib/schemas";
import { createCase } from "@/lib/services/cases";

type Example = { officer: string; institution: string; input: Omit<CreateCaseInput, "institutionId" | "receivedOn">; daysAgo: number };

const EXAMPLES: Example[] = [
  {
    // PGRC complaint; RB already has an open faculty case on this polytechnic.
    officer: "pgrc.officer@caselink.example",
    institution: "Chinar Valley Polytechnic",
    daysAgo: 1,
    input: {
      rawInstitutionName: "Chinar Valley Polytechnic, Srinagar",
      source: "Online portal",
      category: "Faculty",
      subject: "No lecturer for Electrical Machines since August",
      description:
        "I am a third-semester diploma student in Electrical Engineering at Chinar Valley Polytechnic. We have had no lecturer for Electrical Machines since August and the internal exams are next month. Please look into it.",
    },
  },
  {
    // RB inspection matter; PGRC is already handling a withheld-certificate complaint here.
    officer: "rb.officer@caselink.example",
    institution: "Ganga Tarang Engineering College",
    daysAgo: 2,
    input: {
      rawInstitutionName: "Ganga Tarang Engg College",
      source: "Ministry reference",
      category: "Certificate withheld",
      subject: "Original certificates retained from the 2026 batch",
      description:
        "Reference from the Ministry: several students of the 2026 batch at Ganga Tarang Engineering College, Varanasi say the college is holding their original 10th and 12th certificates until fees for the full course are paid.",
    },
  },
];

export async function addOverlapExamples() {
  const today = await now();
  let added = 0;
  for (const ex of EXAMPLES) {
    const inst = await prisma.institution.findFirst({ where: { name: ex.institution }, select: { id: true } });
    const account = await prisma.user.findFirst({ where: { email: ex.officer }, select: { id: true } });
    if (!inst || !account) throw new Error(`Missing ${!inst ? ex.institution : ex.officer}`);
    const exists = await prisma.case.findFirst({ where: { institutionId: inst.id, subject: ex.input.subject } });
    if (exists) continue;
    const user = await userById(account.id);
    if (!user) throw new Error(`Cannot load ${ex.officer}`);
    const receivedOn = toDateOnly(addDays(today, -ex.daysAgo)).toISOString().slice(0, 10);
    const c = await createCase(user, { ...ex.input, institutionId: inst.id, receivedOn });
    console.log(`  ${c.caseNo} at ${ex.institution}: ${c.suggestions} suggestion(s)`);
    added++;
  }
  return added;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/seed-overlaps.ts")) {
  addOverlapExamples()
    .then((n) => console.log(`Overlap examples added: ${n}`))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
