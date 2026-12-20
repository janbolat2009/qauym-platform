import type { Metadata, Viewport } from "next";
import { Onest, Montserrat } from "next/font/google";
import "./globals.css";
import { cookies } from 'next/headers';

// Headings: Onest — a Cyrillic-first grotesque; cyrillic-ext carries the Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І.
const onest = Onest({
  variable: "--font-onest",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  display: "swap", // variable font: weights 100–900, headings use 650
});

// Body: Montserrat (kept from the brand), with Cyrillic and Kazakh coverage.
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const language=(await cookies()).get('kaum_language')?.value;
  return (
    <html lang={language==='en'?'en':language==='kz'?'kk':'ru'} className={`${onest.variable} ${montserrat.variable} h-full`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
