import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "MegaBrain: stop paying twice for the same answer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Imagem mostrada quando alguém partilha o link. */
export default async function Image() {
  const file = await readFile(join(process.cwd(), "app/og-mark.png"), "base64");
  const logo = `data:image/png;base64,${file}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#ff6a26", color: "#140d08" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 48, fontWeight: 700 }}>
          <img src={logo} width={112} height={112} alt="" style={{ borderRadius: 25 }} />
          MegaBrain
        </div>
        <div style={{ display: "flex", fontSize: 108, lineHeight: 1, letterSpacing: -4, maxWidth: 1000 }}>Stop paying twice for the same answer</div>
      </div>
    ),
    size,
  );
}
