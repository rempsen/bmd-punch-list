/**
 * Scanned PDF pages (images with no text layer) are read by Claude so they become searchable like any other page.
 * The browser draws each empty page to an image; the server asks the strongest Claude model to transcribe it.
 */
export const OCR_PAGE_LIMIT = 40;

/** Page numbers (1-based) that came back with no text, at most OCR_PAGE_LIMIT. */
export function scannedPages(pages: string[]): number[] {
  return pages.map((p, i) => (p.trim() ? 0 : i + 1)).filter((n) => n > 0).slice(0, OCR_PAGE_LIMIT);
}

/** The pages with the read text put in; a page read as nothing (or "NO TEXT") stays empty. */
export function fillScanned(pages: string[], read: Map<number, string>): string[] {
  return pages.map((p, i) => {
    const t = (read.get(i + 1) ?? "").trim();
    return p.trim() || !t || /^no text\.?$/i.test(t) ? p : t;
  });
}

export const OCR_SYSTEM =
  "You transcribe one scanned page of a construction document (plans, specifications, quotes, invoices). Reply with the page's text only, in reading order, keeping numbers, units, room names and product codes exactly. Use plain lines; no commentary. If the page has no readable text, reply NO TEXT.";
