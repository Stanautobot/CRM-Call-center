"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/format";

/** Laufzeit seit Klick auf „Anrufen“ (der Anruf selbst läuft im Zoiper). */
export function CallTimer({ startedAt, title }: { startedAt: string; title?: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.round((Date.now() - t0) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return (
    <span className="mt-0.5 block text-xs font-medium tabular-nums text-sky-700" title={title} data-testid="call-timer">
      📞 {formatDuration(elapsed)}
    </span>
  );
}
