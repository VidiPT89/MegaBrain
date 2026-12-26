import { ImageResponse } from "next/og";

export const alt = "MegaBrain: stop paying twice for the same answer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Imagem mostrada quando alguém partilha o link. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#ff6a26", color: "#140d08" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 48, fontWeight: 700 }}>
          <svg width="96" height="76" viewBox="90 130 332 262" fill="#140d08" stroke="#140d08" strokeWidth="11">
            <path d="M256 165 170 235 115 320M256 165l86 70 55 85M170 235l86 65 86-65" fill="none" />
            <circle cx="256" cy="165" r="25" />
            <circle cx="170" cy="235" r="20" />
            <circle cx="342" cy="235" r="20" />
            <circle cx="256" cy="300" r="22" />
            <circle cx="115" cy="320" r="13" />
            <circle cx="397" cy="320" r="13" />
            <circle cx="256" cy="370" r="15" />
          </svg>
          MegaBrain
        </div>
        <div style={{ display: "flex", fontSize: 108, lineHeight: 1, letterSpacing: -4, maxWidth: 1000 }}>Stop paying twice for the same answer</div>
      </div>
    ),
    size,
  );
}
