"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/de";
import { assignLeadsAction, createInboundLeadAction } from "@/modules/leads/pool-actions";

type ImportError = { ok: false; error: string; detail?: string };
type PreviewResult = { ok: true; file: string; total: number; valid: number; columns: { header: string; field: string | null }[]; errors: { row: number; reason: string; value: string }[]; errorRows: number; missingPhone: boolean };
type RunResult = { ok: true; report: { created: number; existing: number; errors: number; consents: number } };

/** POST an /api/leads/import; liefert immer ein Ergebnis (auch bei Netz-/Serverfehlern mit technischer Ursache). */
async function postImport<T>(f: FormData): Promise<T | ImportError> {
  try {
    const res = await fetch("/api/leads/import", { method: "POST", body: f });
    const text = await res.text();
    try {
      return JSON.parse(text) as T | ImportError;
    } catch {
      return { ok: false, error: "SERVER", detail: `HTTP ${res.status}${res.headers.get("x-vercel-error") ? ` ${res.headers.get("x-vercel-error")}` : ""}: ${text.slice(0, 200)}` };
    }
  } catch (e) {
    return { ok: false, error: "SERVER", detail: e instanceof Error ? e.message : String(e) };
  }
}
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/cn";

type P = Dictionary["pool"];
type Op = { id: string; name: string };
type Row = { id: string; customerNo: number; name: string; phone: string | null; email: string | null; source: string; sourceRef: string | null; createdAt: string; owner: string | null; notes: string | null };

/** Operatoren wählen: einer = alle an ihn, mehrere = reihum gleichmäßig. */
function OwnerPicker({ operators, value, onChange, labels }: { operators: Op[]; value: string[]; onChange: (v: string[]) => void; labels: P }) {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="owner-picker">
      <legend className="sr-only">{labels.operators}</legend>
      {operators.map((o) => (
        <label key={o.id} className="inline-flex items-center gap-1">
          <input type="checkbox" checked={value.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} />
          {o.name}
        </label>
      ))}
      <button type="button" className="text-xs underline" onClick={() => onChange(value.length === operators.length ? [] : operators.map((o) => o.id))}>
        {value.length === operators.length ? labels.none : labels.all}
      </button>
    </fieldset>
  );
}

/** Liste neuer Leads mit Auswahl → Operator(en) zuweisen. */
export function PoolTable({ rows, operators, labels, locale }: { rows: Row[]; operators: Op[]; labels: P; locale: string }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const all = rows.length > 0 && sel.length === rows.length;
  const assign = () =>
    start(async () => {
      const r = await assignLeadsAction(sel, owners);
      if (r.ok) {
        setMsg(labels.assigned.replace("{n}", String(sel.length)));
        setSel([]);
      } else setMsg(labels.assignError);
      router.refresh();
    });
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-2" data-testid="assign-bar">
        <span className="text-sm font-medium">{labels.selected.replace("{n}", String(sel.length))}</span>
        <span className="text-sm text-stone-500">→</span>
        <OwnerPicker operators={operators} value={owners} onChange={setOwners} labels={labels} />
        <Button type="button" onClick={assign} disabled={pending || sel.length === 0 || owners.length === 0} data-testid="assign">
          {owners.length > 1 ? labels.distribute : labels.assign}
        </Button>
        {msg && (
          <span role="status" className="text-sm text-green-700" data-testid="assign-result">
            {msg}
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-left text-sm" data-testid="pool-table">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="w-8 px-3 py-2">
                <input type="checkbox" checked={all} onChange={(e) => setSel(e.target.checked ? rows.map((r) => r.id) : [])} aria-label={labels.selectAll} data-testid="select-all" />
              </th>
              <th className="px-2">{labels.lead}</th>
              <th className="px-2">{labels.contact}</th>
              <th className="px-2">{labels.source}</th>
              <th className="px-2">{labels.received}</th>
              <th className="px-2">{labels.message}</th>
              <th className="px-2">{labels.owner}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-stone-400">
                  {labels.empty}
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} data-lead={r.id} className={cn(sel.includes(r.id) && "bg-orange-50")}>
                <td className="px-3 py-2">
                  <input type="checkbox" checked={sel.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))} aria-label={r.name} data-testid="select-lead" />
                </td>
                <td className="px-2">
                  <a href={`/agent/leads?q=${r.customerNo}&open=${r.id}`} className="hover:underline">
                    <span className="mr-1 font-mono text-xs text-stone-500">#{r.customerNo}</span>
                    {r.name}
                  </a>
                </td>
                <td className="px-2 text-xs">
                  {r.phone && <span className="block font-mono">{r.phone}</span>}
                  {r.email && <span className="block">{r.email}</span>}
                </td>
                <td className="px-2 text-xs text-stone-600">
                  {r.source}
                  {r.sourceRef && <span className="block text-stone-400">{r.sourceRef}</span>}
                </td>
                <td className="whitespace-nowrap px-2 text-xs">{dt.format(new Date(r.createdAt))}</td>
                <td className="max-w-[16rem] truncate px-2 text-xs text-stone-600" title={r.notes ?? ""}>
                  {r.notes ?? "—"}
                </td>
                <td className="px-2 text-xs">{r.owner ?? <span className="font-medium text-amber-700">{labels.unassigned}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type Preview = PreviewResult;

/** Excel-Import im Einheitsformat: Datei → Vorschau → Operatoren wählen → importieren. */
export function LeadImport({ operators, labels, fieldNames }: { operators: Op[]; labels: P; fieldNames: Record<string, string> }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [owners, setOwners] = useState<string[]>([]);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [consentAll, setConsentAll] = useState(false);
  const [errorRows, setErrorRows] = useState(0);
  /** Excel mit den nicht importierbaren Zeilen (Originalspalten + Fehler) herunterladen */
  const downloadErrors = () =>
    start(async () => {
      try {
        const res = await fetch("/api/leads/import", { method: "POST", body: fd({}, "errors") });
        if (!res.ok) return showError("SERVER", `HTTP ${res.status}`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = (fileName ?? "leads").replace(/\.[^.]+$/, "") + "-fehler.xlsx";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } catch (e) {
        showError("SERVER", e instanceof Error ? e.message : String(e));
      }
    });
  const [dragOver, setDragOver] = useState(false);
  const onFile = () => {
    setFileName(fileRef.current?.files?.[0]?.name ?? null);
    runPreview();
  };
  const fd = (extra: Record<string, number> = {}, mode: "preview" | "run" | "errors" = "preview") => {
    const f = new FormData();
    f.set("mode", mode);
    if (consentAll) f.set("consentAll", "1");
    const file = fileRef.current?.files?.[0];
    if (file) f.set("file", file);
    f.set("owners", JSON.stringify(owners));
    for (const [k, v] of Object.entries(extra)) f.set(k, String(v));
    return f;
  };
  const showError = (code: string, detail?: string) => setError((labels.errors[code as keyof P["errors"]] ?? code) + (detail ? ` — ${detail}` : ""));
  /** Vorschau sofort nach Auswahl der Datei (und über den Knopf erneut). */
  const runPreview = () =>
    start(async () => {
      setError(null);
      setResult(null);
      setPreview(null);
      setErrorRows(0);
      const file = fileRef.current?.files?.[0];
      if (!file) return showError("NO_FILE");
      if (file.size > 4 * 1024 * 1024) return showError("TOO_LARGE");
      if (/\.(xls|ods|numbers)$/i.test(file.name)) return showError("OLD_FORMAT");
      const r = await postImport<PreviewResult>(fd({}, "preview"));
      if (!r.ok) return showError(r.error, r.detail);
      setPreview(r);
      setErrorRows(r.errorRows);
    });
  /** Import in Teilen à 100 gültige Zeilen, mit Fortschritt; bricht bei Fehler ab und meldet, wie weit er kam. */
  const runImport = (p: Preview) =>
    start(async () => {
      setError(null);
      const STEP = 100;
      let created = 0;
      let existing = 0;
      let consents = 0;
      for (let from = 0; from < p.valid; from += STEP) {
        setProgress(labels.progress.replace("{done}", String(from)).replace("{total}", String(p.valid)));
        const r = await postImport<RunResult>(fd({ from, to: from + STEP, turnStart: created }, "run"));
        if (!r.ok) {
          setProgress(null);
          showError(r.error, r.detail);
          if (created + existing > 0) setResult(labels.done.replace("{created}", String(created)).replace("{existing}", String(existing)).replace("{errors}", String(p.errors.length)));
          router.refresh();
          return;
        }
        created += r.report.created;
        existing += r.report.existing;
        consents += r.report.consents;
      }
      setProgress(null);
      setResult(
        labels.done.replace("{created}", String(created)).replace("{existing}", String(existing)).replace("{errors}", String(p.errors.length)) +
          (consents ? " " + labels.consentsSaved.replace("{n}", String(consents)) : ""),
      );
      setPreview(null);
      router.refresh();
    });
  return (
    <details className="mb-4 rounded-lg border border-stone-200 bg-white p-3" data-testid="lead-import" open>
      <summary className="cursor-pointer text-sm font-medium">📥 {labels.importTitle}</summary>
      <p className="mt-2 text-xs text-stone-500">
        {labels.importHint}{" "}
        <a href="/api/leads/template" className="font-medium underline" data-testid="template-download">
          ⬇ {labels.template}
        </a>
      </p>
      <p className="mt-2 text-xs font-medium text-stone-600">{labels.steps}</p>
      {/* Ablagefläche: Klick oder Drag & Drop; Prüfung startet sofort, kein weiterer Knopf nötig */}
      <label
        className={cn(
          "mt-2 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors",
          dragOver ? "border-orange-400 bg-orange-50" : fileName ? "border-green-300 bg-green-50/50" : "border-stone-300 bg-stone-50 hover:border-orange-300 hover:bg-orange-50/40",
        )}
        data-testid="import-drop"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (fileRef.current && e.dataTransfer.files.length) {
            fileRef.current.files = e.dataTransfer.files;
            onFile();
          }
        }}
      >
        <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" aria-label={labels.file} className="sr-only" data-testid="import-file" onChange={onFile} />
        <span aria-hidden="true" className="text-2xl">
          {fileName ? "📄" : "📥"}
        </span>
        {fileName ? (
          <>
            <span className="font-medium text-stone-800" data-testid="import-file-name">
              {fileName}
            </span>
            <span className="text-xs text-orange-700 underline">{labels.chooseOther}</span>
          </>
        ) : (
          <>
            <span className="font-medium text-stone-800">{labels.dropTitle}</span>
            <span className="text-xs text-stone-500">{labels.dropHint}</span>
          </>
        )}
      </label>
      {fileName && !pending && (
        <button type="button" className="mt-1 text-xs text-stone-500 underline" data-testid="import-preview" onClick={runPreview}>
          {labels.recheck}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {preview && (
        <div className="mt-3 space-y-2 text-sm" data-testid="import-summary">
          <p>
            {labels.summary.replace("{valid}", String(preview.valid)).replace("{total}", String(preview.total)).replace("{errors}", String(preview.errors.length))}
          </p>
          <p className="text-xs text-stone-500">
            {labels.columns}: {preview.columns.map((c) => `${c.header} → ${c.field ? (fieldNames[c.field] ?? c.field) : labels.extraField}`).join(" · ")}
          </p>
          {preview.missingPhone && <p className="text-red-600">{labels.errors.NO_PHONE_COLUMN}</p>}
          {preview.errors.length > 0 && (
            <ul className="max-h-32 overflow-y-auto text-xs text-red-700" data-testid="import-errors">
              {preview.errors.map((e, i) => (
                <li key={i}>
                  {labels.row} {e.row}: {labels.reasons[e.reason as keyof P["reasons"]] ?? e.reason} {e.value && `(${e.value})`}
                </li>
              ))}
            </ul>
          )}
          <label className="flex items-start gap-2 rounded-md border border-green-200 bg-green-50 p-2" data-testid="consent-all">
            <input type="checkbox" className="mt-0.5" checked={consentAll} onChange={(e) => setConsentAll(e.target.checked)} />
            <span>
              <span className="font-medium text-green-900">{labels.consentAll}</span>
              <span className="mt-0.5 block text-xs text-green-800/80">{labels.consentAllHint}</span>
            </span>
          </label>
          <div className="rounded-md bg-stone-50 p-2">
            <p className="mb-1 text-xs font-medium text-stone-600">{labels.assignTo}</p>
            <OwnerPicker operators={operators} value={owners} onChange={setOwners} labels={labels} />
            <p className="mt-1 text-xs text-stone-500">{owners.length === 0 ? labels.noOwnerHint : owners.length > 1 ? labels.distributeHint : ""}</p>
          </div>
          <Button
            type="button"
            disabled={pending || preview.valid === 0}
            data-testid="import-run"
            onClick={() => runImport(preview)}
          >
            {labels.importRun.replace("{n}", String(preview.valid))}
          </Button>
        </div>
      )}
      {pending && (
        <p role="status" className="mt-2 text-sm text-stone-600" data-testid="import-progress">
          ⏳ {progress ?? labels.reading}
        </p>
      )}
      {result && (
        <p role="status" className="mt-2 text-sm text-green-700" data-testid="import-result">
          {result}
        </p>
      )}
      {errorRows > 0 && fileName && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-red-200 bg-red-50 p-2">
          <Button type="button" variant="outline" disabled={pending} onClick={downloadErrors} data-testid="download-errors">
            ⬇ {labels.downloadErrors.replace("{n}", String(errorRows))}
          </Button>
          <span className="text-xs text-red-800">{labels.downloadErrorsHint}</span>
        </div>
      )}
    </details>
  );
}

/** Lead aus E-Mail / Webformular von Hand erfassen. */
export function InboundLeadForm({ source, labels }: { source: "EMAIL" | "WEBSITE"; labels: P }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="mb-4 rounded-lg border border-stone-200 bg-white p-3" data-testid="inbound-form">
      <summary className="cursor-pointer text-sm font-medium">+ {source === "EMAIL" ? labels.addEmailLead : labels.addWebsiteLead}</summary>
      <form
        className="mt-2 grid gap-2 text-sm sm:grid-cols-3"
        action={(f) =>
          start(async () => {
            const r = await createInboundLeadAction(source, {
              firstName: String(f.get("firstName") ?? ""),
              lastName: String(f.get("lastName") ?? ""),
              email: String(f.get("email") ?? ""),
              phone: String(f.get("phone") ?? ""),
              message: String(f.get("message") ?? ""),
              consent: f.get("consent") === "on",
            });
            setMsg(r.ok ? { ok: true, text: (r.existing ? labels.existingLead : labels.createdLead).replace("{no}", String(r.customerNo)) } : { ok: false, text: labels.errors.NO_CONTACT });
            router.refresh();
          })
        }
      >
        <div>
          <Label htmlFor="in-first">{labels.firstName}</Label>
          <Input id="in-first" name="firstName" />
        </div>
        <div>
          <Label htmlFor="in-last">{labels.lastName}</Label>
          <Input id="in-last" name="lastName" />
        </div>
        <div>
          <Label htmlFor="in-email">{labels.email}</Label>
          <Input id="in-email" name="email" type="email" />
        </div>
        <div>
          <Label htmlFor="in-phone">{labels.phone}</Label>
          <Input id="in-phone" name="phone" inputMode="tel" />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="in-msg">{labels.message}</Label>
          <Input id="in-msg" name="message" />
        </div>
        <label className="flex items-center gap-2 text-xs sm:col-span-3">
          <input type="checkbox" name="consent" /> {labels.consent}
        </label>
        <div className="sm:col-span-3">
          <Button type="submit" disabled={pending} data-testid="inbound-save">
            {labels.save}
          </Button>
          {msg && (
            <span role="status" className={cn("ml-3 text-sm", msg.ok ? "text-green-700" : "text-red-600")} data-testid="inbound-result">
              {msg.text}
            </span>
          )}
        </div>
      </form>
    </details>
  );
}
