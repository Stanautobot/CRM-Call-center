import { setLocale } from "@/app/actions";
import { locales, type AppLocale } from "@/i18n";
import { cn } from "@/lib/cn";

export function LanguageSwitcher({ current, label }: { current: AppLocale; label: string }) {
  return (
    <form action={setLocale} className="flex items-center gap-1" aria-label={label}>
      {locales.map((l) => (
        <button
          key={l}
          name="locale"
          value={l}
          className={cn(
            "rounded px-2 py-1 text-xs font-semibold uppercase",
            l === current ? "bg-stone-900 text-white" : "text-stone-500 hover:bg-stone-100",
          )}
          aria-pressed={l === current}
        >
          {l}
        </button>
      ))}
    </form>
  );
}
