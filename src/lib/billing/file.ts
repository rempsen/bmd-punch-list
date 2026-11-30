import type { jsPDF } from "jspdf";
import { uploadDocument } from "@/lib/documents/upload";
import { db } from "@/lib/platform/db";

/** An issued bill's PDF, filed under Documents → Bills (and so copied to the job's OneDrive folder) and linked to the bill. */
export async function fileBillPdf(projectId: string, billId: string, number: string, pdf: jsPDF, fileName: string): Promise<string> {
  const file = new File([pdf.output("blob")], fileName, { type: "application/pdf" });
  const documentId = await uploadDocument({ projectId, section: "bills", file, note: `Bill ${number}`, onProgress: () => {} }).done;
  const { error } = await db.rpc("set_progress_bill_document", { _bill: billId, _document: documentId });
  if (error) throw new Error(error.message);
  return documentId;
}
