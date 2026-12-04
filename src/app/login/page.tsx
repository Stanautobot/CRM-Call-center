import { getDictionary } from "@/i18n";
import { Card } from "@/components/ui/card";
import { LanguageSwitcher } from "@/components/language-switcher";
import { LoginForm } from "./login-form";

const DEMO = ["agent1@demo.local", "supervisor@demo.local", "admin@demo.local"];

export default async function LoginPage() {
  const { locale, t } = await getDictionary();
  // Demo-Zugänge nur zeigen, wo das Demo-Passwort überhaupt erlaubt ist (lokal/Tests)
  const showDemo = process.env.ALLOW_DEMO_PASSWORD === "1" && (process.env.NODE_ENV !== "production" || process.env.SHOW_DEMO_LOGINS === "1");
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f4ef] p-4">
      <div className="w-full max-w-sm space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">{t.app.name}</h1>
          <LanguageSwitcher current={locale} label={t.common.language} />
        </div>
        <Card>
          <h2 className="mb-4 text-lg font-medium">{t.login.title}</h2>
          <LoginForm labels={t.login} />
        </Card>
        {showDemo && (
          <Card className="text-sm text-stone-600">
            <p className="mb-1 font-medium">{t.login.demoHint}</p>
            <ul className="font-mono text-xs">
              {DEMO.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
