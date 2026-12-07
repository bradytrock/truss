import assert from "node:assert/strict";
import { META_SCOPES, metaAuthUrl, pickDefaultMetaPages } from "./meta-graph.ts";

assert.ok(META_SCOPES.includes("pages_manage_posts"));
assert.ok(META_SCOPES.includes("instagram_content_publish"));

const url = new URL(
  metaAuthUrl({
    origin: "https://crmtrock.com",
    state: "abc",
  }),
);
assert.equal(url.searchParams.get("state"), "abc");
assert.equal(url.searchParams.get("response_type"), "code");
assert.ok((url.searchParams.get("scope") || "").includes("pages_manage_posts"));

const pages = pickDefaultMetaPages([
  { id: "1", name: "Page One", access_token: "t1" },
  {
    id: "2",
    name: "Page Two",
    access_token: "t2",
    instagram_business_account: { id: "ig1" },
  },
]);
assert.equal(pages.facebook?.id, "1");
assert.equal(pages.instagram?.instagram_business_account?.id, "ig1");

console.log("meta-graph tests passed");
