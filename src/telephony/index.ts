import type { TelephonyProvider } from "./provider";
import { manualProvider } from "./manual";

/** Aktiver Anbieter. Später per Konfiguration umschaltbar (fonial-csv, fonial-api …). */
export function getTelephony(): TelephonyProvider {
  return manualProvider;
}

export type { TelephonyProvider, CallEvent } from "./provider";
