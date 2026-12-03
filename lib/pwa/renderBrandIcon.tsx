import { ImageResponse } from "next/og";

export function renderBrandIconResponse(px: number, rounded = false) {
  const ringSize = Math.round(px * 0.66);
  const ringStroke = Math.max(4, Math.round(px * 0.055));
  const coreSize = Math.round(px * 0.38);
  const fontSize = Math.round(px * 0.25);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#111827",
          borderRadius: rounded ? Math.round(px * 0.2) : 0,
        }}
      >
        <div
          style={{
            width: ringSize,
            height: ringSize,
            borderRadius: "9999px",
            border: `${ringStroke}px solid #f59e0b`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: coreSize,
              height: coreSize,
              borderRadius: "9999px",
              background: "#2563eb",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#ffffff",
              fontSize,
              fontWeight: 800,
              lineHeight: 1,
            }}
          >
            O
          </div>
        </div>
      </div>
    ),
    {
      width: px,
      height: px,
    }
  );
}
