import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../shared/ui/terminal.css";
import { AppShell } from "../shared/ui/app-shell";
import { authConfiguration, localPreview } from "../shared/server/auth-config";
export const dynamic="force-dynamic";
export const metadata: Metadata = { title: "AWNexus · Entender antes de decidir", description: "Inteligencia macroeconómica visual con fuentes y fechas.", robots: {index:false,follow:false},
  applicationName: "AWNexus", appleWebApp: { capable: true, title: "AWNexus", statusBarStyle: "black-translucent" }, formatDetection: { telephone: false } };
export const viewport: Viewport = { themeColor: "#07090b", colorScheme: "dark", viewportFit: "cover" };
export default function RootLayout({children}:{children:React.ReactNode}){const config=authConfiguration();return <html lang="es"><body className="terminal-theme"><AppShell local={localPreview()} supabaseUrl={config?.url} supabaseKey={config?.key}>{children}</AppShell></body></html>;}
