/** A list on screen as an Excel workbook: one sheet, a heading row, then one row per record. */
export type Column<T> = {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
};
export type Cell = string | number | boolean | null;

export function sheetRows<T>(columns: Column<T>[], rows: T[]): Cell[][] {
  return [columns.map((c) => c.header), ...rows.map((r) => columns.map((c) => c.value(r) ?? ""))];
}

export function fileStamp(name: string, now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${name} ${d}.xlsx`;
}

/** Builds the workbook in the browser and saves it. The first row is the heading row. */
export async function downloadGrid(name: string, grid: Cell[][]): Promise<void> {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet(grid.map((r) => r.map((c) => c ?? "")));
  ws["!cols"] = (grid[0] ?? []).map((_, i) => ({
    wch: Math.min(
      60,
      Math.max(10, ...grid.slice(0, 200).map((r) => String(r[i] ?? "").length + 2)),
    ),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  XLSX.writeFile(wb, fileStamp(name));
}
