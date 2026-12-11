import assert from "node:assert/strict";
import {
  CARD_PREVIEW_SAVE_LABEL,
  cardPreviewCompanyType,
  cardPreviewContent,
  cardPreviewNameSize,
  cardPreviewPhotoMime,
  cardPreviewTitleSize,
} from "./card-preview.ts";

const alan = cardPreviewContent({
  available: true,
  company: { name: "T-Rock Roofing & Contracting" },
  person: {
    name: "Alan Gull",
    title: "Director of Sales",
    initials: "AG",
    phone: "2145977956",
    photoUrl: "/photos/alan.jpg",
  },
});

assert.equal(alan.available, true);
assert.equal(alan.company, "T-ROCK ROOFING & CONTRACTING");
assert.equal(alan.name, "Alan Gull");
assert.equal(alan.title, "Director of Sales");
assert.equal(alan.initials, "AG");
assert.equal(alan.phone, "(214) 597-7956");
assert.equal(alan.photoUrl, "/photos/alan.jpg");
assert.equal(CARD_PREVIEW_SAVE_LABEL, "Tap to save my contact");
assert.ok(cardPreviewCompanyType(alan.company).letterSpacing >= 1);
assert.ok(cardPreviewNameSize("Alan Gull") > cardPreviewNameSize("Alexandria Worthington-Brooks"));
assert.ok(cardPreviewTitleSize("Director of Sales") >= cardPreviewTitleSize("Director of Business Development"));

const noPhone = cardPreviewContent({
  available: true,
  company: { name: "Northline" },
  person: { name: "Ada Lopez", title: "", initials: "", phone: "  ", photoUrl: "" },
});
assert.equal(noPhone.phone, "");
assert.equal(noPhone.initials, "AL");
assert.equal(noPhone.title, "");

const missing = cardPreviewContent({ available: false, company: { name: "Northline" }, person: null });
assert.equal(missing.available, false);
assert.equal(missing.name, "This card isn’t available");
assert.equal(missing.phone, "");
assert.equal(missing.company, "NORTHLINE");

assert.equal(cardPreviewContent(null).available, false);

assert.equal(cardPreviewPhotoMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), "image/png");
assert.equal(cardPreviewPhotoMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
assert.equal(cardPreviewPhotoMime(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d, 0x6c])), "");
