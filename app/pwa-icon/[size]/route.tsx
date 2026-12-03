import { renderBrandIconResponse } from "@/lib/pwa/renderBrandIcon";

const ALLOWED_SIZES = new Set([192, 512]);

export function generateStaticParams() {
  return [{ size: "192" }, { size: "512" }];
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ size: string }> }
) {
  const { size: rawSize } = await context.params;
  const parsed = Number.parseInt(rawSize, 10);
  const px = ALLOWED_SIZES.has(parsed) ? parsed : 192;
  return renderBrandIconResponse(px, px === 192);
}
