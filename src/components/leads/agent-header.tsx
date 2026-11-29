import Link from "next/link";
import type { AgentStatus, Role } from "@prisma/client";
import type { Dictionary } from "@/i18n/de";
import { fmt } from "@/i18n";
import { StatusSwitcher } from "@/components/calls/status-switcher";
import { cn } from "@/lib/cn";

/** Kopf der Agenten-Seiten: „Operator Anna“, Status, Reiter Startseite (Dashboard) / Leads. */
export function AgentHeader({
  t,
  name,
  status,
  active,
  role,
}: {
  t: Dictionary;
  name: string;
  status: AgentStatus;
  active: "home" | "leads" | "invoices" | "shipping" | "pool-operator" | "pool-email" | "pool-website" | "products";
  role: Role;
}) {
  const lead = role !== "AGENT"; // Supervisor/Admin: Startseite = Team-Dashboard, zusätzlich Reiter „Rechnungen“
  const tabs = [
    { key: "home", href: "/agent", label: lead ? t.home.tabs.team : t.home.tabs.home },
    { key: "leads", href: "/agent/leads", label: t.home.tabs.leads },
    ...(lead
      ? [
          { key: "invoices", href: "/agent/invoices", label: t.home.tabs.invoices },
          { key: "shipping", href: "/agent/shipping", label: t.home.tabs.shipping },
        ]
      : []),
    // nur Administrator: neue Leads verteilen, Produkte
    ...(role === "ADMIN"
      ? [
          { key: "pool-operator", href: "/agent/pool/operator", label: t.home.tabs.poolOperator },
          { key: "pool-email", href: "/agent/pool/email", label: t.home.tabs.poolEmail },
          { key: "pool-website", href: "/agent/pool/website", label: t.home.tabs.poolWebsite },
          { key: "products", href: "/agent/products", label: t.home.tabs.products },
        ]
      : []),
  ];
  return (
    <div className="mb-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold" data-testid="operator-name">
          {role === "AGENT" ? fmt(t.home.operator, { name: name.split(" ")[0] }) : `${t.roles[role]} · ${name}`}
        </h1>
        {role === "AGENT" && <StatusSwitcher status={status} labels={{ ...t.statusSwitch, status: t.status }} />}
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
      </nav>
    </div>
  );
}
