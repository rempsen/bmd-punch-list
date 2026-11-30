import { describe, expect, test } from "bun:test";
import { sheetRows, fileStamp } from "./table";

describe("sheetRows", () => {
  test("uses the column headings and leaves blanks empty", () => {
    const rows = sheetRows(
      [
        { header: "Name", value: (r: { n: string; q?: number | null }) => r.n },
        { header: "Qty", value: (r) => r.q },
      ],
      [{ n: "A", q: 2 }, { n: "B", q: null }],
    );
    expect(rows).toEqual([
      ["Name", "Qty"],
      ["A", 2],
      ["B", ""],
    ]);
  });
});

describe("fileStamp", () => {
  test("names a file with the day", () => {
    expect(fileStamp("Clients", new Date("2026-11-30T12:00:00"))).toBe("Clients 2026-11-30.xlsx");
  });
});
