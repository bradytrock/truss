import assert from "node:assert/strict";
import { isPublicAppPath, isPublicCardPath } from "./auth-paths.ts";

assert.equal(isPublicCardPath("/c/ada.lopez"), true);
assert.equal(isPublicCardPath("/c/ada.lopez/opengraph-image"), true);
assert.equal(isPublicCardPath("/c/ada.lopez/twitter-image"), true);
assert.equal(isPublicCardPath("/northline/card/ada.lopez"), true);
assert.equal(isPublicCardPath("/northline/card/ada.lopez/opengraph-image"), true);
assert.equal(isPublicCardPath("/c"), false);
assert.equal(isPublicCardPath("/calls"), false);
assert.equal(isPublicCardPath("/catalog"), false);
assert.equal(isPublicAppPath("/c/ada.lopez"), true);
assert.equal(isPublicAppPath("/northline/card/ada.lopez"), true);
