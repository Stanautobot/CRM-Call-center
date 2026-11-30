import { cn } from "@/lib/cn";

/** Kennzahl-Kachel: Wert groß, Bezeichnung + Definition klein (Definition auch als Tooltip). */
export function Kpi({
  label,
  value,
  sub,
  help,
  id,
  alert,
}: {
  label: string;
  value: string;
  sub?: string;
  help?: string;
  id: string;
  alert?: boolean;
}) {
  return (
    <div className={cn("rounded-lg border bg-white p-3", alert ? "border-red-300 bg-red-50" : "border-stone-200")} title={help}>
      <p className="text-xs font-medium text-stone-500">{label}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", alert && "text-red-800")} data-testid={id}>
        {alert && <span aria-hidden="true">⚠ </span>}
        {value}
      </p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
      {help && <p className="mt-1 text-[11px] leading-tight text-stone-400">{help}</p>}
    </div>
  );
}

/** Horizontale Balken, ein Farbton (Menge), Wert als Text am Balkenende. */
export function Bars({ rows, testId }: { rows: { label: string; value: number }[]; testId: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5" data-testid={testId}>
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-2 text-sm" title={`${r.label}: ${r.value}`}>
          <span className="truncate text-stone-600">{r.label}</span>
          <span className="h-3 rounded-r bg-stone-100">
            <span className="block h-3 rounded-r bg-orange-600" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums text-stone-700">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}
