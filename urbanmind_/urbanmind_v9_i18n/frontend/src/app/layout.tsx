import type { Metadata } from "next";
import "./globals.css";
import { LangProvider } from "@/lib/lang-context";

export const metadata: Metadata = {
  title: "UrbanMind — Smart City Infrastructure",
  description: "Report and track urban infrastructure issues",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body suppressHydrationWarning={true}>
        {/* LangProvider is "use client" — wraps everything so useLang() works anywhere */}
        <LangProvider>{children}</LangProvider>
      </body>
    </html>
  );
}
