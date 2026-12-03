import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ogbaki-Ikwerre | Digital Homeland of Iwhuruohna",
    short_name: "Ogbaki",
    description:
      "Discover your Ikwerre roots, trace family lineage, preserve oral and video history in the Living Museum, learn the language, and connect across homeland and diaspora.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#111827",
    theme_color: "#111827",
    categories: ["social", "education", "culture"],
    icons: [
      {
        src: "/pwa-icon/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
    shortcuts: [
      {
        name: "Find My Roots",
        short_name: "Roots",
        description: "Trace your Ikwerre village, clan, and lineage",
        url: "/roots",
      },
      {
        name: "Ogbaki Messages",
        short_name: "Messages",
        description: "Direct chats and organization group rooms",
        url: "/messages",
      },
      {
        name: "Living Museum",
        short_name: "Museum",
        description: "Explore archived artifacts, photos, and videos",
        url: "/museum",
      },
      {
        name: "Language House",
        short_name: "Language",
        description: "Learn and record Ikwerre words and phrases",
        url: "/language",
      },
    ],
  };
}
