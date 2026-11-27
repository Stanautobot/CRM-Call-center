import type { TelephonyProvider } from "./provider";
import { buildDialLink } from "./dial";

/**
 * Stufe 0: Die Nummer wird als Link geöffnet; das Betriebssystem gibt ihn an das zuständige Programm (Zoiper),
 * das über Fonial wählt. Link-Art, Nummernformat und SIP-Server je Agent einstellbar („Mein Konto“),
 * weil Softphones unterschiedliche Formate verstehen und tel: oft von Skype/Teams belegt ist.
 */
export const manualProvider: TelephonyProvider = {
  id: "manual",
  dialLink: (e164, prefs) => buildDialLink(e164, prefs),
};
