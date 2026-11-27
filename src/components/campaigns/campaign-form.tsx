import type { Campaign, Script } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { saveCampaignAction } from "@/modules/campaigns/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const select = "h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-sm";

export function CampaignForm({ t, campaign, scripts }: { t: Dictionary; campaign?: Campaign | null; scripts: Script[] }) {
  const c = campaign;
  return (
    <form action={saveCampaignAction} className="grid gap-4 sm:grid-cols-2" data-testid="campaign-form">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="c-name">{t.campaigns.name}</Label>
        <Input id="c-name" name="name" required defaultValue={c?.name} />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="c-goal">{t.campaigns.goal}</Label>
        <textarea id="c-goal" name="goal" rows={2} defaultValue={c?.goal ?? ""} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="c-status">{t.campaigns.status}</Label>
        <select id="c-status" name="status" defaultValue={c?.status ?? "DRAFT"} className={select}>
          {(["DRAFT", "ACTIVE", "PAUSED", "FINISHED"] as const).map((s) => (
            <option key={s} value={s}>
              {t.campaignStatus[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="c-script">{t.campaigns.script}</Label>
        <select id="c-script" name="scriptId" defaultValue={c?.scriptId ?? ""} className={select}>
          <option value="">{t.campaigns.noScript}</option>
          {scripts.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="space-y-1 sm:col-span-2">
        <legend className="text-sm font-medium text-slate-700">{t.campaigns.window}</legend>
        <div className="flex items-center gap-2 text-sm">
          {t.campaigns.from}
          <Input type="time" name="callWindowStart" defaultValue={c?.callWindowStart ?? "09:00"} required aria-label={t.campaigns.from} className="w-32" />
          {t.campaigns.to}
          <Input type="time" name="callWindowEnd" defaultValue={c?.callWindowEnd ?? "20:00"} required aria-label={t.campaigns.to} className="w-32" />
        </div>
      </fieldset>
      <fieldset className="space-y-1 sm:col-span-2">
        <legend className="text-sm font-medium text-slate-700">{t.campaigns.days}</legend>
        <div className="flex flex-wrap gap-2 text-sm">
          {([1, 2, 3, 4, 5, 6, 7] as const).map((d) => (
            <label key={d} className="flex items-center gap-1">
              <input type="checkbox" name="callDays" value={d} defaultChecked={(c?.callDays ?? [1, 2, 3, 4, 5]).includes(d)} />
              {t.weekdays[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor="c-max">{t.campaigns.maxAttempts}</Label>
        <Input id="c-max" type="number" min={1} max={20} name="maxAttempts" defaultValue={c?.maxAttempts ?? 3} required />
      </div>
      <div className="space-y-1">
        <Label htmlFor="c-retry">{t.campaigns.retryIntervalMin}</Label>
        <Input id="c-retry" type="number" min={5} name="retryIntervalMin" defaultValue={c?.retryIntervalMin ?? 240} required />
      </div>
      <p className="text-xs text-slate-500 sm:col-span-2">{t.campaigns.legalHint}</p>
      <div className="sm:col-span-2">
        <Button type="submit">{t.campaigns.save}</Button>
      </div>
    </form>
  );
}
