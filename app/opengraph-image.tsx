import { ImageResponse } from "next/og";

export const alt =
  "Ogbaki-Ikwerre — Digital Homeland & Living Cultural Archive of Iwhuruohna";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "linear-gradient(135deg, #111827 0%, #1e293b 55%, #451a03 100%)",
          color: "#ffffff",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "12px",
              background: "#2563eb",
              border: "3px solid #f59e0b",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 900,
            }}
          >
            O
          </div>
          <span
            style={{
              fontSize: "22px",
              fontWeight: 700,
              letterSpacing: "0.18em",
              color: "#fbbf24",
              textTransform: "uppercase",
            }}
          >
            Iwhuruohna Digital Homeland
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "68px",
              fontWeight: 900,
              lineHeight: 1.08,
            }}
          >
            Ogbaki-Ikwerre
          </div>
          <div
            style={{
              fontSize: "30px",
              color: "#e2e8f0",
              maxWidth: "900px",
              lineHeight: 1.35,
            }}
          >
            Know Your Roots. Preserve Your History. Connect Across Homeland
            &amp; Diaspora.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "28px",
            fontSize: "20px",
            color: "#93c5fd",
            fontWeight: 600,
          }}
        >
          <span>Knowledge Map</span>
          <span>•</span>
          <span>Living Museum</span>
          <span>•</span>
          <span>Language House</span>
          <span>•</span>
          <span>Community Hall</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
