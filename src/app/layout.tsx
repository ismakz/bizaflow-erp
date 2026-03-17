import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/lib/i18n-context";
import { AuthProvider } from "@/lib/auth-context";
import ThemeLoader from "@/components/ThemeLoader";
import OfflineStatus from "@/components/dashboard/OfflineStatus";

import { ThemeProvider } from "@/lib/theme-context";

export const metadata: Metadata = {
  title: "BIZAFLOW - Mini-ERP Scalable pour PME Africaines",
  description: "Plateforme régionale de gestion pour les PME en Afrique centrale.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-192x192.png",
    apple: "/logo-final.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BIZAFLOW",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body
        className="antialiased"
      >
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <ThemeLoader />
              <OfflineStatus />
              {children}
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
