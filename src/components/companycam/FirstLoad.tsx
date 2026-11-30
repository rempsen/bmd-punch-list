import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ccFirstLoadApply, ccFirstLoadRead } from "@/lib/companycam.functions";

type Read = Awaited<ReturnType<typeof ccFirstLoadRead>>;
const selectCls = "h-9 max-w-64 rounded-md border border-input bg-background px-2 text-sm";

/**
 * CompanyCam first load: reads every CompanyCam project and customer and pairs each with the BMD job or client it most
 * likely is. Ticked rows are linked (projects) or added (customers) only when Confirm is pressed. CompanyCam is only read.
 */
export function FirstLoad() {
  const readFn = useServerFn(ccFirstLoadRead);
  const applyFn = useServerFn(ccFirstLoadApply);
  const qc = useQueryClient();
  const [data, setData] = useState<Read | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** CompanyCam project id → chosen job id ("" = leave it). */
  const [jobFor, setJobFor] = useState<Record<string, string>>({});
  const [addClient, setAddClient] = useState<Set<string>>(new Set());

  const read = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await readFn();
      setData(r);
      // Suggestions start unticked: Dan ticks what is right.
      setJobFor({});
      setAddClient(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const open = useMemo(() => (data?.jobs ?? []).filter((p) => !p.linkedTo), [data]);
  const done = (data?.jobs ?? []).length - open.length;
  const newCustomers = useMemo(() => (data?.clients ?? []).filter((c) => !c.match), [data]);
  const picked = Object.entries(jobFor).filter(([, j]) => j);
  const takenJobs = new Set(picked.map(([, j]) => j));

  const apply = async () => {
    if (!data) return;
    setBusy(true);
    setError("");
    try {
      const r = await applyFn({
        data: {
          links: picked.map(([ccProjectId, projectId]) => ({
            ccProjectId,
            projectId,
            url: data.jobs.find((p) => p.ccId === ccProjectId)?.url ?? null,
          })),
          newClients: newCustomers
            .filter((c) => addClient.has(c.ccId))
            .map((c) => ({ name: c.name, email: c.email, phone: c.phone, address: c.address })),
        },
      });
      toast.success(
        `${r.linked} ${r.linked === 1 ? "job" : "jobs"} linked to CompanyCam, ${r.added} ${r.added === 1 ? "client" : "clients"} added.`,
      );
      if (r.failed.length) setError(r.failed.join("\n"));
      void qc.invalidateQueries({ queryKey: ["clients"] });
      void qc.invalidateQueries({ queryKey: ["cc-status"] });
      setBusy(false);
      await read();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data)
    return (
      <section className="space-y-3 rounded-lg border bg-card p-4 text-sm">
        <h2 className="text-base font-semibold">First load from CompanyCam</h2>
        <p className="text-muted-foreground">
          Reads every CompanyCam project and customer and pairs each with the BMD job or client it
          most likely is. Nothing is linked or added until you tick it and press Confirm. CompanyCam
          itself is never changed.
        </p>
        {error && (
          <p role="alert" className="whitespace-pre-line text-destructive">
            {error}
          </p>
        )}
        <Button className="h-11" disabled={busy} onClick={() => void read()}>
          {busy ? "Reading CompanyCam…" : "Read CompanyCam"}
        </Button>
      </section>
    );

  return (
    <section className="space-y-5 rounded-lg border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">First load from CompanyCam</h2>
          <p className="text-muted-foreground">
            {data.jobs.length} projects ({done} already linked) · {data.clients.length} customers (
            {newCustomers.length} not yet clients). Tick what is right, then Confirm.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => void read()}>
            Read again
          </Button>
          <Button
            className="h-11"
            disabled={busy || (picked.length === 0 && addClient.size === 0)}
            onClick={() => void apply()}
          >
            {busy
              ? "Working…"
              : `Confirm ${picked.length} ${picked.length === 1 ? "link" : "links"} and ${addClient.size} new ${addClient.size === 1 ? "client" : "clients"}`}
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="whitespace-pre-line text-destructive">
          {error}
        </p>
      )}

      <div>
        <h3 className="mb-2 font-medium">Projects not yet linked to a job</h3>
        {open.length === 0 ? (
          <p className="text-muted-foreground">Every CompanyCam project is linked.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {open.map((p) => {
              const chosen = jobFor[p.ccId] ?? "";
              return (
                <li key={p.ccId} className="flex flex-wrap items-center gap-3 p-3">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    aria-label={`Link ${p.name}`}
                    disabled={!chosen && !p.suggest}
                    checked={!!chosen}
                    onChange={(e) =>
                      setJobFor({
                        ...jobFor,
                        [p.ccId]: e.target.checked ? (p.suggest?.id ?? "") : "",
                      })
                    }
                  />
                  <div className="min-w-48 flex-1">
                    <p className="font-medium">
                      {p.name}{" "}
                      {p.url && (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center text-xs text-muted-foreground hover:underline"
                        >
                          open <ExternalLink className="ml-0.5 h-3 w-3" />
                        </a>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[p.address, `${p.photos ?? 0} photos`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <select
                    aria-label={`Job for ${p.name}`}
                    className={selectCls}
                    value={chosen}
                    onChange={(e) => setJobFor({ ...jobFor, [p.ccId]: e.target.value })}
                  >
                    <option value="">
                      {p.suggest
                        ? `Suggested: ${p.suggest.name} (${p.suggest.score}%)`
                        : "Leave unlinked"}
                    </option>
                    {data.jobOptions
                      .filter((j) => j.id === chosen || !takenJobs.has(j.id))
                      .map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.name}
                        </option>
                      ))}
                  </select>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-2 font-medium">Customers</h3>
        {data.customerNote && (
          <p className="mb-2 text-xs text-muted-foreground">{data.customerNote}</p>
        )}
        {data.clients.length === 0 ? (
          <p className="text-muted-foreground">CompanyCam has no customers.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {data.clients.map((c) => (
              <li key={c.ccId} className="flex flex-wrap items-center gap-3 p-3">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  aria-label={`Add ${c.name} as a client`}
                  disabled={!!c.match}
                  checked={addClient.has(c.ccId)}
                  onChange={(e) => {
                    const s = new Set(addClient);
                    if (e.target.checked) s.add(c.ccId);
                    else s.delete(c.ccId);
                    setAddClient(s);
                  }}
                />
                <div className="min-w-48 flex-1">
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[c.email, c.phone, c.address].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {c.match
                    ? `Already a client: ${c.match.name} (same ${c.match.by})`
                    : "Tick to add as a new client"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
