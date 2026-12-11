import { ImageResponse } from "next/og";
import {
  CARD_PREVIEW_SAVE_LABEL,
  cardPreviewCompanyType,
  cardPreviewContent,
  cardPreviewNameSize,
  cardPreviewPhotoSrc,
  cardPreviewTitleSize,
  type CardPreviewContent,
  type CardPreviewSource,
} from "@/lib/card-preview";

export const cardPreviewSize = { width: 1200, height: 630 };

const BACKGROUND = "#17171a";
const CIRCLE = "#3a3a3f";
const RED = "#c23b35";
const COMPANY = "#b8b8be";
const INK = "#ffffff";
const INITIALS = "#d8d8dc";
const RULE = "#257de0";

const PAD = 76;
const AVATAR = 316;
const RING = 11;
const GAP = 10;
const INNER = AVATAR - RING * 2 - GAP * 2;
const TEXT_GAP = 64;
const TEXT_WIDTH = cardPreviewSize.width - PAD * 2 - AVATAR - TEXT_GAP;
const BAR = 104;
const RULE_HEIGHT = 4;
const BODY = cardPreviewSize.height - BAR - RULE_HEIGHT;

type PreviewFont = {
  name: string;
  data: ArrayBuffer;
  weight: 500 | 700 | 800;
  style: "normal";
};

const FONT_FILES = [
  { weight: 500 as const, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@5.2.8/latin-500-normal.ttf" },
  { weight: 700 as const, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@5.2.8/latin-700-normal.ttf" },
  { weight: 800 as const, url: "https://cdn.jsdelivr.net/fontsource/fonts/inter@5.2.8/latin-800-normal.ttf" },
];

async function loadPreviewFonts(): Promise<PreviewFont[]> {
  const loaded = await Promise.all(
    FONT_FILES.map(async (file) => {
      const response = await fetch(file.url, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error(`Font ${file.weight} responded ${response.status}`);
      return {
        name: "Inter",
        data: await response.arrayBuffer(),
        weight: file.weight,
        style: "normal" as const,
      };
    }),
  );
  return loaded;
}

let fontsPromise: Promise<PreviewFont[] | undefined> | undefined;

function previewFonts() {
  if (!fontsPromise) {
    fontsPromise = loadPreviewFonts().catch((error: unknown) => {
      fontsPromise = undefined;
      console.error("Card preview fonts failed to load.", error);
      return undefined;
    });
  }
  return fontsPromise;
}

function absolutize(url: string, origin: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:")) return trimmed;
  if (trimmed.startsWith("/")) return `${origin}${trimmed}`;
  return trimmed;
}

function Portrait({ photo, initials }: { photo: string; initials: string }) {
  const inner = (
    photo ? (
      // next/og renders this tree itself and does not accept next/image.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt=""
        width={INNER}
        height={INNER}
        style={{ width: INNER, height: INNER, objectFit: "cover", borderRadius: INNER / 2 }}
      />
    ) : (
      <div
        style={{
          width: INNER,
          height: INNER,
          borderRadius: INNER / 2,
          background: CIRCLE,
          color: INITIALS,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: initials.length > 2 ? 64 : 84,
          fontWeight: 700,
          letterSpacing: 1,
        }}
      >
        {initials}
      </div>
    )
  );

  return (
    <div
      style={{
        width: AVATAR,
        height: AVATAR,
        borderRadius: AVATAR / 2,
        background: RED,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: AVATAR - RING * 2,
          height: AVATAR - RING * 2,
          borderRadius: (AVATAR - RING * 2) / 2,
          background: BACKGROUND,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {inner}
      </div>
    </div>
  );
}

function SaveArrow() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" style={{ marginLeft: 14 }}>
      <path d="M4 12h13" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 6.5 18.5 12 12 17.5" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

function PreviewText({
  company,
  name,
  title,
  besidePortrait,
}: {
  company: string;
  name: string;
  title: string;
  besidePortrait: boolean;
}) {
  const companyType = company ? cardPreviewCompanyType(company) : null;
  return (
    <div
      style={{
        width: besidePortrait ? TEXT_WIDTH : cardPreviewSize.width - PAD * 2,
        marginLeft: besidePortrait ? TEXT_GAP : 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      {companyType ? (
        <div
          style={{
            display: "flex",
            color: COMPANY,
            fontSize: companyType.fontSize,
            fontWeight: 500,
            letterSpacing: companyType.letterSpacing,
            lineHeight: 1.15,
          }}
        >
          {company}
        </div>
      ) : null}
      <div
        style={{
          display: "flex",
          marginTop: company ? 26 : 0,
          color: INK,
          fontSize: cardPreviewNameSize(name),
          fontWeight: 800,
          letterSpacing: -1.5,
          lineHeight: 0.95,
        }}
      >
        {name}
      </div>
      {title ? (
        <div
          style={{
            display: "flex",
            marginTop: 22,
            color: INK,
            fontSize: cardPreviewTitleSize(title),
            fontWeight: 500,
            lineHeight: 1.1,
          }}
        >
          {title}
        </div>
      ) : null}
    </div>
  );
}

function PreviewCard({ content, photo }: { content: CardPreviewContent; photo: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: BACKGROUND,
        fontFamily: "Inter",
        color: INK,
      }}
    >
      <div
        style={{
          width: cardPreviewSize.width,
          height: content.available ? BODY : cardPreviewSize.height,
          display: "flex",
          alignItems: "center",
          paddingLeft: PAD,
          paddingRight: PAD,
        }}
      >
        {content.available ? <Portrait photo={photo} initials={content.initials} /> : null}
        <PreviewText
          company={content.company}
          name={content.name}
          title={content.title}
          besidePortrait={content.available}
        />
      </div>
      {content.available ? (
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ width: cardPreviewSize.width, height: RULE_HEIGHT, background: RULE, display: "flex" }} />
          <div
            style={{
              width: cardPreviewSize.width,
              height: BAR,
              background: RED,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: PAD,
              paddingRight: PAD,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 700, color: INK }}>
              {CARD_PREVIEW_SAVE_LABEL}
              <SaveArrow />
            </div>
            {content.phone ? (
              <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: INK }}>{content.phone}</div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export async function cardOpenGraphResponse(input: { card: CardPreviewSource; origin: string }) {
  const content = cardPreviewContent(input.card);
  const photo = content.available
    ? await cardPreviewPhotoSrc(absolutize(content.photoUrl, input.origin))
    : "";
  const fonts = await previewFonts();
  const options = { ...cardPreviewSize, fonts };
  try {
    return new ImageResponse(<PreviewCard content={content} photo={photo} />, options);
  } catch (error) {
    if (!photo) throw error;
    // A broken headshot should not take down the text unfurl.
    console.error("Card preview photo failed, rendering initials.", error);
    return new ImageResponse(<PreviewCard content={content} photo="" />, options);
  }
}
