import assert from "node:assert/strict";
import {
  builtInShareTemplate,
  composeShareEmail,
  fillShareTokens,
  outboundShareText,
  parseSavedShareTemplates,
  personalizeShareDraft,
  sharePreviewHost,
  splitShareEmailDraft,
  tokenizeShareDraft,
} from "./share-compose.ts";

const tokens = {
  name: "Brady",
  address: "3 Arrowwood Beach Circle, Trinidad, TX 75163",
  number: "EST-1416",
  link: "https://cmtrock.com/share/e/abc",
  company: "T-Rock Roofing",
};

const text = fillShareTokens(builtInShareTemplate("short")!.text, tokens);
assert.equal(text, "Your roofing proposal is ready: https://cmtrock.com/share/e/abc");
assert.equal(tokenizeShareDraft(text, tokens), "Your roofing proposal is ready: {{link}}");

const personalized = personalizeShareDraft("Hi Brady, Brady's roof is ready.", "Brady", "Sam");
assert.equal(personalized, "Hi Sam, Sam's roof is ready.");
assert.equal(personalizeShareDraft("Already", "Al", "Sam"), "Already");

const withNote = outboundShareText({
  message: "Hi Brady, review and sign here: https://cmtrock.com/share/e/abc",
  fromUrl: "https://cmtrock.com/share/e/abc",
  toUrl: "https://cmtrock.com/share/e/second",
  pmNote: "Thanks for walking the roof with me.",
  includePmNote: true,
  omitPmFromText: false,
});
assert.equal(
  withNote,
  "Hi Brady, review and sign here:\n\nThanks for walking the roof with me.\n\nhttps://cmtrock.com/share/e/second",
);
assert.equal(withNote.includes("https://cmtrock.com/share/e/second"), true);

const shortText = outboundShareText({
  message: "Hi Brady, review here: https://cmtrock.com/share/e/abc",
  fromUrl: "https://cmtrock.com/share/e/abc",
  toUrl: "https://cmtrock.com/share/e/abc",
  pmNote: "Thanks for walking the roof with me.",
  includePmNote: true,
  omitPmFromText: true,
});
assert.equal(shortText, "Hi Brady, review here: https://cmtrock.com/share/e/abc");

const emailed = composeShareEmail({
  headline: "Hi Brady, your estimate is ready.",
  message: "Take a look and sign from your phone.",
  pmNote: "Two options below.",
  includePmNote: true,
});
assert.equal(emailed.headline, "Hi Brady, your estimate is ready.");
assert.equal(emailed.message, "Take a look and sign from your phone.\n\nTwo options below.");
assert.equal(
  composeShareEmail({ ...emailed, pmNote: "Two options below.", includePmNote: true }).message,
  emailed.message,
);

assert.deepEqual(splitShareEmailDraft("Hello there.\n\nThe rest."), {
  headline: "Hello there.",
  message: "The rest.",
});

assert.equal(sharePreviewHost("https://cmtrock.com/share/e/abc", "example.com"), "cmtrock.com");
assert.equal(sharePreviewHost("http://localhost:3847/share/e/abc", "https://www.cmtrock.com"), "cmtrock.com");

assert.deepEqual(
  parseSavedShareTemplates([
    { id: "1", label: "Storm", text: "Hi", email: "Body", subject: "Sub" },
    { id: "", label: "Skip" },
    { label: "No id", text: "x" },
  ]),
  [{ id: "1", label: "Storm", text: "Hi", email: "Body", subject: "Sub" }],
);
