import type { Metadata, Viewport } from "next";
import { League_Spartan, Montserrat } from "next/font/google";
import "./globals.css";
import { cookies } from 'next/headers';

const spartan = League_Spartan({
  variable: "--font-spartan",
  subsets: ["latin", "latin-ext"],
  weight: ["700", "800"],
  display: "swap",
});

// Montserrat covers Cyrillic and Kazakh letters (Ә Ғ Қ Ң Ө Ұ Ү Һ І) — it is also the
// heading fallback for glyphs League Spartan does not have.
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const appUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: "QAUYM — Study Pod", template: "%s · QAUYM" },
  description:
    "QAUYM — совместная подготовка к экзаменам в Study Pod с поддержкой ментора.",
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
  themeColor: "#245945",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const language=(await cookies()).get('kaum_language')?.value;
  return (
    <html lang={language==='en'?'en':language==='kz'?'kk':'ru'} className={`${spartan.variable} ${montserrat.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
