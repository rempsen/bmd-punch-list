import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSavedMessage, workspaceUrl } from "@/lib/takeoff/workspace";

/**
 * The project's takeoff: the OpenTakeoff workspace, shown full width and as tall as the window allows.
 * It can also fill the whole screen or open in a window of its own (handy on a second monitor).
 */
export function TakeoffWorkspace({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(200);
  const url = workspaceUrl(projectId);

  // Fill the window from wherever the frame starts down to the bottom edge.
  useEffect(() => {
    const measure = () => box.current && setTop(Math.round(box.current.getBoundingClientRect().top + window.scrollY));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // The workspace says when it has saved; quantities elsewhere in the project are then re-read.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!isSavedMessage(e, window.location.origin, projectId)) return;
      void qc.invalidateQueries({ queryKey: ["estimate", projectId] });
      void qc.invalidateQueries({ queryKey: ["takeoff", projectId] });
      void qc.invalidateQueries({ queryKey: ["takeoff-quantities", projectId] });
      void qc.invalidateQueries({ queryKey: ["finishes", projectId] });
      void qc.invalidateQueries({ queryKey: ["documents", projectId] });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [projectId, qc]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">The project's plans load on their own. Everything you measure is saved to this project.</p>
        <Button size="sm" variant="outline" onClick={() => void box.current?.requestFullscreen?.()}>
          <Maximize2 className="mr-1.5 h-4 w-4" aria-hidden /> Full screen
        </Button>
        <Button size="sm" variant="outline" onClick={() => window.open(url, `bmd-takeoff-${projectId}`, "popup,width=1600,height=1000")}>
          <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden /> Open in its own window
        </Button>
      </div>
      <div ref={box} className="bg-background" style={{ height: `max(480px, calc(100dvh - ${top}px))` }}>
        <iframe title="Takeoff workspace" src={url} className="block h-full w-full border-0" allow="fullscreen; clipboard-write" />
      </div>
    </div>
  );
}
