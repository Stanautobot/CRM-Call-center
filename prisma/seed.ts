/* Demo-Daten. Achtung: löscht vorher ALLE Daten — nur für Entwicklung! */
import { PrismaClient, type Priority, type TicketStatus, type Channel, type ContactSource } from "@prisma/client";
import { faker } from "@faker-js/faker/locale/de";
import bcrypt from "bcryptjs";
import { normalizePhone } from "../src/lib/phone";
import { slaDueAt } from "../src/config/sla";
import { berlinMidnight, berlinToday } from "../src/modules/reports/period";
import { LEAD_BACKFILL_SQL } from "../src/modules/leads/backfill";

const prisma = new PrismaClient();
faker.seed(42);

export const DEMO_PASSWORD = "demo1234";
const HOUR = 3600_000;

async function wipe() {
  // Reihenfolge wegen Fremdschlüsseln
  await prisma.$transaction([
    prisma.auditLog.deleteMany(),
    prisma.agentStatusLog.deleteMany(),
    prisma.activity.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.order.deleteMany(),
    prisma.ticketEvent.deleteMany(),
    prisma.offerItem.deleteMany(),
    prisma.call.deleteMany(),
    prisma.task.deleteMany(),
    prisma.deal.deleteMany(),
    prisma.campaignEntry.deleteMany(),
    prisma.campaign.deleteMany(),
    prisma.script.deleteMany(),
    prisma.kbArticle.deleteMany(),
    prisma.ticket.deleteMany(),
    prisma.consent.deleteMany(),
    prisma.phone.deleteMany(),
    prisma.contact.deleteMany(),
    prisma.product.deleteMany(),
    prisma.supplier.deleteMany(),
    prisma.company.deleteMany(),
    prisma.doNotCall.deleteMany(),
    prisma.user.deleteMany(),
    prisma.invoiceCounter.deleteMany(),
  ]);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE "Ticket_number_seq" RESTART WITH 1`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE "Contact_customerNo_seq" RESTART WITH 10001`);
}

function germanPhone(i: number): string {
  // abwechselnd Mobil- und Dresdner Festnetznummern, eindeutig über i
  const raw = i % 2 === 0 ? `0151 ${String(20000000 + i * 137).slice(0, 8)}` : `0351 ${String(4000000 + i * 211).slice(0, 7)}`;
  const e164 = normalizePhone(raw);
  if (!e164) throw new Error(`ungültige Demo-Nummer ${raw}`);
  return raw;
}

async function main() {
  const demoDeploy = process.env.DEMO_SEED === "1";
  if (process.env.NODE_ENV === "production" && !demoDeploy) throw new Error("Seed nicht in Produktion ausführen");
  // Test-Deployment (z. B. Vercel): Demo-Daten nur in eine LEERE Datenbank, niemals vorhandene Daten löschen.
  if (demoDeploy && (await prisma.user.count()) > 0) {
    console.log("DEMO_SEED: Datenbank enthält bereits Benutzer — Seed übersprungen.");
    return;
  }
  await wipe();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ── Benutzer: 5 Agenten, 1 Supervisor, 1 Admin ──
  const agentNames = ["Anna Becker", "Jonas Wagner", "Olga Petrova", "Mehmet Yilmaz", "Laura Schmidt"];
  const agentStatuses = ["AVAILABLE", "ON_CALL", "WRAP_UP", "PAUSE", "OFFLINE"] as const;
  const agents = [];
  for (const [i, name] of agentNames.entries()) {
    agents.push(
      await prisma.user.create({
        data: {
          name,
          email: `agent${i + 1}@demo.local`,
          passwordHash,
          role: "AGENT",
          status: agentStatuses[i],
          extension: String(101 + i),
          languages: i === 2 ? ["de", "ru"] : i === 3 ? ["de", "en"] : ["de"],
          uiLocale: i === 2 ? "ru" : "de",
        },
      }),
    );
  }
  const supervisor = await prisma.user.create({
    data: { name: "Stefan Hoffmann", email: "supervisor@demo.local", passwordHash, role: "SUPERVISOR", status: "AVAILABLE", extension: "200", languages: ["de", "en"] },
  });
  await prisma.user.create({
    data: { name: "Admin", email: "admin@demo.local", passwordHash, role: "ADMIN", extension: "900", languages: ["de", "ru", "en"] },
  });

  // ── 50 Kontakte (B2C) ──
  const sources: ContactSource[] = ["EXCEL_IMPORT", "WEBSITE", "PARTNER", "INBOUND_CALL", "EMAIL", "WHATSAPP"];
  const contacts = [];
  for (let i = 0; i < 50; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const raw = germanPhone(i);
    const source = sources[i % sources.length];
    const contact = await prisma.contact.create({
      data: {
        firstName,
        lastName,
        email: faker.internet.email({ firstName, lastName, provider: "example.de" }).toLowerCase(),
        locale: i % 10 === 3 ? "ru" : i % 10 === 7 ? "en" : "de",
        isB2C: true,
        source,
        sourceRef: source === "PARTNER" ? "Partner Muster GmbH" : source === "EXCEL_IMPORT" ? "leads_2026-11.xlsx" : null,
        ownerId: agents[i % agents.length].id,
        phones: { create: [{ e164: normalizePhone(raw)!, raw, label: i % 2 === 0 ? "mobil" : "privat", isPrimary: true }] },
      },
      include: { phones: true },
    });
    // Einwilligung für Werbeanrufe: 70 % ja (UWG §7), 30 % ohne → dürfen nicht angerufen werden
    if (i % 10 < 7) {
      await prisma.consent.create({
        data: {
          contactId: contact.id,
          type: "CALLS",
          status: "GRANTED",
          source: source === "WEBSITE" ? "Webformular (Double-Opt-In)" : source === "PARTNER" ? "Partner-Einwilligung" : "Telefonisch bestätigt",
          proof: `DOI-${1000 + i}`,
          grantedAt: new Date(Date.now() - (30 + i) * 24 * HOUR),
        },
      });
    }
    contacts.push(contact);
  }

  // ── Statusverlauf: letzte 7 Tage je Agent 08:00–12:00 verfügbar, 12:00–12:30 Pause, 12:30–16:30 verfügbar ──
  const today = berlinToday();
  for (const [ai, a] of agents.entries()) {
    for (let d = 7; d >= 1; d--) {
      const day = new Date(berlinMidnight(today).getTime() - d * 24 * HOUR);
      const at = (h: number) => new Date(day.getTime() + h * HOUR);
      await prisma.agentStatusLog.createMany({
        data: [
          { userId: a.id, status: "AVAILABLE", startedAt: at(8), endedAt: at(12) },
          { userId: a.id, status: "PAUSE", startedAt: at(12), endedAt: at(12.5) },
          { userId: a.id, status: "AVAILABLE", startedAt: at(12.5), endedAt: at(16.5) },
          { userId: a.id, status: "OFFLINE", startedAt: at(16.5), endedAt: d === 1 ? new Date(Date.now() - (ai + 1) * 600_000) : at(32) },
        ],
      });
    }
    // aktueller Status seit (ai+1)·10 min
    const since = new Date(Date.now() - (ai + 1) * 600_000);
    await prisma.agentStatusLog.create({ data: { userId: a.id, status: a.status, startedAt: since } });
    await prisma.user.update({ where: { id: a.id }, data: { statusSince: since } });
  }

  // ── Sperrliste: 3 Nummern ──
  for (const c of contacts.slice(0, 3)) {
    await prisma.doNotCall.create({ data: { e164: c.phones[0].e164, reason: "Wunsch des Kunden", createdBy: supervisor.id } });
  }

  // ── Skript + Kampagne ──
  const script = await prisma.script.create({
    data: {
      name: "Winterpaket Vitamine 2026",
      locale: "de",
      content: {
        steps: [
          { id: "intro", text: "Guten Tag, hier ist {agent} von Autobot. Spreche ich mit {contact}?" },
          { id: "recording", text: "Darf ich das Gespräch zu Qualitätszwecken aufzeichnen?" },
          { id: "need", text: "Sie hatten sich für unsere Nahrungsergänzungsmittel interessiert. Welche Produkte nehmen Sie aktuell?" },
          { id: "offer", text: "Im Winterpaket bekommen Sie Vitamin D3 + K2 und Vitamin C Depot zusammen mit 5 % Rabatt." },
          { id: "close", text: "Darf ich Ihnen das Angebot per E-Mail schicken?" },
        ],
        objections: [
          { q: "Keine Zeit", a: "Verstehe. Wann darf ich Sie zurückrufen?" },
          { q: "Zu teuer", a: "Im 3er-Pack sparen Sie zusätzlich — soll ich Ihnen das ausrechnen?" },
          { q: "Hilft das gegen Erkältung?", a: "Dazu darf ich keine Heilversprechen machen. Vitamin C trägt zu einer normalen Funktion des Immunsystems bei." },
        ],
      },
    },
  });
  const campaign = await prisma.campaign.create({
    data: {
      name: "Winterpaket Vitamine 2026",
      goal: "Interessenten das Winterpaket Vitamine anbieten. (Demo: Zeitfenster rund um die Uhr, damit jederzeit getestet werden kann.)",
      status: "ACTIVE",
      scriptId: script.id,
      maxAttempts: 3,
      retryIntervalMin: 240,
      callWindowStart: "00:00",
      callWindowEnd: "23:59",
      callDays: [1, 2, 3, 4, 5, 6, 7],
    },
  });
  for (const c of contacts.slice(0, 30)) {
    await prisma.campaignEntry.create({ data: { campaignId: campaign.id, contactId: c.id } });
  }

  // ── „Anruf gestartet“ im Kundenverlauf (Gespräche selbst laufen im Zoiper, das CRM erfasst sie nicht) ──
  for (let i = 0; i < 40; i++) {
    const contact = contacts[i % contacts.length];
    await prisma.activity.create({
      data: {
        contactId: contact.id,
        userId: contact.ownerId ?? agents[i % agents.length].id,
        type: "CALL_STARTED",
        data: { e164: contact.phones[0].e164, campaignId: null },
        createdAt: new Date(Date.now() - (i + 1) * 2 * HOUR),
      },
    });
  }

  // ── Tickets (alle Kanäle, alle Prioritäten) ──
  const subjects = [
    "Rechnung doppelt abgebucht",
    "Login funktioniert nicht",
    "Adresse ändern",
    "Vertrag kündigen",
    "Frage zum Tarif",
    "App stürzt beim Start ab",
    "Lieferung nicht angekommen",
    "Wunsch: Rechnung als PDF per E-Mail",
  ];
  const priorities: Priority[] = ["P1", "P2", "P3", "P4"];
  const statuses: TicketStatus[] = ["NEW", "OPEN", "PENDING", "ESCALATED", "RESOLVED", "CLOSED"];
  const channels: Channel[] = ["PHONE", "EMAIL", "WHATSAPP", "WEBFORM"];
  for (let i = 0; i < 20; i++) {
    const priority = priorities[i % 4];
    const status = statuses[i % statuses.length];
    const createdAt = new Date(Date.now() - (i * 9 + 1) * HOUR);
    const ticket = await prisma.ticket.create({
      data: {
        subject: subjects[i % subjects.length],
        category: ["BILLING", "TECHNICAL", "CONTRACT", "DELIVERY", "GENERAL"][i % 5],
        channel: channels[i % channels.length],
        priority,
        status,
        createdAt,
        slaDueAt: slaDueAt(priority, createdAt),
        resolvedAt: status === "RESOLVED" || status === "CLOSED" ? new Date(createdAt.getTime() + 2 * HOUR) : null,
        contactId: contacts[(i * 3) % contacts.length].id,
        assigneeId: agents[i % agents.length].id,
      },
    });
    await prisma.ticketEvent.create({ data: { ticketId: ticket.id, userId: agents[i % agents.length].id, type: "created", createdAt } });
    if (status === "RESOLVED" || status === "CLOSED") {
      await prisma.ticketEvent.create({
        data: { ticketId: ticket.id, userId: agents[i % agents.length].id, type: "comment", data: { text: "Kunde informiert, Problem behoben." }, createdAt: new Date(createdAt.getTime() + HOUR) },
      });
      await prisma.ticketEvent.create({
        data: { ticketId: ticket.id, userId: agents[i % agents.length].id, type: "status_changed", data: { from: "OPEN", to: status }, createdAt: new Date(createdAt.getTime() + 2 * HOUR) },
      });
    }
  }

  // ── Rückrufe / Aufgaben ──
  for (let i = 0; i < 10; i++) {
    const c = contacts[10 + i];
    await prisma.task.create({
      data: {
        type: "CALLBACK",
        title: `Rückruf ${c.firstName} ${c.lastName}`,
        dueAt: new Date(Date.now() + (i - 3) * 3 * HOUR),
        contactId: c.id,
        assigneeId: agents[i % agents.length].id,
        createdById: supervisor.id,
      },
    });
  }

  // ── Deals ──
  const stages = ["NEW", "CONTACTED", "QUALIFIED", "OFFER", "WON", "LOST"] as const;
  for (let i = 0; i < 12; i++) {
    await prisma.deal.create({
      data: {
        title: `Winterpaket – ${contacts[i + 5].lastName}`,
        stage: stages[i % stages.length],
        amount: 240 + i * 30,
        probability: [10, 25, 50, 75, 100, 0][i % 6],
        contactId: contacts[i + 5].id,
        ownerId: agents[i % agents.length].id,
        campaignId: campaign.id,
      },
    });
  }

  // ── Wissensdatenbank ──
  await prisma.kbArticle.createMany({
    data: [
      { title: "Пароль: сброс (RU)", problem: "Клиент не может войти", cause: "Забыл пароль", solution: "Отправить ссылку «Забыли пароль?», попросить проверить папку «Спам».", tags: ["login"], locale: "ru" },
      { title: "Passwort zurücksetzen", problem: "Kunde kann sich nicht anmelden", cause: "Passwort vergessen", solution: "Link „Passwort vergessen“ senden, Spam-Ordner prüfen lassen.", tags: ["login", "konto"], locale: "de" },
      { title: "Doppelte Abbuchung", problem: "Betrag zweimal abgebucht", cause: "Zahlung wiederholt ausgelöst", solution: "Transaktions-IDs prüfen, Erstattung über Buchhaltung anstoßen (P1).", tags: ["abrechnung"], locale: "de" },
    ],
  });

  // Demo-Lead-Status direkt setzen (früher aus Demo-Anrufen abgeleitet; das CRM erfasst keine Anrufe mehr)
  const demoStatuses = ["NO_ANSWER", "MEETING_SCHEDULED", "INTERESTED", "NOT_INTERESTED", "NO_ANSWER", "MEETING_SCHEDULED", "WON", "INTERESTED"] as const;
  for (const [i, c] of contacts.entries()) {
    const at = new Date(Date.now() - (i + 1) * 2 * HOUR);
    await prisma.contact.update({ where: { id: c.id }, data: { leadStatus: demoStatuses[i % demoStatuses.length], leadStatusAt: at, lastContactAt: at } });
  }
  // Deals und Sperrliste (wie die Migration für Bestandsdaten)
  for (const stmt of LEAD_BACKFILL_SQL.split(";").map((x) => x.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(stmt);
  // Demo-„Bestellungen“ gelten als bereits zugestellt (ohne bestätigte Rechnung erscheinen sie nicht im Reiter „Versand“)
  await prisma.contact.updateMany({ where: { leadStatus: "WON" }, data: { orderStage: "DELIVERED" } });

  // ── 60 frische Leads ohne Anruf (Excel-Import), gleichmäßig auf Agenten verteilt ──
  const companies = ["TechCorp GmbH", "Muster Bau AG", "Elbe Handel KG", "Sachsen Logistik", "Nordlicht Energie", null];
  for (let i = 0; i < 60; i++) {
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const raw = `0170 ${String(3000000 + i * 97).padStart(7, "0")}`;
    const company = companies[i % companies.length];
    await prisma.contact.create({
      data: {
        firstName,
        lastName,
        email: faker.internet.email({ firstName, lastName, provider: "example.de" }).toLowerCase(),
        source: "EXCEL_IMPORT",
        sourceRef: "leads_2026-11.xlsx",
        owner: { connect: { id: agents[i % agents.length].id } },
        company: company ? { create: { name: company } } : undefined,
        phones: { create: [{ e164: normalizePhone(raw)!, raw, isPrimary: true }] },
        consents: i % 5 !== 4 ? { create: [{ type: "CALLS", status: "GRANTED", source: "Webformular (Double-Opt-In)", proof: `DOI-N${i}`, grantedAt: new Date(Date.now() - 10 * 24 * HOUR) }] } : undefined,
      },
    });
  }
  // Rückruf-Erinnerungen nur für Leads im Status „Termin“ (gleiche Regel wie im Betrieb)
  await prisma.$executeRawUnsafe(`UPDATE "Task" t SET status = 'DONE', "doneAt" = NOW() FROM "Contact" c WHERE t."contactId" = c.id AND t.type = 'CALLBACK' AND t.status = 'OPEN' AND c."leadStatus" <> 'MEETING_SCHEDULED'`);

  // einige Leads haben bereits eine E-Mail bekommen
  const inProgress = await prisma.contact.findMany({ where: { leadStatus: "INTERESTED" }, take: 4, select: { id: true } });
  await prisma.contact.updateMany({ where: { id: { in: inProgress.map((c) => c.id) } }, data: { leadStatus: "EMAIL_SENT", leadStatusAt: new Date(), lastContactAt: new Date() } });

  // ── Produktkatalog, Adressen, Bestellungen, Lead-Felder, Kundenhistorie ──
  // Nahrungsergänzungsmittel (gleiche Artikelnummern wie in der Migration), Bruttopreise, USt. 7 %
  const supplier = await prisma.supplier.create({ data: { name: "VitalPlus Großhandel GmbH", contactName: "Frau Berger", email: "bestellung@vitalplus.example", phone: "+49 30 1234567" } });
  const products = [];
  for (const [sku, name, price] of [
    ["NEM-001", "Vitamin D3 + K2 Tropfen 50 ml", 24.9],
    ["NEM-002", "Omega-3 Fischöl 120 Kapseln", 29.9],
    ["NEM-003", "Magnesium 400 mg 120 Kapseln", 19.9],
    ["NEM-004", "Vitamin C 1000 mg Depot 100 Tabletten", 17.9],
    ["NEM-005", "Zink + Selen 90 Tabletten", 14.9],
    ["NEM-006", "Kollagen-Pulver 300 g", 39.9],
    ["NEM-007", "Probiotika-Komplex 60 Kapseln", 34.9],
    ["NEM-008", "Eisen + Vitamin C 60 Kapseln", 16.9],
    ["NEM-009", "Vitamin B12 1000 µg 60 Lutschtabletten", 15.9],
    ["NEM-010", "Multivitamin Komplett 120 Tabletten", 27.9],
  ] as const) {
    products.push(await prisma.product.create({ data: { sku, name, price, vatRate: 7, supplierId: supplier.id } }));
  }
  const cities = [["01067", "Dresden"], ["04109", "Leipzig"], ["09111", "Chemnitz"], ["10115", "Berlin"], ["80331", "München"]] as const;
  const allContacts = await prisma.contact.findMany({ orderBy: { createdAt: "asc" }, include: { phones: true } });
  const orderStatuses = ["PAID", "SHIPPED", "DELIVERED", "OVERDUE", "NEW", "CANCELLED"] as const;
  const payments = ["INVOICE", "SEPA", "CARD", "PAYPAL", "PREPAYMENT"] as const;
  const comments = ["Will Angebot per E-Mail", "Nimmt schon Vitamin D, interessiert an Omega-3", "Bitte nachmittags anrufen", "Möchte 3er-Pack mit Rabatt", null, null];
  let orderNo = 10001;
  for (const [i, c] of allContacts.entries()) {
    const [zip, city] = cities[i % cities.length];
    const product = i % 4 === 3 ? null : products[i % products.length];
    await prisma.contact.update({
      where: { id: c.id },
      data: {
        street: `${faker.location.street()} ${1 + (i % 40)}`,
        zip,
        city,
        country: "DE",
        whatsapp: i % 3 === 0 ? c.phones[0]?.e164 : null,
        productId: product?.id ?? null,
        discountPct: product && i % 2 === 0 ? 1 + (i % 5) : null,
        productQty: product ? 1 + (i % 3) : 1,
        leadComment: comments[i % comments.length],
        leadCommentAt: comments[i % comments.length] ? new Date(Date.now() - (i % 7) * 26 * HOUR) : null,
        leadCommentById: comments[i % comments.length] ? agents[i % agents.length].id : null,
      },
    });
    // Angebot: Position 1 = Produkt oben (gespiegelt), jeder 5. Lead hat eine zweite Position
    if (product?.price) {
      await prisma.offerItem.create({
        data: { contactId: c.id, productId: product.id, productName: product.name, unitPrice: product.price, vatRate: product.vatRate, quantity: 1 + (i % 3), discountPct: i % 2 === 0 ? 1 + (i % 5) : null, position: 1 },
      });
      const extra = products[(i + 3) % products.length];
      if (i % 5 === 0 && extra.price && extra.id !== product.id) {
        await prisma.offerItem.create({ data: { contactId: c.id, productId: extra.id, productName: extra.name, unitPrice: extra.price, vatRate: extra.vatRate, quantity: 1, position: 2 } });
      }
    }
    // Bestandskunden (die ersten 50) haben 0–3 Bestellungen
    if (i < 50) {
      for (let k = 0; k < i % 4; k++) {
        const p = products[(i + k) % products.length];
        const discount = k % 2 ? 1 + ((i + k) % 5) : null;
        const qty = 1 + ((i + k) % 3); // 1–3 Packungen
        const amount = Number(p.price) * qty * (1 - (discount ?? 0) / 100);
        await prisma.order.create({
          data: {
            number: `B-${orderNo++}`,
            orderedAt: new Date(Date.now() - (30 + i * 3 + k * 40) * 24 * HOUR),
            contactId: c.id,
            productId: p.id,
            productName: p.name,
            quantity: qty,
            unitPrice: p.price,
            amount: Math.round(amount * 100) / 100,
            discountPct: discount,
            status: orderStatuses[(i + k) % orderStatuses.length],
            paymentMethod: payments[(i + k) % payments.length],
          },
        });
      }
    }
    // Kundenhistorie (Beispiele)
    if (i % 6 === 0) {
      const agent = agents[i % agents.length];
      await prisma.activity.createMany({
        data: [
          { contactId: c.id, userId: agent.id, type: "COMMENT", body: "Kunde möchte Unterlagen per Post", createdAt: new Date(Date.now() - 50 * HOUR) },
          { contactId: c.id, userId: agent.id, type: "EMAIL", delivery: "CONFIRMED_BY_AGENT", provider: "manual-mailto", subject: "Ihr Angebot", body: "Guten Tag, anbei Ihr Angebot …", createdAt: new Date(Date.now() - 30 * HOUR) },
          { contactId: c.id, userId: agent.id, type: "STATUS_CHANGE", data: { from: "NEW", to: "INTERESTED" }, createdAt: new Date(Date.now() - 29 * HOUR) },
        ],
      });
    }
  }
  await prisma.$executeRawUnsafe(`UPDATE "Contact" SET "lastActionAt" = GREATEST("lastContactAt", "leadStatusAt", (SELECT MAX("createdAt") FROM "Activity" a WHERE a."contactId" = "Contact".id))`);

  console.log(`Seed fertig: ${agents.length} Agenten, 1 Supervisor, 1 Admin, ${contacts.length + 60} Kontakte, 1 Kampagne, 20 Tickets. Passwort: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
