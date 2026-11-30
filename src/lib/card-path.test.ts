import assert from "node:assert/strict";
import { cardPath, cardUrl, cardUrlForSeat } from "./card-slug.ts";

assert.equal(cardPath("Brady.Trock"), "/c/brady.trock");
assert.equal(cardPath("  "), "");
assert.equal(cardUrl("ada.lopez", "https://crm.example.com/"), "https://crm.example.com/c/ada.lopez");
assert.equal(cardUrl("", "https://crm.example.com"), "");
assert.equal(cardUrlForSeat({ cardSlug: "ada.lopez" }), "/c/ada.lopez");
assert.equal(cardUrlForSeat({ cardSlug: " " }), "");
assert.equal(cardUrlForSeat(null), "");
