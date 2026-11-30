import { ImageResponse } from "next/og";
import { cardHeaderLogo, type SharedCardPayload } from "@/lib/card";
import { cardHeaderImage, cardWebsiteHost } from "@/lib/card-display";
import { formatPhone } from "@/lib/format";

export const cardPreviewSize = { width: 1200, height: 630 };

const RED = "#d71c27";
const INK = "#1a1a1c";
const PAPER = "#f6f5f3";

function absolutize(url: string, origin: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:")) return trimmed;
  if (trimmed.startsWith("/")) return `${origin}${trimmed}`;
  return trimmed;
}

export function cardOpenGraphResponse(input: { card: SharedCardPayload | null; origin: string }) {
  const { card, origin } = input;
  const company = card?.company;
  const person = card?.available ? card.person : null;
  const logo = company ? absolutize(cardHeaderLogo(company), origin) : "";
  const header = company ? absolutize(cardHeaderImage(company, person), origin) : "";
  const photo = person?.photoUrl ? absolutize(person.photoUrl, origin) : "";
  const companyName = company?.name?.trim() ?? "";
  const phone = person?.phone?.trim() ? formatPhone(person.phone) : "";
  const phoneLabel = phone === "—" ? "" : phone;
  const host = cardWebsiteHost(company?.website ?? "");
  const roleLine = [person?.title?.trim(), companyName].filter(Boolean).join(" · ");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: PAPER,
        }}
      >
        <div style={{ width: 460, height: 630, display: "flex", background: RED }}>
          {header ? (
            // next/og renders this tree itself and does not accept next/image.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={header} alt="" width={460} height={630} style={{ objectFit: "cover" }} />
          ) : (
            <div
              style={{
                width: 460,
                height: 630,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: RED,
                padding: 36,
              }}
            >
              {logo ? (
                <div style={{ display: "flex", background: "#ffffff", borderRadius: 16, padding: "18px 22px" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logo} alt="" width={280} height={90} style={{ objectFit: "contain" }} />
                </div>
              ) : (
                <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: "#ffffff" }}>
                  {companyName || "Digital card"}
                </div>
              )}
            </div>
          )}
        </div>
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "48px 64px",
          }}
        >
          {person && photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt=""
              width={120}
              height={120}
              style={{ objectFit: "cover", borderRadius: 60, border: "6px solid #ffffff" }}
            />
          ) : null}
          <div
            style={{
              display: "flex",
              marginTop: person && photo ? 20 : 0,
              fontSize: 64,
              fontWeight: 700,
              color: INK,
              lineHeight: 1.05,
            }}
          >
            {person?.name || companyName || "Card isn’t available"}
          </div>
          {roleLine ? (
            <div style={{ display: "flex", marginTop: 16, fontSize: 28, color: "#6b6b6b" }}>{roleLine}</div>
          ) : null}
          {phoneLabel ? (
            <div style={{ display: "flex", marginTop: 18, fontSize: 32, fontWeight: 700, color: RED }}>{phoneLabel}</div>
          ) : null}
          {host ? (
            <div
              style={{
                display: "flex",
                marginTop: 28,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: 3,
                color: RED,
              }}
            >
              {host}
            </div>
          ) : null}
        </div>
      </div>
    ),
    cardPreviewSize,
  );
}
