import type { MetadataRoute } from "next";

// App de AWNexus en la pantalla de inicio del iPhone y de Android.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AWNexus · Radar Cazador",
    short_name: "AWNexus",
    description: "Radar macro de AWNexus: régimen, señales y alertas.",
    start_url: "/annienexus",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#07090b",
    theme_color: "#07090b",
    lang: "es",
    icons: [
      { src: "/app-icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
