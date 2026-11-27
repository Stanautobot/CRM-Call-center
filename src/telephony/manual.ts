import type { TelephonyProvider } from "./provider";

/**
 * Stufe 0: Die Nummer wird als Link geöffnet; das Betriebssystem gibt ihn an das zuständige Programm (Zoiper),
 * das über Fonial wählt. Link-Art je Agent einstellbar („Mein Konto“), weil tel: oft von Skype/Teams belegt ist.
 */
export const manualProvider: TelephonyProvider = {
  id: "manual",
  dialLink(e164, scheme = "TEL") {
    if (!/^\+[1-9]\d{6,14}$/.test(e164)) return null;
    const prefix = { TEL: "tel:", SIP: "sip:", CALLTO: "callto:" }[scheme];
    return `${prefix}${e164}`;
  },
};
