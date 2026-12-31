import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Alpha Tracker",
    short_name: "Alpha",
    description: "Your portfolio, and whether you're actually beating the market.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#0a0d16",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
