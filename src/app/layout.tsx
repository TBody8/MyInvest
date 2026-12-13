import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "@/components/Providers";
import PwaRegister from "@/components/PwaRegister";
import ChartTouchDismiss from "@/components/ChartTouchDismiss";

export const metadata: Metadata = {
  title: "Mis Inversiones | Trading 212",
  description: "Dashboard personal de beneficio real y analíticas de inversiones en Trading 212",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Inversiones",
  },
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#080b11",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="dark overflow-x-clip" suppressHydrationWarning>
      <body className="min-h-screen bg-[#080b11] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200 overflow-x-clip" suppressHydrationWarning>
        <Providers>
          <PwaRegister />
          <ChartTouchDismiss />
          {children}
        </Providers>
      </body>
    </html>
  );
}
