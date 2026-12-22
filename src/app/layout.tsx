import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { UpdateNotifier } from "@/components/update-notifier";

const site = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
export const metadata: Metadata = {
  metadataBase: new URL(site),
  // aperçu cliquable quand le lien est partagé (WhatsApp, Facebook, LinkedIn…) : l'affiche s'affiche et ouvre l'application
  openGraph: { title: "SEN Collecte : collecte de données terrain", description: "Formulaires, collecte hors ligne, zones GPS, validation, analyses et exports QGIS.", url: "/", siteName: "SEN Collecte", type: "website", locale: "fr_FR", images: [{ url: "/affiche.png", width: 1620, height: 2940, alt: "Affiche SEN Collecte" }] },
  twitter: { card: "summary_large_image", images: ["/affiche.png"] },
  title: "SEN Collecte", description: "Collecter, géolocaliser, contrôler et valoriser les données",
  manifest: "/manifest.webmanifest", icons: { icon: "/logo.svg", apple: "/icon-192.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#064430" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="fr"><body>{children}<UpdateNotifier /></body></html>;
}
