import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { BusinessCardMissing, BusinessCardView } from "@/components/business-card";
import { appOrigin } from "@/lib/app-origin";
import { cardPath } from "@/lib/card";
import { loadPublicCard } from "@/lib/share-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type CardParams = { short: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<CardParams>;
}): Promise<Metadata> {
  const { short } = await params;
  const { card, redirectSlug } = await loadPublicCard(short);
  const origin = await appOrigin();
  const base = { metadataBase: new URL(origin) } satisfies Metadata;
  const canonical = redirectSlug || card?.person?.cardSlug || short.trim().toLowerCase();
  const url = `${origin}${cardPath(canonical)}`;

  if (!card?.available || !card.person) {
    return {
      ...base,
      title: "Card isn’t available",
      robots: { index: false, follow: false },
    };
  }

  const role = card.person.title.trim();
  const companyName = card.company.name.trim();
  const title = role ? `${card.person.name} · ${role}` : card.person.name;
  const description = [role ? `${card.person.name}, ${role}` : card.person.name, companyName]
    .filter(Boolean)
    .join(" at ");
  const image = {
    url: `${url}/opengraph-image`,
    width: 1200,
    height: 630,
    alt: companyName ? `${card.person.name} · ${companyName}` : card.person.name,
  };

  return {
    ...base,
    title: companyName ? `${title} · ${companyName}` : title,
    description: `${description}. Call, text, email, or save the contact.`,
    alternates: { canonical: url },
    openGraph: {
      type: "profile",
      title: companyName ? `${card.person.name} · ${companyName}` : card.person.name,
      description: role ? `${role}. Call, text, email, or save the contact.` : description,
      siteName: companyName || undefined,
      url,
      images: [image],
    },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function PublicCardPage({ params }: { params: Promise<CardParams> }) {
  const { short } = await params;
  const loaded = await loadPublicCard(short);
  if (loaded.redirectSlug) permanentRedirect(cardPath(loaded.redirectSlug));
  if (!loaded.card) return <BusinessCardMissing />;
  return <BusinessCardView card={loaded.card} />;
}
