/**
 * CompanyCam first load: every CompanyCam project and customer, each paired with the BMD job or client it most likely
 * is. Only a proposal: nothing is linked or added until someone ticks it and confirms, and CompanyCam is only read.
 */
export type CcProjectLite = {
  id: string;
  name: string;
  address: string;
  url?: string | null;
  photos?: number;
  updatedAt?: string | null;
};
export type CcCustomerLite = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string;
};
export type JobLite = {
  id: string;
  name: string;
  address: string | null;
  companycam_project_id: string | null;
};
export type ClientLite = { id: string; name: string; email: string | null };

export type JobProposal = CcProjectLite & {
  ccId: string;
  /** The job this CompanyCam project is already linked to. */
  linkedTo: { id: string; name: string } | null;
  /** The unlinked job it most likely is (score 60 or more), or null. */
  suggest: { id: string; name: string; score: number } | null;
};
export type ClientProposal = CcCustomerLite & {
  ccId: string;
  match: { id: string; name: string; by: "email" | "name" } | null;
};

export const SUGGEST_AT = 60;

// Words that say nothing about which job it is: the city and province, street types, and Canadian postal codes.
const NOISE = new Set([
  "mb",
  "manitoba",
  "winnipeg",
  "ca",
  "canada",
  "st",
  "street",
  "ave",
  "avenue",
  "blvd",
  "boulevard",
  "rd",
  "road",
  "dr",
  "drive",
  "cres",
  "crescent",
  "pl",
  "place",
  "way",
  "hwy",
  "unit",
  "suite",
]);
const words = (s: string | null | undefined) =>
  new Set(
    (s ?? "")
      .toLowerCase()
      .replace(/\b[a-z]\d[a-z]\s?\d[a-z]\d\b/g, " ")
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !NOISE.has(w)),
  );
function jaccard(a: string | null | undefined, b: string | null | undefined) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}

/** The better of a name match and an address match (the job's name often is its address). `tie` breaks equal scores. */
function match(job: Pick<JobLite, "name" | "address">, p: Pick<CcProjectLite, "name" | "address">) {
  const name = jaccard(job.name, p.name);
  const addr = Math.max(
    jaccard(job.address, p.address),
    jaccard(job.name, p.address),
    jaccard(job.address, p.name),
  );
  return { score: Math.round(Math.max(name, addr) * 100), tie: name + addr };
}
export function jobScore(
  job: Pick<JobLite, "name" | "address">,
  p: Pick<CcProjectLite, "name" | "address">,
): number {
  return match(job, p).score;
}

export function proposeJobs(projects: CcProjectLite[], jobs: JobLite[]): JobProposal[] {
  const linked = new Map(
    jobs.filter((j) => j.companycam_project_id).map((j) => [String(j.companycam_project_id), j]),
  );
  const free = jobs.filter((j) => !j.companycam_project_id);
  // Best pairs first; each job and each CompanyCam project is used once.
  const pairs: { p: string; j: JobLite; s: number; tie: number }[] = [];
  for (const p of projects) {
    if (linked.has(p.id)) continue;
    for (const j of free) {
      const m = match(j, p);
      if (m.score >= SUGGEST_AT) pairs.push({ p: p.id, j, s: m.score, tie: m.tie });
    }
  }
  pairs.sort((a, b) => b.s - a.s || b.tie - a.tie);
  const usedJob = new Set<string>();
  const chosen = new Map<string, { id: string; name: string; score: number }>();
  for (const x of pairs) {
    if (usedJob.has(x.j.id) || chosen.has(x.p)) continue;
    usedJob.add(x.j.id);
    chosen.set(x.p, { id: x.j.id, name: x.j.name, score: x.s });
  }
  return projects.map((p) => {
    const l = linked.get(p.id);
    return {
      ...p,
      ccId: p.id,
      linkedTo: l ? { id: l.id, name: l.name } : null,
      suggest: chosen.get(p.id) ?? null,
    };
  });
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export function proposeClients(
  customers: CcCustomerLite[],
  clients: ClientLite[],
): ClientProposal[] {
  return customers.map((c) => {
    const email = norm(c.email);
    const byEmail = email ? clients.find((k) => norm(k.email) === email) : undefined;
    const byName = byEmail ? undefined : clients.find((k) => norm(k.name) === norm(c.name));
    const hit = byEmail ?? byName;
    return {
      ...c,
      ccId: c.id,
      match: hit ? { id: hit.id, name: hit.name, by: byEmail ? "email" : "name" } : null,
    };
  });
}
