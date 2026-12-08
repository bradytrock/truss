import assert from "node:assert/strict";
import { mediaTypeForBytes, readErrorMessage, storageKeyForPhoto, unsupportedPhotoMessage } from "./photo-bytes.ts";

const key = "1a5cc5ce-18d4-4ea9-9bc8-50b636e1c21b/job-photos/47a117fd-e6c5-4c3c-a684-a4b93007e01f/shot.jpg";

assert.equal(storageKeyForPhoto(`/api/storage/object?path=${encodeURIComponent(key)}`), key);
assert.equal(storageKeyForPhoto(`https://crmtrock.com/api/storage/object?path=${encodeURIComponent(key)}`), key);
assert.equal(storageKeyForPhoto("", key), key);
assert.equal(storageKeyForPhoto("https://cdn.example.com/roof.jpg"), "");

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
assert.equal(mediaTypeForBytes(jpeg, "application/octet-stream"), "image/jpeg");
assert.equal(mediaTypeForBytes(jpeg, "image/jpg"), "image/jpeg");
assert.equal(mediaTypeForBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46]), "application/pdf"), "");

const heic = new Uint8Array(12);
heic.set([0x00, 0x00, 0x00, 0x18], 0);
heic.set([..."ftyp"].map((char) => char.charCodeAt(0)), 4);
heic.set([..."heic"].map((char) => char.charCodeAt(0)), 8);
assert.match(unsupportedPhotoMessage(heic), /HEIC/);

const cause = new TypeError("fetch failed");
cause.cause = new Error("connect ECONNREFUSED 127.0.0.1:3000");
assert.equal(readErrorMessage(cause, "Could not read that photo."), "fetch failed: connect ECONNREFUSED 127.0.0.1:3000");
