import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { profile } from "@/data/profile";

export const alt = `${profile.displayName} — ${profile.role}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** JPEG copies of the photo and JR logo (Satori can't decode WebP). */
async function dataUri(file: string) {
  const buf = await readFile(join(process.cwd(), "app/og", file));
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

/** Social preview card generated at build time: text + photo on the left, JR logo on the right. */
export default async function OpengraphImage() {
  const [photo, logo] = await Promise.all([dataUri("me.jpg"), dataUri("logo-jr.jpg")]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: 72,
          color: "#f3eadf",
          backgroundColor: "#0b0a09",
          backgroundImage:
            "radial-gradient(ellipse at 50% 120%, #9b5de5 0%, #3b1a6e 35%, transparent 70%), linear-gradient(to right, rgba(155,93,229,.18) 2px, transparent 2px), linear-gradient(to bottom, rgba(155,93,229,.18) 2px, transparent 2px)",
          backgroundSize: "100% 100%, 48px 48px, 48px 48px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", maxWidth: 720 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <img
              src={photo}
              width={112}
              height={112}
              alt=""
              style={{ borderRadius: 999, border: "4px solid #c06dff" }}
            />
            <div style={{ display: "flex", fontSize: 26, letterSpacing: 4, color: "#c4a1ff", textTransform: "uppercase" }}>
              {profile.city} · Portfolio
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 104, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>{profile.displayName}</div>
            <div style={{ fontSize: 42, marginTop: 16, color: "#c06dff" }}>{profile.role}</div>
            <div style={{ fontSize: 28, marginTop: 20, color: "#a39a90" }}>{profile.tagline}</div>
          </div>
        </div>
        <img
          src={logo}
          width={320}
          height={400}
          alt=""
          style={{ borderRadius: 32, border: "2px solid rgba(192,109,255,.5)", boxShadow: "0 0 80px rgba(155,93,229,.55)" }}
        />
      </div>
    ),
    size,
  );
}
