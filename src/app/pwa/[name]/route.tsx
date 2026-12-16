import { ImageResponse } from "next/og";

/**
 * PNG app icons for installability (Chrome needs 192/512 PNG, iOS needs apple-touch-icon).
 * Pre-rendered at build time; the artwork is the same open-ledger mark as <Logo />.
 */
const SPECS: Record<string, { size: number; bleed: boolean; scale: number }> = {
  "icon-192.png": { size: 192, bleed: false, scale: 1 },
  "icon-512.png": { size: 512, bleed: false, scale: 1 },
  // maskable: full-bleed background, artwork inside the central 60% "safe zone"
  "maskable-512.png": { size: 512, bleed: true, scale: 0.62 },
  "apple-touch-icon.png": { size: 180, bleed: true, scale: 0.8 },
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(SPECS).map((name) => ({ name }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const spec = SPECS[name];
  if (!spec) return new Response("not found", { status: 404 });
  const { size, bleed, scale } = spec;
  const art = Math.round(size * scale);
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#145443",
          borderRadius: bleed ? 0 : Math.round(size * 0.25),
        }}
      >
        <svg width={art} height={art} viewBox="0 0 48 48">
          <path d="M12 14.5c4-1.6 8.5-1.4 12 1.2 3.5-2.6 8-2.8 12-1.2v20c-4-1.6-8.5-1.4-12 1.2-3.5-2.6-8-2.8-12-1.2z" fill="#F7F8F3" />
          <path d="M24 15.7v20" stroke="#145443" strokeWidth="1.6" />
          <path d="M16.5 22.5h4.2M16.5 25.7h4.2M16.5 28.9h3" stroke="#145443" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" />
          <path d="M28 22h6M28 26h6M31 22v8" stroke="#145443" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="36.5" cy="11.5" r="4.2" fill="#C99B48" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
