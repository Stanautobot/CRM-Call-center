import { cookies } from "next/headers";
import { de, type Dictionary } from "./de";
import { ru } from "./ru";
import { en } from "./en";

export const locales = ["de", "ru", "en"] as const;
export type AppLocale = (typeof locales)[number];
export const defaultLocale: AppLocale = "de";
export const LOCALE_COOKIE = "locale";

const dictionaries: Record<AppLocale, Dictionary> = { de, ru, en };

export function isLocale(v: unknown): v is AppLocale {
  return typeof v === "string" && (locales as readonly string[]).includes(v);
}

export function getDictionaryFor(locale: AppLocale): Dictionary {
  return dictionaries[locale];
}

export async function getLocale(): Promise<AppLocale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : defaultLocale;
}

export async function getDictionary() {
  const locale = await getLocale();
  return { locale, t: dictionaries[locale] };
}

/** Ersetzt {platzhalter} im Text. */
export function fmt(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}
