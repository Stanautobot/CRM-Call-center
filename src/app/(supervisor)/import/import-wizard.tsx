"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { previewImportAction, runImportAction, type Preview } from "@/modules/leads/actions";
import type { ImportReport } from "@/modules/leads/import";
import type { Mapping } from "@/modules/leads/mapping";
import { LEAD_FIELDS } from "@/modules/leads/mapping";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import type { Dictionary } from "@/i18n/de";

type L = Dictionary["import"] & { sources: Dictionary["source"]; fmtRows: string };
const select = "h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";

export function ImportWizard({
  labels,
  campaigns,
  defaultCampaign,
}: {
  labels: L;
  campaigns: { id: string; name: string }[];
  defaultCampaign?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<Extract<Preview, { ok: true }> | null>(null);
  const [mapping, setMapping] = useState<Mapping>([]);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onFile() {
    setReport(null);
    setError(null);
    const fd = new FormData(formRef.current!);
    start(async () => {
      const r = await previewImportAction(fd);
      if (!r.ok) {
        setPreview(null);
        setError(r.error === "UNSUPPORTED_FORMAT" ? labels.unsupported : null);
        return;
      }
      setPreview(r);
      setMapping(r.mapping);
    });
  }

  function run() {
    if (!mapping.includes("phone")) return setError(labels.needPhone);
    setError(null);
    const fd = new FormData(formRef.current!);
    fd.set("mapping", JSON.stringify(mapping));
    start(async () => {
      const r = await runImportAction(fd);
      if (!r.ok) return setError(labels.needPhone);
      setReport(r.report);
    });
  }

  function downloadErrors() {
    if (!report) return;
    const rows = [...report.errors, ...report.warnings].sort((a, b) => a.row - b.row);
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const csv = [[labels.row, labels.reason, labels.value].join(";"), ...rows.map((r) => [r.row, esc(labels.reasons[r.reason]), esc(r.value)].join(";"))].join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "import-fehler.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <form ref={formRef} className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="file">{labels.file}</Label>
          <input id="file" name="file" type="file" accept=".xlsx,.csv,.txt" onChange={onFile} className="block text-sm" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="source">{labels.source}</Label>
          <select id="source" name="source" defaultValue="EXCEL_IMPORT" className={select}>
            {(["EXCEL_IMPORT", "WEBSITE", "PARTNER"] as const).map((s) => (
              <option key={s} value={s}>
                {labels.sources[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="sourceRef">{labels.sourceRef}</Label>
          <Input id="sourceRef" name="sourceRef" />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="campaignId">{labels.campaign}</Label>
          <select id="campaignId" name="campaignId" defaultValue={defaultCampaign ?? ""} className={select}>
            <option value="">{labels.noCampaign}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </form>
      <p className="text-xs text-slate-500">{labels.consentHint}</p>

      {preview && !report && (
        <section data-testid="import-preview">
          <h2 className="mb-2 font-semibold">
            {labels.mapping} · <span className="font-normal text-slate-500">{labels.fmtRows.replace("{count}", String(preview.rowCount))}</span>
          </h2>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50">
                  {preview.headers.map((h, i) => (
                    <th key={i} className="min-w-40 px-2 py-2 align-top">
                      <span className="mb-1 block font-medium">{h}</span>
                      <select
                        aria-label={`${labels.mapping}: ${h}`}
                        value={mapping[i] ?? ""}
                        onChange={(e) => setMapping((m) => m.map((v, j) => (j === i ? (e.target.value as Mapping[number]) : v)))}
                        className="h-8 w-full rounded border border-slate-300 bg-white text-xs"
                      >
                        <option value="">{labels.ignore}</option>
                        {LEAD_FIELDS.map((f) => (
                          <option key={f} value={f}>
                            {labels.fields[f]}
                          </option>
                        ))}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.sample.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j} className="px-2 py-1 text-slate-600">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button type="button" className="mt-3" onClick={run} disabled={pending} data-testid="run-import">
            {labels.run}
          </Button>
        </section>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {report && (
        <section data-testid="import-report" className="space-y-3">
          <h2 className="font-semibold">{labels.report}</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(
              [
                ["created", report.created, "text-green-700"],
                ["existing", report.existing, ""],
                ["added", report.addedToCampaign, ""],
                ["consents", report.consents, ""],
                ["errors", report.errors.length, report.errors.length ? "text-red-700" : ""],
              ] as const
            ).map(([k, v, cls]) => (
              <div key={k} className="rounded-lg border border-slate-200 bg-white p-3">
                <dt className="text-xs text-slate-500">{labels[k]}</dt>
                <dd className={`text-2xl font-semibold ${cls}`} data-testid={`report-${k}`}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          {report.errors.length + report.warnings.length > 0 && (
            <>
              <div className="max-h-80 overflow-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-2 py-1">{labels.row}</th>
                      <th className="px-2 py-1">{labels.reason}</th>
                      <th className="px-2 py-1">{labels.value}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" data-testid="report-rows">
                    {report.errors.map((e, i) => (
                      <tr key={`e${i}`} className="bg-red-50">
                        <td className="px-2 py-1">{e.row}</td>
                        <td className="px-2 py-1">❌ {labels.reasons[e.reason]}</td>
                        <td className="px-2 py-1 font-mono text-xs">{e.value}</td>
                      </tr>
                    ))}
                    {report.warnings.map((e, i) => (
                      <tr key={`w${i}`}>
                        <td className="px-2 py-1">{e.row}</td>
                        <td className="px-2 py-1">⚠ {labels.reasons[e.reason]}</td>
                        <td className="px-2 py-1 font-mono text-xs">{e.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button type="button" variant="outline" onClick={downloadErrors}>
                ⬇ {labels.downloadErrors}
              </Button>
            </>
          )}
          <p>
            <Link href="/agent/leads" className="text-sm underline">
              → Kontakte
            </Link>
          </p>
        </section>
      )}
    </div>
  );
}
