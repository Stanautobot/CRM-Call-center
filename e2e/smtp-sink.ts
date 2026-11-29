import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Postfach für E2E: nimmt E-Mails per SMTP an und schreibt sie zeilenweise als JSON in eine Datei (kein echter Versand). */
export const SMTP_SINK_PORT = 2525;
export const SMTP_SINK_FILE = path.join(os.tmpdir(), "crm-e2e-mail.jsonl");

export function startSmtpSink() {
  fs.writeFileSync(SMTP_SINK_FILE, "");
  const server = net.createServer((sock) => {
    let buf = "";
    let inData = false;
    let mail: { from?: string; to: string[]; data: string } = { to: [], data: "" };
    sock.write("220 e2e-sink ESMTP\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      for (;;) {
        if (inData) {
          const end = buf.indexOf("\r\n.\r\n");
          if (end < 0) return;
          mail.data = buf.slice(0, end);
          buf = buf.slice(end + 5);
          inData = false;
          fs.appendFileSync(SMTP_SINK_FILE, JSON.stringify(mail) + "\n");
          mail = { to: [], data: "" };
          sock.write("250 OK queued\r\n");
          continue;
        }
        const nl = buf.indexOf("\r\n");
        if (nl < 0) return;
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") sock.write("250 e2e-sink\r\n");
        else if (cmd === "MAIL") {
          mail.from = line.slice(10).trim();
          sock.write("250 OK\r\n");
        } else if (cmd === "RCPT") {
          mail.to.push(line.slice(8).trim());
          sock.write("250 OK\r\n");
        } else if (cmd === "DATA") {
          inData = true;
          sock.write("354 End with .\r\n");
        }
        else if (cmd === "QUIT") sock.end("221 Bye\r\n");
        else sock.write("250 OK\r\n"); // RSET, NOOP …
      }
    });
    sock.on("error", () => undefined);
  });
  server.listen(SMTP_SINK_PORT, "127.0.0.1");
  return () => new Promise<void>((r) => server.close(() => r()));
}

/** Empfangene E-Mails (für Prüfungen in Tests). */
export function receivedMails(): { from?: string; to: string[]; data: string }[] {
  return fs.readFileSync(SMTP_SINK_FILE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
