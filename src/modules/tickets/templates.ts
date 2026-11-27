import type { Locale } from "@prisma/client";
import { EMAIL_TEMPLATES, type EmailTemplateKey } from "@/config/tickets";

export function renderTemplate(
  key: EmailTemplateKey,
  locale: Locale,
  vars: { name: string; number: number; subject: string; agent: string },
) {
  const tpl = EMAIL_TEMPLATES[locale][key];
  const fill = (s: string) => s.replace(/\{(name|number|subject|agent)\}/g, (_, k: keyof typeof vars) => String(vars[k]));
  return { subject: fill(tpl.subject), body: fill(tpl.body) };
}

export function mailtoLink(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
