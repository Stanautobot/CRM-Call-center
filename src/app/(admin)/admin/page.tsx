import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/session";
import { getDictionary } from "@/i18n";
import { AppShell } from "@/components/app-shell";
import { Card, CardTitle } from "@/components/ui/card";

export default async function AdminPage() {
  const user = await requireRole("ADMIN");
  const { t } = await getDictionary();
  const users = await prisma.user.findMany({ orderBy: [{ role: "asc" }, { name: "asc" }] });

  return (
    <AppShell user={user}>
      <h1 className="mb-6 text-2xl font-semibold">{t.admin.title}</h1>
      <Card>
        <CardTitle>{t.admin.users}</CardTitle>
        <table className="w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="py-2">{t.admin.name}</th>
              <th>{t.admin.email}</th>
              <th>{t.admin.role}</th>
              <th>{t.admin.extension}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2">{u.name}</td>
                <td>{u.email}</td>
                <td>{t.roles[u.role]}</td>
                <td className="font-mono">{u.extension ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}
