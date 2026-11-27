import { beforeEach, describe, expect, it } from "vitest";
import { resetDb, makeContact } from "@/test/db";
import { findContactByPhone, searchContacts } from "./search";

describe("Kontaktsuche (DB)", () => {
  beforeEach(async () => {
    await resetDb();
    await makeContact("+493514000137", { firstName: "Anna", lastName: "Müller" });
    await makeContact("+491512345678", { firstName: "Boris", lastName: "Iwanow" });
  });

  it.each(["0351 4000137", "+49 351 4000137", "0049 351/4000137", "(0351) 400-0137", "+493514000137"])(
    "findet Kontakt über %s",
    async (q) => {
      const r = await searchContacts(q);
      expect(r.map((c) => c.lastName)).toEqual(["Müller"]);
    },
  );

  it("Teilnummer", async () => {
    expect((await searchContacts("0151 234")).map((c) => c.lastName)).toEqual(["Iwanow"]);
  });

  it("Name, Groß-/Kleinschreibung egal, mehrere Wörter", async () => {
    expect((await searchContacts("anna mül")).map((c) => c.lastName)).toEqual(["Müller"]);
    expect(await searchContacts("anna iwanow")).toHaveLength(0);
  });

  it("findContactByPhone für eingehende Anrufe", async () => {
    expect((await findContactByPhone("0151 2345678"))?.firstName).toBe("Boris");
    expect(await findContactByPhone("0151 9999999")).toBeNull();
  });
});
