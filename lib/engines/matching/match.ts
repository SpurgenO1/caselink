import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { SettingValue } from "@/lib/schemas";
import { normalizeName } from "./normalize";
import { digitsOnly, extractSignals, type Signals } from "./signals";

// Institution matching (blueprint section 1): Permanent ID first, then pg_trgm candidates
// against names and confirmed aliases, scored 0-100 with the reasons shown to the officer.

export type Reason = { signal: string; detail: string };

export type MatchCandidate = {
  institution: {
    id: string;
    name: string;
    permanentId: string;
    district: string | null;
    state: string | null;
    pincode: string | null;
    regionCode: string | null;
  };
  confidence: number;
  level: "High" | "Medium";
  reasons: Reason[];
};

export type MatchInput = { name: string; pincode?: string; district?: string; text?: string; regionId?: string | null };

type Row = {
  id: string;
  name: string;
  permanent_id: string;
  district: string | null;
  state: string | null;
  pincode: string | null;
  email_domain: string | null;
  phone: string | null;
  region_code: string | null;
  name_sim: number;
  alias_sim: number | null;
  alias: string | null;
};

const PERMANENT_ID = /\b1-\d{6,12}\b/;

export async function matchInstitution(input: MatchInput, cfg: SettingValue<"matching">): Promise<MatchCandidate[]> {
  const regionFilter = input.regionId ? Prisma.sql`and i.region_id = ${input.regionId}::uuid` : Prisma.empty;

  // 1. Exact Permanent ID: confidence 100, matching stops.
  const pid = [input.name, input.text].join(" ").match(PERMANENT_ID)?.[0];
  if (pid) {
    const rows = await prisma.$queryRaw<Row[]>`
      select i.id, i.name, i.permanent_id, i.district, i.state, i.pincode, i.email_domain, i.phone,
             r.code as region_code, 1::float as name_sim, null::float as alias_sim, null as alias
      from institutions i left join regions r on r.id = i.region_id
      where i.permanent_id = ${pid} ${regionFilter}`;
    if (rows[0]) {
      return [{ institution: toInstitution(rows[0]), confidence: 100, level: "High", reasons: [{ signal: "permanent_id", detail: `Same Permanent ID ${pid}` }] }];
    }
  }

  const normalized = normalizeName(input.name, cfg);
  if (normalized.length < 3) return [];

  // 2. Fuzzy candidates from names and confirmed aliases. Setting the threshold lets the
  //    trigram GIN indexes serve the % operator.
  const [, rows] = await prisma.$transaction([
    prisma.$executeRaw`select set_config('pg_trgm.similarity_threshold', ${String(cfg.trgmThreshold)}, true)`,
    prisma.$queryRaw<Row[]>`
      with by_name as (
        -- Complaints often add the town ("Thamira Polytechnic Tirunelveli"), so also compare
        -- against name + district and keep the better score.
        select i.id, greatest(
                 similarity(i.normalized_name, ${normalized}),
                 similarity(i.normalized_name || ' ' || lower(coalesce(i.district, '')), ${normalized})
               ) as sim
        from institutions i
        where i.normalized_name % ${normalized}
           or (i.normalized_name || ' ' || lower(coalesce(i.district, ''))) % ${normalized}
      ),
      by_alias as (
        select distinct on (a.institution_id) a.institution_id as id, a.alias,
               similarity(a.normalized_alias, ${normalized}) as sim
        from institution_aliases a where a.normalized_alias % ${normalized}
        order by a.institution_id, sim desc
      ),
      hits as (
        select coalesce(n.id, a.id) as id, coalesce(n.sim, 0) as name_sim, a.sim as alias_sim, a.alias
        from by_name n full outer join by_alias a on a.id = n.id
      )
      select i.id, i.name, i.permanent_id, i.district, i.state, i.pincode, i.email_domain, i.phone,
             r.code as region_code, h.name_sim::float, h.alias_sim::float, h.alias
      from hits h
      join institutions i on i.id = h.id
      left join regions r on r.id = i.region_id
      where true ${regionFilter}
      order by greatest(h.name_sim, coalesce(h.alias_sim, 0)) desc
      limit ${cfg.candidateLimit}`,
  ]);

  const signals = extractSignals(input);
  return rows
    .map((row) => score(row, signals, cfg))
    .filter((c): c is MatchCandidate => c !== null)
    .sort((a, b) => b.confidence - a.confidence);
}

function score(row: Row, s: Signals, cfg: SettingValue<"matching">): MatchCandidate | null {
  const w = cfg.weights;
  const reasons: Reason[] = [];
  const viaAlias = row.alias_sim !== null && row.alias_sim > row.name_sim;
  const sim = Math.max(row.name_sim, row.alias_sim ?? 0);
  let points = sim * w.nameSimilarity;
  reasons.push({
    signal: "name",
    detail: viaAlias ? `Matches a confirmed spelling “${row.alias}” (${pct(sim)})` : `Name similarity ${pct(sim)}`,
  });

  if (row.pincode && s.pincodes.includes(row.pincode)) {
    points += w.pincode;
    reasons.push({ signal: "pincode", detail: `Same pincode ${row.pincode}` });
  }
  const district = row.district?.toLowerCase();
  if (district && (s.district === district || s.text.includes(district))) {
    points += w.district;
    reasons.push({ signal: "district", detail: `Same district ${row.district}` });
  }
  if (row.email_domain && s.emailDomains.includes(row.email_domain.toLowerCase())) {
    points += w.emailDomain;
    reasons.push({ signal: "email", detail: `Same email domain ${row.email_domain}` });
  }
  if (row.phone && s.phones.includes(digitsOnly(row.phone).slice(-10))) {
    points += w.phone;
    reasons.push({ signal: "phone", detail: `Same phone ${row.phone}` });
  }

  const confidence = Math.min(100, Math.round(points));
  if (confidence < cfg.confidence.medium) return null;
  return {
    institution: toInstitution(row),
    confidence,
    level: confidence >= cfg.confidence.high ? "High" : "Medium",
    reasons,
  };
}

function toInstitution(r: Row): MatchCandidate["institution"] {
  return {
    id: r.id,
    name: r.name,
    permanentId: r.permanent_id,
    district: r.district,
    state: r.state,
    pincode: r.pincode,
    regionCode: r.region_code,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
