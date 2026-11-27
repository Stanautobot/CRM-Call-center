import { auth } from "@/auth";
import { liveAgents } from "@/modules/agents/live";

export const dynamic = "force-dynamic";

const POLL_MS = 2000;
const HEARTBEAT_MS = 15000;

/**
 * Server-Sent Events: Agentenstatus live für Supervisor.
 * Der Server prüft alle 2 s die Datenbank und sendet nur bei Änderungen.
 * (Bei mehreren App-Instanzen später durch Postgres LISTEN/NOTIFY ersetzen.)
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user || !["SUPERVISOR", "ADMIN"].includes(session.user.role)) {
    return new Response("forbidden", { status: 403 });
  }

  const enc = new TextEncoder();
  let last = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  let beat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(enc.encode(chunk));
        } catch {
          /* Verbindung bereits geschlossen */
        }
      };
      const push = async () => {
        try {
          const data = JSON.stringify(await liveAgents());
          if (data !== last) {
            last = data;
            send(`event: agents\ndata: ${data}\n\n`);
          }
        } catch (e) {
          console.error("SSE agents", e);
        }
      };
      send("retry: 3000\n\n");
      await push();
      timer = setInterval(push, POLL_MS);
      beat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        clearInterval(beat);
        try {
          controller.close();
        } catch {
          /* schon zu */
        }
      });
    },
    cancel() {
      clearInterval(timer);
      clearInterval(beat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // Reverse-Proxy (nginx/Caddy) nicht puffern lassen
    },
  });
}
