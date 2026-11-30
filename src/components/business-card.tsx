"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Globe, Mail, PenLine, Phone, Star, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { recordCardEvent, type CardEventKind } from "@/lib/card-analytics";
import {
  cardAddressLines,
  cardCheckRow,
  cardHeaderImage,
  cardMapsHref,
  cardWebsiteHost,
} from "@/lib/card-display";
import {
  cardHeaderLogo,
  cardUrl,
  downloadVcard,
  smsHref,
  telHref,
  vcardText,
  websiteHref,
  type SharedCardPayload,
} from "@/lib/card";
import { embedVcardPhoto } from "@/lib/card-vcard-photo";
import { formatPhone } from "@/lib/format";
import { paymentOptions, resolveGoogleReviewUrl, type PaymentOption, type PaymentRail } from "@/lib/payments";
import { copyText } from "@/lib/share";
import { socialLinks, type SocialLink } from "@/lib/social";
import { cn } from "@/lib/utils";

const RED = "#d71c27";
const INK = "#1a1a1c";
const CANVAS = "#f6f5f3";
const CARD_SHADOW = "0 1px 2px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05)";

const PAY_MARK: Record<PaymentRail, { bg: string; mark: string }> = {
  venmo: { bg: "#008cff", mark: "V" },
  zelle: { bg: "#6d1ed4", mark: "Z" },
  cashapp: { bg: "#00c244", mark: "$" },
  paypal: { bg: "#003087", mark: "P" },
};

function CardFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 justify-center bg-[#e7e5e1] sm:px-4 sm:py-8">
      <div className="flex w-full max-w-[420px] min-h-dvh flex-col bg-[#f6f5f3] sm:min-h-[760px] sm:overflow-hidden sm:rounded-[28px] sm:shadow-[0_18px_50px_rgba(0,0,0,0.16)]">
        {children}
      </div>
    </div>
  );
}

function HeaderBand({
  image,
  logo,
  name,
}: {
  image: string;
  logo: string;
  name: string;
}) {
  return (
    <div className="relative h-[228px] overflow-hidden" style={{ background: RED }}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
      ) : null}
      <div className="relative z-10 flex items-start px-5 pt-5">
        {logo ? (
          <span className="inline-flex max-w-[168px] items-center rounded-lg bg-white px-2.5 py-1.5 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt={name} className="h-8 w-auto max-w-[148px] object-contain" />
          </span>
        ) : image ? null : (
          <p className="max-w-[200px] text-[15px] leading-tight font-bold text-white">{name}</p>
        )}
      </div>
      <svg
        viewBox="0 0 420 72"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 z-10 h-[72px] w-full"
        aria-hidden
      >
        <path d="M0 72 L0 40 L210 0 L420 40 L420 72 Z" fill={CANVAS} />
      </svg>
    </div>
  );
}

function Portrait({ photo, initials, name }: { photo: string; initials: string; name: string }) {
  return (
    <div className="absolute bottom-0 left-1/2 z-20 -translate-x-1/2 translate-y-1/2">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt={name}
          className="size-[124px] rounded-full border-4 border-white object-cover shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        />
      ) : (
        <div className="flex size-[124px] items-center justify-center rounded-full border-4 border-white bg-[#2a2a2d] text-3xl font-semibold text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {initials}
        </div>
      )}
    </div>
  );
}

function Unavailable({ image, logo, name, detail }: { image: string; logo: string; name: string; detail: string }) {
  return (
    <CardFrame>
      <HeaderBand image={image} logo={logo} name={name} />
      <div className="flex flex-1 flex-col items-center justify-center px-8 py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[#1a1a1c]">This card isn’t available</h1>
        <p className="mt-3 max-w-xs text-sm leading-relaxed text-[#6f6f6f]">{detail}</p>
      </div>
    </CardFrame>
  );
}

export function BusinessCardView({ card }: { card: SharedCardPayload }) {
  const company = card.company;
  const person = card.person;
  const headerLogo = cardHeaderLogo(company);
  const headerImage = cardHeaderImage(company, person);
  const personSlug = person?.cardSlug ?? "";
  const viewSent = useRef(false);
  const [savingContact, setSavingContact] = useState(false);

  const track = useCallback(
    (kind: CardEventKind, detail?: string) => {
      recordCardEvent({ company: company.slug, person: personSlug, kind, detail });
    },
    [company.slug, personSlug],
  );

  useEffect(() => {
    // One open per mount: StrictMode runs effects twice in development.
    if (viewSent.current || !personSlug) return;
    viewSent.current = true;
    track("view");
  }, [personSlug, track]);

  if (!card.available || !person) {
    return (
      <Unavailable
        image={headerImage}
        logo={headerLogo}
        name={company.name}
        detail={
          company.name
            ? `This person is no longer with ${company.name}, or the link is out of date.`
            : "This person is no longer with the company, or the link is out of date."
        }
      />
    );
  }

  const live = person;
  const call = telHref(live.phone);
  const text = smsHref(live.phone);
  const url = cardUrl(company.slug, live.cardSlug);
  const phoneLabel = live.phone.trim() ? formatPhone(live.phone) : "";
  const showPhone = Boolean(phoneLabel && phoneLabel !== "—");
  const address = cardAddressLines(company);
  const mapsHref = cardMapsHref(address);
  const reviewUrl = resolveGoogleReviewUrl(company, live);
  const payments = paymentOptions(company);
  const note = cardCheckRow(company.paymentNote);
  const follow = socialLinks(company);
  const siteHost = cardWebsiteHost(company.website);
  const siteHref = websiteHref(company.website);
  const roleLine = [live.title.trim(), company.name.trim()].filter(Boolean).join(" · ");

  async function saveContact() {
    if (savingContact) return;
    setSavingContact(true);
    track("save_contact");
    try {
      const photo = await embedVcardPhoto(live.photoUrl);
      downloadVcard(
        live.cardSlug || live.name,
        vcardText({
          person: live,
          company,
          url: typeof window !== "undefined" ? window.location.href : url,
          photo,
        }),
      );
    } finally {
      setSavingContact(false);
    }
  }

  return (
    <CardFrame>
      <article className="flex min-h-full flex-1 flex-col" style={{ background: CANVAS }}>
        <div className="relative">
          <HeaderBand image={headerImage} logo={headerLogo} name={company.name} />
          <Portrait photo={live.photoUrl} initials={live.initials} name={live.name} />
        </div>

        <div className="flex flex-1 flex-col px-5 pt-[78px] pb-8">
          <header className="text-center">
            <h1 className="text-[1.85rem] leading-none font-bold tracking-tight text-balance text-[#1a1a1c]">
              {live.name}
            </h1>
            {roleLine ? (
              <p className="mt-2 text-[15px] text-balance text-[#6b6b6b]">{roleLine}</p>
            ) : null}
            {showPhone ? (
              <p className="mt-1.5 text-[18px] font-bold tracking-tight" style={{ color: RED }}>
                {phoneLabel}
              </p>
            ) : null}
          </header>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            {call ? (
              <ActionButton href={call} tone="primary" label="Call" onClick={() => track("call")}>
                <Phone className="size-5" strokeWidth={2.25} style={{ color: RED }} />
              </ActionButton>
            ) : null}
            {text ? (
              <ActionButton href={text} label="Text" onClick={() => track("text")}>
                <MessageIcon />
              </ActionButton>
            ) : null}
            {live.email ? (
              <ActionButton href={`mailto:${live.email}`} label="Email" onClick={() => track("email")}>
                <Mail className="size-5" strokeWidth={2.25} style={{ color: RED }} />
              </ActionButton>
            ) : null}
            <ActionButton
              label={savingContact ? "Saving…" : "Save"}
              disabled={savingContact}
              onClick={() => void saveContact()}
            >
              <UserPlus className="size-5" strokeWidth={2.25} style={{ color: RED }} />
            </ActionButton>
          </div>

          {reviewUrl ? (
            <a
              href={reviewUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => track("review")}
              className="mt-4 flex items-center gap-3 rounded-2xl px-4 py-3.5 text-white"
              style={{ background: INK }}
            >
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[16px] leading-tight font-bold">How&apos;d we do?</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-white/70">
                  Leave a Google review in 30 seconds
                </span>
              </span>
              <span className="flex shrink-0 gap-0.5" aria-hidden>
                {Array.from({ length: 5 }, (_, index) => (
                  <Star key={index} className="size-[16px] fill-[#f5b400] text-[#f5b400]" strokeWidth={0} />
                ))}
              </span>
            </a>
          ) : null}

          {payments.length > 0 || note ? (
            <section className="mt-5">
              <h2 className="px-1 text-[11px] font-semibold tracking-[0.16em] text-[#9a9a9a] uppercase">
                Make a payment
              </h2>
              <ul
                className="mt-2 overflow-hidden rounded-2xl bg-white"
                style={{ boxShadow: CARD_SHADOW }}
              >
                {payments.map((option) => (
                  <li key={option.rail} className="border-t border-[#f0eeeb] first:border-t-0">
                    <PaymentRow option={option} onUse={() => track("payment", option.rail)} />
                  </li>
                ))}
                {note ? (
                  <li className="border-t border-[#f0eeeb] first:border-t-0">
                    <NoteRow title={note.title} detail={note.detail} />
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {follow.length > 0 ? (
            <ul className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {follow.map((link) => (
                <li key={link.key}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={link.label}
                    onClick={() => track(link.key === "website" ? "website" : "social", link.key)}
                    className="flex size-11 items-center justify-center rounded-full text-white"
                    style={{ background: INK }}
                  >
                    <SocialGlyph network={link.key} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}

          {mapsHref ? (
            <a href={mapsHref} target="_blank" rel="noreferrer" className="mt-5 block text-center">
              {address.street ? (
                <span className="block text-[13px] leading-snug text-[#8a8a8a]">{address.street}</span>
              ) : null}
              {address.locality ? (
                <span className="block text-[13px] leading-snug text-[#8a8a8a]">{address.locality}</span>
              ) : null}
            </a>
          ) : null}

          {siteHost && siteHref ? (
            <a
              href={siteHref}
              target="_blank"
              rel="noreferrer"
              onClick={() => track("website")}
              className="mt-3 block text-center text-[13px] font-bold tracking-[0.16em] uppercase"
              style={{ color: RED }}
            >
              {siteHost}
            </a>
          ) : null}
        </div>
      </article>
    </CardFrame>
  );
}

function ActionButton({
  href,
  label,
  tone = "quiet",
  disabled,
  onClick,
  children,
}: {
  href?: string;
  label: string;
  tone?: "primary" | "quiet";
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = cn(
    "flex h-14 items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a1a1c] active:scale-[0.98] disabled:opacity-60",
    tone === "primary"
      ? "bg-[#171717] text-white shadow-sm"
      : "bg-white text-[#1c1c1c] shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.05)]",
  );
  const body = (
    <>
      {children}
      <span>{label}</span>
    </>
  );
  if (href) {
    return (
      <a href={href} onClick={onClick} className={className}>
        {body}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {body}
    </button>
  );
}

function MessageIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden style={{ color: RED }}>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        d="M5 6.5h14v9H8.5L5 18.5z"
      />
    </svg>
  );
}

function PaymentRow({ option, onUse }: { option: PaymentOption; onUse: () => void }) {
  async function copyHandle(event: { preventDefault: () => void; stopPropagation: () => void }) {
    event.preventDefault();
    event.stopPropagation();
    onUse();
    const ok = await copyText(option.handle);
    if (ok) toast.success(`${option.label} copied: ${option.handle}`);
    else toast.error(`Copy this into ${option.label}: ${option.handle}`);
  }

  const body = (
    <>
      <PayMark rail={option.rail} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] leading-tight font-semibold text-[#1a1a1c]">{option.label}</span>
        <span className="mt-0.5 block truncate text-[13px] text-[#8a8a8a]">{option.handle}</span>
      </span>
    </>
  );

  return (
    <div className="flex items-center gap-2 py-2.5 pr-3 pl-3.5">
      {option.href ? (
        <a
          href={option.href}
          target="_blank"
          rel="noreferrer"
          onClick={onUse}
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          {body}
        </a>
      ) : (
        <button type="button" onClick={copyHandle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          {body}
        </button>
      )}
      <button
        type="button"
        onClick={copyHandle}
        className="shrink-0 rounded-full bg-[#f3f1ee] px-3 py-1 text-[12px] font-semibold text-[#6a6a6a]"
      >
        Copy
      </button>
    </div>
  );
}

function PayMark({ rail }: { rail: PaymentRail }) {
  const mark = PAY_MARK[rail];
  return (
    <span
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[16px] font-bold text-white"
      style={{ background: mark.bg }}
      aria-hidden
    >
      {mark.mark}
    </span>
  );
}

function NoteRow({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f3f1ee] text-[#5c5c5c]">
        <PenLine className="size-[18px]" strokeWidth={2} />
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-[15px] leading-tight font-semibold text-[#1a1a1c]">{title}</span>
        {detail ? <span className="mt-0.5 block text-[13px] text-[#8a8a8a]">{detail}</span> : null}
      </span>
    </div>
  );
}

function SocialGlyph({ network }: { network: SocialLink["key"] }) {
  if (network === "website") return <Globe className="size-[18px]" strokeWidth={1.75} />;
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      {network === "facebook" ? (
        <path
          fill="currentColor"
          d="M14.5 8.5V6.8c0-.7.5-1 1.2-1H17V3h-2.1C12.4 3 11 4.5 11 6.7v1.8H9V11h2v8h2.6v-8h2.1l.4-2.5h-2.6z"
        />
      ) : null}
      {network === "instagram" ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" />
        </>
      ) : null}
      {network === "youtube" ? (
        <>
          <rect x="3" y="6.5" width="18" height="11" rx="3" fill="none" stroke="currentColor" strokeWidth="1.75" />
          <path fill="currentColor" d="M11 10.2v3.6l3.2-1.8z" />
        </>
      ) : null}
      {network === "linkedin" ? (
        <path
          fill="currentColor"
          d="M6.7 9.2H4.2V20h2.5V9.2zM5.4 3.8A1.5 1.5 0 1 0 5.4 6.8 1.5 1.5 0 0 0 5.4 3.8zM20 20h-2.5v-5.5c0-1.5-.6-2.5-2-2.5-1 0-1.6.7-1.9 1.3-.1.2-.1.6-.1.9V20H11V9.2h2.4v1.5c.4-.7 1.4-1.8 3.3-1.8 2.4 0 4.3 1.6 4.3 4.9V20z"
        />
      ) : null}
      {network === "tiktok" ? (
        <path
          fill="currentColor"
          d="M14.2 3.5c.4 2.4 1.8 4 4.1 4.3v2.4c-1.4 0-2.7-.4-3.9-1.2v6.4c0 3.3-2.5 5.7-5.7 5.7S3 18.7 3 15.4c0-3.2 2.5-5.6 5.6-5.7v2.6c-1.6.1-2.9 1.4-2.9 3.1 0 1.8 1.4 3.2 3.1 3.2s3-1.3 3-3.1V3.5h2.4z"
        />
      ) : null}
    </svg>
  );
}

export function BusinessCardMissing() {
  return (
    <Unavailable
      image=""
      logo=""
      name=""
      detail="This person is no longer with the company, or the link is out of date."
    />
  );
}
