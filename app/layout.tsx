import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./release-2026-09-04.css";
import "./booking.css";
import "./overlays.css";
import "./search-improvements.css";
import "./close-controls.css";
import "./service-banners.css";
import "./page-spacing.css";
import "./mobile-safe-area.css";
import "./new-year.css";
import { Suspense } from "react";
import { BookingLauncher } from "./components/BookingLauncher";
import { VisitCounter } from "./components/VisitCounter";
import { GlobalCalculator } from "./components/GlobalCalculator";
import { SiteSettingsProvider } from "./components/SiteSettingsProvider";
import { getSiteSettings } from "./api/settings/settingsStore";
import { listPublicDoctors } from "./api/doctors/publicDoctors";
import { getPublicDoctorCategories } from "@/lib/publicDoctorSpecialties";
import { PublicDoctorSpecialtiesProvider } from "./components/PublicDoctorSpecialtiesProvider";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ||
    requestHeaders.get("host") ||
    "localhost:3000";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;
  const title = "Здорова Родина — медичний центр";
  const description =
    "Сучасна діагностика, власна лабораторія та досвідчені лікарі для всієї родини.";

  return {
    title,
    description,
    icons: {
      icon: [
        { url: "/favicon.ico", type: "image/x-icon", sizes: "16x16 32x32 48x48" },
        { url: "/favicon-96x96.png", type: "image/png", sizes: "96x96" },
        {
          url: "/favicon.svg",
          type: "image/svg+xml",
          sizes: "any",
        },
      ],
      shortcut: "/favicon.ico",
      apple: { url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" },
    },
    openGraph: {
      title,
      description,
      type: "website",
      images: [
        {
          url: `${origin}/og-center-v2.jpg`,
          type: "image/jpeg",
          width: 1200,
          height: 630,
          alt: "Медичний центр «Здорова Родина» — фасад і головний вхід",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{
        url: `${origin}/og-center-v2.jpg`,
        alt: "Медичний центр «Здорова Родина» — фасад і головний вхід",
      }],
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [settings, requestHeaders, doctors] = await Promise.all([getSiteSettings(), headers(), listPublicDoctors()]);
  const doctorCategories = getPublicDoctorCategories(doctors);
  const analyticsEnabled = requestHeaders.get("x-public-analytics") === "1";

  return (
    <html lang="uk">
      <head>
        {analyticsEnabled && (
          // Keep the supplied bootstrap in the initial head, before hydration.
          // eslint-disable-next-line @next/next/next-script-for-ga
          <script
            id="google-tag-manager"
            dangerouslySetInnerHTML={{
              __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-KB6VQTKM');`,
            }}
          />
        )}
      </head>
      <body>
        {analyticsEnabled && process.env.DATABASE_URL && <VisitCounter />}
        {analyticsEnabled && (
          <noscript>
            <iframe
              src="https://www.googletagmanager.com/ns.html?id=GTM-KB6VQTKM"
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
              title="Google Tag Manager"
            />
          </noscript>
        )}
        <SiteSettingsProvider settings={settings}>
          <PublicDoctorSpecialtiesProvider categories={doctorCategories}>
            {children}
            <Suspense fallback={null}><BookingLauncher /><GlobalCalculator /></Suspense>
          </PublicDoctorSpecialtiesProvider>
        </SiteSettingsProvider>
      </body>
    </html>
  );
}
