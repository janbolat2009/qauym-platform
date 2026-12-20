import type { Metadata, Viewport } from "next";
import "@fontsource-variable/onest";
import "@fontsource-variable/montserrat";
import "./globals.css";
import { cookies } from 'next/headers';
import Script from 'next/script';

const appUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: "QAUYM", template: "%s — QAUYM" },
  description:
    "QAUYM — сообщество и рабочее пространство: программы подготовки, мероприятия и команды департаментов.",
  applicationName: "QAUYM",
  openGraph: {
    type: "website",
    locale: "ru_KZ",
    siteName: "QAUYM",
    title: "QAUYM — Большие цели. Сильное окружение.",
    description: "Подготовка к экзаменам вместе с Pod и ментором.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#12392b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Applies the saved theme before first paint so a dark cabinet never flashes white.
const THEME_BOOT = "try{if(localStorage.getItem('qauym.theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const language=(await cookies()).get('kaum_language')?.value;
  return (
    <html lang={language==='en'?'en':language==='kz'?'kk':'ru'} className="h-full" suppressHydrationWarning>
      <body className="min-h-full">
        <Script id="theme-boot" strategy="beforeInteractive">{THEME_BOOT}</Script>
        {children}
      </body>
    </html>
  );
}
