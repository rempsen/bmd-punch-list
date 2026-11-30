import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { SubcontractOrder } from "./logic";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

/**
 * Reads QuickBooks for the bills raised against open subcontract purchase orders (one job, or every job when no job is
 * given). A bill linked to the PO (or carrying its number) moves the order to billed; a zero balance moves it to paid.
 * Reads QuickBooks only. The caller checks permission.
 */
export async function readBackOrders(
  projectId?: string,
): Promise<Result<{ checked: number; billed: number; paid: number }>> {
  const admin = supabaseAdmin as any;
  const { billMatchesOrder, nextStatus, qboCents } = await import("./logic");
  let query = admin
    .from("subcontract_orders")
    .select("id,supplier_id,po_number,status,qbo_po_id,qbo_bill_id")
    .in("status", ["sent", "billed"]);
  if (projectId) query = query.eq("project_id", projectId);
  const { data: orders, error } = await query;
  if (error) return { ok: false, message: error.message };
  const open = (orders ?? []) as Pick<
    SubcontractOrder,
    "id" | "supplier_id" | "po_number" | "status" | "qbo_po_id" | "qbo_bill_id"
  >[];
  if (!open.length) return { ok: true, checked: 0, billed: 0, paid: 0 };

  const { qbo, qboEnv, qboConnection } = await import("../qbo/qbo.server");
  if (!qboEnv()) return { ok: false, message: "QuickBooks is not set up yet." };
  if (!(await qboConnection()))
    return { ok: false, message: "Connect QuickBooks first (Company settings → Integrations)." };
  const q = qbo();
  const auth = await q.getAccessToken();

  const vendorOf = new Map<string, string>();
  const { data: links } = await admin
    .from("sync_links")
    .select("bmd_id,external_id")
    .eq("kind", "supplier")
    .eq("system", "quickbooks")
    .in("bmd_id", [...new Set(open.map((o) => o.supplier_id))]);
  for (const l of links ?? []) vendorOf.set(l.bmd_id, String(l.external_id));
  const billsOf = new Map<string, Record<string, unknown>[]>();
  const billsFor = async (vendorId: string) => {
    if (!billsOf.has(vendorId))
      billsOf.set(
        vendorId,
        await q.queryAll("Bill", auth, `VendorRef = '${vendorId.replace(/'/g, "\\'")}'`),
      );
    return billsOf.get(vendorId)!;
  };

  let billed = 0;
  let paid = 0;
  for (const o of open) {
    const vendorId = vendorOf.get(o.supplier_id);
    if (!vendorId) continue;
    const bill = (await billsFor(vendorId)).find(
      (b) => (o.qbo_bill_id && String(b["Id"]) === o.qbo_bill_id) || billMatchesOrder(b, o),
    );
    if (!bill) continue;
    const balance = qboCents(bill["Balance"]);
    const status = nextStatus(o.status, { bill: true, balanceCents: balance });
    if (status === o.status && o.qbo_bill_id) continue;
    const meta = bill["MetaData"] as { LastUpdatedTime?: string } | undefined;
    const patch: Record<string, unknown> = {
      status,
      qbo_bill_id: String(bill["Id"] ?? ""),
      qbo_bill_total_cents: qboCents(bill["TotalAmt"]),
      billed_at: typeof bill["TxnDate"] === "string" ? bill["TxnDate"] : new Date().toISOString(),
    };
    if (status === "paid") patch["paid_at"] = meta?.LastUpdatedTime ?? new Date().toISOString();
    const { error: ue } = await admin.from("subcontract_orders").update(patch).eq("id", o.id);
    if (ue) return { ok: false, message: ue.message };
    if (status === "paid") paid++;
    else billed++;
  }
  return { ok: true, checked: open.length, billed, paid };
  return { ok: true, checked: open.length, billed, paid };
}
