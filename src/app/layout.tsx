import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "SEN Collecte", description: "Collecter, géolocaliser, contrôler et valoriser les données",
  manifest: "/manifest.webmanifest", icons: { icon: "/logo.svg", apple: "/icon-192.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#064430" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="fr"><body>{children}</body></html>;
}
