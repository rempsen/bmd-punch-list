import { describe, expect, test } from "bun:test";
import { OCR_PAGE_LIMIT, fillScanned, scannedPages } from "./ocr";

describe("reading scanned pages", () => {
  test("only empty pages are read, in order, up to the limit", () => {
    expect(scannedPages(["text", "", "  ", "more", ""])).toEqual([2, 3, 5]);
    expect(scannedPages(Array(OCR_PAGE_LIMIT + 5).fill("")).length).toBe(OCR_PAGE_LIMIT);
  });
  test("the read text fills those pages and leaves the others alone", () => {
    expect(fillScanned(["a", "", ""], new Map([[2, "Scanned page two"], [3, ""]]))).toEqual(["a", "Scanned page two", ""]);
  });
  test("the model's 'no text' answer counts as empty", () => {
    expect(fillScanned([""], new Map([[1, "NO TEXT"]]))).toEqual([""]);
  });
});
