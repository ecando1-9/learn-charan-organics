import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Charan Organics Academy – Learn Natural Product Making Courses";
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
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #0b261c 0%, #12382a 55%, #1d573f 100%)",
          color: "#f7f3eb",
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#86efac",
            }}
          >
            <span>learn.charanorganics.com</span>
          </div>
          <div
            style={{
              display: "flex",
              padding: "10px 22px",
              borderRadius: "9999px",
              background: "rgba(134, 239, 172, 0.16)",
              border: "1px solid rgba(134, 239, 172, 0.35)",
              color: "#dcfce7",
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            Official Academy
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "980px" }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 900,
              lineHeight: 1.05,
              letterSpacing: "-0.02em",
              color: "#ffffff",
            }}
          >
            Charan Organics Academy
          </div>
          <div
            style={{
              fontSize: 30,
              lineHeight: 1.35,
              color: "rgba(247, 243, 235, 0.88)",
            }}
          >
            Learn organic soap making, herbal shampoos, hair oils, skincare formulation &amp; natural cosmetic manufacturing online.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.16)",
            paddingTop: "28px",
            fontSize: 22,
            color: "rgba(247, 243, 235, 0.8)",
          }}
        >
          <div style={{ display: "flex", gap: "28px" }}>
            <span>Soap &amp; Shampoo Making</span>
            <span>•</span>
            <span>Telugu, Hindi &amp; English</span>
            <span>•</span>
            <span>Verified Certificates</span>
          </div>
          <div style={{ display: "flex", fontWeight: 700, color: "#86efac" }}>
            charanorganics.com
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
