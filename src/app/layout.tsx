import type { Metadata, Viewport } from "next";
import { League_Spartan, Montserrat } from "next/font/google";
import "./globals.css";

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
  title: { default: "QAUYM — Study Pods для SAT, IELTS, AP и NUET", template: "%s · QAUYM" },
  description:
    "QAUYM — образовательное сообщество: подготовка к SAT, IELTS, AP и NUET в Study Pods с ментором, недельными планами, практикой и дуэлями.",
  applicationName: "QAUYM",
  openGraph: {
    type: "website",
    locale: "ru_KZ",
    siteName: "QAUYM",
    title: "QAUYM — Большие цели. Сильное окружение.",
    description: "Подготовка к SAT, IELTS, AP и NUET вместе с Pod и ментором.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#245945",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className={`${spartan.variable} ${montserrat.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
