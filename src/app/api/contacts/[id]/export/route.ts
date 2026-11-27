import { auth } from "@/auth";
import { exportContact } from "@/modules/privacy/service";

/** Auskunft nach Art. 15 DSGVO als JSON-Datei (Supervisor/Admin). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user || !["SUPERVISOR", "ADMIN"].includes(session.user.role)) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  const data = await exportContact(id, session.user.id);
  if (!data) return new Response("not found", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="auskunft-${id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
