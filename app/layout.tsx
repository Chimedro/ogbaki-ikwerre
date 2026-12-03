import { Suspense } from "react";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import CallProvider from "@/components/calls/CallProvider";
import { getSiteUrl } from "@/lib/siteUrl";

export const viewport: Viewport = {
  themeColor: "#111827",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  applicationName: "Ogbaki-Ikwerre",
  title: {
    default: "Ogbaki-Ikwerre | Digital Homeland of the Iwhuruohna People",
    template: "%s | Ogbaki-Ikwerre",
  },
  description:
    "Discover your Ikwerre roots, trace family lineage, preserve oral and video history in the Living Museum, learn the language, and connect across homeland and diaspora.",
  appleWebApp: {
    capable: true,
    title: "Ogbaki",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    type: "website",
    siteName: "Ogbaki-Ikwerre",
    title: "Ogbaki-Ikwerre | Digital Homeland of Iwhuruohna",
    description:
      "Know Your Roots. Preserve Your History. Connect with Iwhuruohna communities at home and in the diaspora.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ogbaki-Ikwerre | Digital Homeland of Iwhuruohna",
    description:
      "Lineage mapping, Living Museum archives, Language House, and community governance for Iwhuruohna.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen flex flex-col">
        <CallProvider>
          <Suspense
            fallback={
              <div className="bg-gray-900 border-b border-gray-800 sticky top-0 z-50 h-16" />
            }
          >
            <Navbar />
          </Suspense>
          <main className="flex-1">{children}</main>
          <Suspense fallback={null}>
            <Footer />
          </Suspense>
        </CallProvider>
      </body>
    </html>
  );
}
