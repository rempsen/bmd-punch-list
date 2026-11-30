import { pagesFromFile, textKind, type TextStatus } from "./text";
import { indexStoredFile, markDocumentText, readScannedPage, storeDocumentText } from "./text.functions";
import { fillScanned, scannedPages } from "./ocr";
import { storeKnowledgeText } from "@/lib/assistant/assistant.functions";
import type { IndexTarget } from "./index.server";

// Both uploads and retries share this queue. Pending rows survive a closed tab and are retryable.
let tail: Promise<unknown> = Promise.resolve();
const running = new Map<string, Promise<TextStatus | "failed">>();
export function enqueueFile(target: IndexTarget, id: string, file: Blob, mime: string | null, name: string): Promise<TextStatus | "failed"> {
  const key = `${target}:${id}`;
  const current = running.get(key);
  if (current) return current;
  const work = tail.catch(() => {}).then(async (): Promise<TextStatus | "failed"> => {
    try {
      if (textKind(mime, name) !== "pdf") return (await indexStoredFile({ data: { target, id } })).status;
      // Preserve the established PDF reader, which requires a browser worker.
      const result = await pagesFromFile(file, mime, name);
      if (target === "document") {
        // Scanned pages have no text layer: Claude reads them so they are searchable too. Best effort, page by page.
        const scanned = scannedPages(result.pages);
        if (scanned.length) {
          try {
            const { pdfPageImages } = await import("@/lib/estimating/pdf-text");
            const images = await pdfPageImages(await file.arrayBuffer(), scanned);
            const read = new Map<number, string>();
            for (const [page, jpeg] of images) {
              try {
                read.set(page, (await readScannedPage({ data: { documentId: id, page, jpeg } })).text);
              } catch (e) {
                console.error(`Reading scanned page ${page} failed`, e);
              }
            }
            result.pages = fillScanned(result.pages, read);
            if (result.pages.some((p) => p.trim())) result.status = "done";
          } catch (e) {
            console.error("Reading scanned pages failed", e);
          }
        }
        return (await storeDocumentText({ data: { documentId: id, pages: result.pages, status: result.status } })).status;
      }
      return (await storeKnowledgeText({ data: { itemId: id, pages: result.pages, status: result.status } })).status;
    } catch (e) {
      const reason = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      if (target === "document") await markDocumentText({ data: { documentId: id, status: "failed", reason } }).catch(() => {});
      else await storeKnowledgeText({ data: { itemId: id, pages: [], status: "failed", reason } }).catch(() => {});
      return "failed";
    }
  });
  running.set(key, work);
  tail = work;
  void work.finally(() => running.delete(key));
  return work;
}
