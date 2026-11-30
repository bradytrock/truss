import { appOrigin } from "@/lib/app-origin";
import { loadPublicCard } from "@/lib/share-server";
import { cardOpenGraphResponse, cardPreviewSize } from "@/components/card-opengraph";

export const alt = "Digital business card";
export const size = cardPreviewSize;
export const contentType = "image/png";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function CardPreviewImage({
  params,
}: {
  params: Promise<{ short: string }>;
}) {
  const { short } = await params;
  const origin = await appOrigin();
  const loaded = await loadPublicCard(short);
  return cardOpenGraphResponse({ card: loaded.card, origin });
}
