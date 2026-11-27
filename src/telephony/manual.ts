import type { TelephonyProvider } from "./provider";

/**
 * Stufe 0: Nummer wird als tel:-Link geöffnet. Zoiper ist im Betriebssystem als
 * Standard-App für tel:-Links eingetragen (Anleitung: README) und wählt über Fonial.
 */
export const manualProvider: TelephonyProvider = {
  id: "manual",
  dialLink(e164) {
    if (!/^\+[1-9]\d{6,14}$/.test(e164)) return null;
    return `tel:${e164}`;
  },
};
