import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";
import { CreateUserForm, ResetPasswordForm } from "@/components/admin/user-forms";
import { toggleActiveAction } from "@/modules/users/actions";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const { t } = await getDictionary();
  const users = await prisma.user.findMany({ orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }] });

  return (
    <AppShell user={user}>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t.admin.title}</h1>
        <span className="flex gap-2">
          <Link href="/admin/invoices" className="rounded-md border border-green-600 bg-green-50 px-4 py-2 text-sm font-medium text-green-800 hover:bg-green-100" data-testid="admin-payments-link">
            💶 {t.admin.paymentsLink}
          </Link>
          <Link href="/admin/products" className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50">
            📦 {t.products.title}
          </Link>
          <Link href="/admin/audit" className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm hover:bg-slate-50">
            🔎 {t.audit.title}
          </Link>
        </span>
      </div>
      <Card className="mb-4">
        <CardTitle>{t.admin.newUser}</CardTitle>
        <CreateUserForm labels={t.admin} roles={t.roles} />
      </Card>
      <Card className="overflow-x-auto">
        <CardTitle>{t.admin.users}</CardTitle>
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-2">{t.admin.name}</th>
              <th>{t.admin.email}</th>
              <th>{t.admin.role}</th>
              <th>{t.admin.extension}</th>
              <th></th>
            </tr>
          </thead>
          <tbody className="divide-y" data-testid="users-table">
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "text-slate-400"}>
                <td className="py-2">
                  {u.name} {!u.active && <span className="text-xs">({t.admin.inactive})</span>}
                </td>
                <td>{u.email}</td>
                <td>{t.roles[u.role]}</td>
                <td className="font-mono">{u.extension ?? "—"}</td>
                <td className="space-x-3 py-2 text-right">
                  <ResetPasswordForm userId={u.id} labels={t.admin} />
                  {u.id !== user.id && (
                    <form action={toggleActiveAction} className="inline">
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="active" value={u.active ? "0" : "1"} />
                      <button type="submit" className="text-xs underline">
                        {u.active ? t.admin.deactivate : t.admin.activate}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
