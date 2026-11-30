import { appOrigin } from "@/lib/app-origin";
import { loadSharedCard } from "@/lib/share-server";
import { cardOpenGraphResponse, cardPreviewSize } from "@/components/card-opengraph";

export const alt = "Digital business card";
export const size = cardPreviewSize;
export const contentType = "image/png";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function CardPreviewImage({
  params,
}: {
  params: Promise<{ company: string; person: string }>;
}) {
  const { company: companySlug, person: personSlug } = await params;
  const origin = await appOrigin();
  const card = await loadSharedCard(companySlug, personSlug);
  return cardOpenGraphResponse({ card, origin });
}
