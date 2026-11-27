import Link from "next/link";
import type { AgentStatus } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { fmt } from "@/i18n";
import { StatusSwitcher } from "@/components/calls/status-switcher";
import { cn } from "@/lib/cn";

/** Kopf der Agenten-Seiten: „Operator Anna“, Status, Reiter Startseite / Leads / Statistik. */
export function AgentHeader({
  t,
  name,
  status,
  hasActiveCall,
  active,
  openTickets,
}: {
  t: Dictionary;
  name: string;
  status: AgentStatus;
  hasActiveCall: boolean;
  active: "home" | "leads" | "stats";
  openTickets: number;
}) {
  const tabs = [
    { key: "home", href: "/agent", label: t.home.tabs.home },
    { key: "leads", href: "/agent/leads", label: t.home.tabs.leads },
    { key: "stats", href: "/agent/stats", label: t.home.tabs.stats },
  ] as const;
  return (
    <div className="mb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold" data-testid="operator-name">
          {fmt(t.home.operator, { name: name.split(" ")[0] })}
        </h1>
        <StatusSwitcher status={status} hasActiveCall={hasActiveCall} labels={{ ...t.statusSwitch, status: t.status }} />
      </div>
      <nav className="flex items-end gap-6 border-b border-slate-200" aria-label={t.home.tabs.home}>
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active === tab.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-1 pb-2 text-sm font-medium",
              active === tab.key ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800",
            )}
          >
            {tab.label}
          </Link>
        ))}
        {openTickets > 0 && (
          <Link href="/tickets?mine=1" className="mb-2 ml-auto text-xs text-slate-500 hover:underline">
            {t.agent.myTickets}: <strong>{openTickets}</strong> →
          </Link>
        )}
      </nav>
    </div>
  );
}
