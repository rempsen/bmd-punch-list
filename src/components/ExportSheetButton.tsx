import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadGrid, type Cell } from "@/lib/export/table";

/** "Excel" button: saves the list as shown (filters applied) as a workbook. */
/** `build` runs on click, so the sheet matches what is on screen at that moment. */
export function ExportSheetButton({
  name,
  build,
  disabled,
  label = "Excel",
}: {
  name: string;
  build: () => Cell[][];
  disabled?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      disabled={busy || disabled}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadGrid(name, build());
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <FileSpreadsheet className="mr-2 h-4 w-4" />
      {label}
    </Button>
  );
}
