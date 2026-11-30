import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

type Step = { step: string; ok: boolean; result?: unknown; error?: string };

/** Runs one step; a failure is reported and the other steps still run. */
async function run(step: string, fn: () => Promise<unknown>): Promise<Step> {
  try {
    return { step, ok: true, result: await fn() };
  } catch (e) {
    return { step, ok: false, error: (e as Error).message.slice(0, 500) };
  }
}

/**
 * Called once a night by the schedule. Does what used to happen only while someone had a page open: reads new and
 * changed work orders from ArrivePing, checks every open visit against its work order, and reads QuickBooks for bills
 * against open subcontract purchase orders. Reads ArrivePing and QuickBooks only; nothing is sent to either.
 */
export const Route = createFileRoute("/api/public/sync/nightly")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data } = await supabaseAdmin
          .from("intake_cron")
          .select("token")
          .eq("id", 1)
          .maybeSingle();
        const expected = data?.token ?? "";
        const got = request.headers.get("x-intake-token") ?? "";
        if (
          !expected ||
          got.length !== expected.length ||
          !timingSafeEqual(Buffer.from(got), Buffer.from(expected))
        )
          return new Response("Unauthorized", { status: 401 });

        const steps: Step[] = [];
        const { arrivepingKey } = await import("@/lib/arriveping/client.server");
        if (arrivepingKey()) {
          steps.push(
            await run("arriveping-pull", async () =>
              (await import("@/lib/arriveping/import.server")).pullWorkOrders(),
            ),
          );
          steps.push(
            await run("arriveping-check", async () =>
              (await import("@/lib/arriveping/inbound.server")).reconcileVisits({ force: true }),
            ),
          );
        } else steps.push({ step: "arriveping", ok: true, result: "not connected" });

        const { qboEnv, qboConnection } = await import("@/lib/qbo/qbo.server");
        if (qboEnv() && (await qboConnection()))
          steps.push(
            await run("quickbooks-purchase-orders", async () =>
              (await import("@/lib/subcontract/readback.server")).readBackOrders(),
            ),
          );
        else steps.push({ step: "quickbooks", ok: true, result: "not connected" });

        await supabaseAdmin.from("sync_log" as never).insert({
          direction: "in",
          system: "bmd",
          kind: "nightly",
          bmd_id: null,
          external_id: null,
          label: "Nightly checks",
          outcome: steps.every((s) => s.ok) ? "applied" : "failed",
          detail: { steps },
        } as never);
        return Response.json({ steps });
      },
    },
  },
});
