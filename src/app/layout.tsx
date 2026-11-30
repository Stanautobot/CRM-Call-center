import type { Metadata } from "next";
import { getLocale } from "@/i18n";
import "./globals.css";

export const metadata: Metadata = { title: "Call-Center CRM" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className="antialiased text-stone-900">{children}</body>
    </html>
  );
}
