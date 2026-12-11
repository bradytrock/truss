import assert from "node:assert/strict";
import {
  asCompanyCamList,
  companyCamCapturedDate,
  companyCamCapturedUnix,
  companyCamImageFile,
  companyCamImageUrls,
  companyCamPhotoNeedsLocalCopy,
  companyCamStorageName,
  companyCamListedPhotoId,
  companyCamNextPhotoCursor,
  companyCamPhotoCreateBody,
  companyCamPhotoIdsToDrop,
  companyCamPhotoPageState,
  companyCamPhotoQuery,
  companyCamProjectBody,
  companyCamUploadUrl,
  companyCamSignature,
  companyCamSignatureMatches,
  companyCamTokenHint,
  companyCamWebhookUrl,
  formatCompanyCamAddress,
  isCompanyCamImageUrl,
  isPausedCompanyCamProjectId,
  jobHasCompanyCamAddress,
  pausedCompanyCamProjectId,
  looksLikeCompanyCamToken,
  companyCamAddressesMatch,
  companyCamCandidateProjectId,
  companyCamJobForProject,
  companyCamPostalCode,
  companyCamProjectForJob,
  parseCompanyCamCompany,
  parseCompanyCamPhoto,
  parseCompanyCamProject,
  parseCompanyCamWebhook,
} from "./companycam.ts";

assert.equal(looksLikeCompanyCamToken("a".repeat(20)), true);
assert.equal(looksLikeCompanyCamToken("short"), false);
assert.equal(looksLikeCompanyCamToken(`${"a".repeat(20)} token`), false);
assert.equal(looksLikeCompanyCamToken(`https://example.com/${"a".repeat(20)}`), false);
assert.equal(companyCamTokenHint("companycam-token-91af"), "91af");

const token = "c".repeat(48);
assert.equal(
  companyCamWebhookUrl("https://app.truss.test/", token),
  `https://app.truss.test/api/companycam/webhook?token=${token}`,
);

const body = JSON.stringify({ event_type: "photo.created" });
const signature = companyCamSignature(token, body);
assert.equal(companyCamSignatureMatches(token, body, signature), true);
assert.equal(companyCamSignatureMatches(token, body, `${signature}x`), false);
assert.equal(companyCamSignatureMatches(token, `${body} `, signature), false);

assert.deepEqual(parseCompanyCamCompany({ id: "2789583992", name: "Northwind Roofing", status: "active" }), {
  id: "2789583992",
  name: "Northwind Roofing",
});
assert.equal(parseCompanyCamCompany({ id: "1" }), null);

assert.equal(
  formatCompanyCamAddress({
    street_address_1: "808 P St",
    street_address_2: "Suite 2",
    city: "Lincoln",
    state: "NE",
    postal_code: "68508",
  }),
  "808 P St Suite 2, Lincoln, NE 68508",
);

const project = parseCompanyCamProject({
  id: 42,
  name: "Smith residence",
  address: { street_address_1: "100 Main", city: "Plano", state: "TX", postal_code: "75074" },
});
assert.equal(project?.id, "42");
assert.equal(project?.address, "100 Main, Plano, TX 75074");
assert.equal(project?.street, "100 Main");
assert.equal(project?.postalCode, "75074");
assert.equal(project?.url, "https://app.companycam.com/projects/42");

const jobAddress = { street: "100 Main Street", city: "Plano", state: "Texas", postalCode: "75074-1234" };
assert.equal(companyCamPostalCode("75074-1234"), "75074");
assert.equal(companyCamPostalCode("7507"), "");
assert.equal(pausedCompanyCamProjectId("job-1"), "paused:job-1");
assert.equal(isPausedCompanyCamProjectId("paused:job-1"), true);
assert.equal(isPausedCompanyCamProjectId("42"), false);
const pausedLine = JSON.stringify(jobAddress);
assert.equal(
  companyCamCandidateProjectId({ ...jobAddress, projectId: "paused:job-1" }, pausedLine),
  "paused:job-1",
);
assert.equal(
  companyCamCandidateProjectId(
    { street: "200 Oak Ave", city: "Plano", state: "TX", postalCode: "75074", projectId: "paused:job-1" },
    pausedLine,
  ),
  "",
);
assert.equal(companyCamCandidateProjectId({ ...jobAddress, projectId: "42" }, pausedLine), "42");
assert.equal(project ? companyCamAddressesMatch(jobAddress, project) : false, true);
assert.equal(
  companyCamAddressesMatch(
    { street: "100 North Main St", city: "Ft. Worth", state: "TX", postalCode: "76102" },
    { street: "100 N. Main Street", city: "Fort Worth", state: "Texas", postalCode: "76102" },
  ),
  true,
);
assert.equal(
  companyCamAddressesMatch(
    { street: "808 P St Suite 2", city: "Lincoln", state: "NE", postalCode: "68508" },
    { street: "808 P Street #2", city: "Lincoln", state: "NE", postalCode: "68508" },
  ),
  true,
);
assert.equal(
  companyCamAddressesMatch(jobAddress, { street: "100 Main", city: "Plano", state: "TX", postalCode: "75074" }),
  true,
);
assert.equal(
  companyCamAddressesMatch(jobAddress, { street: "100 Main Ave", city: "Plano", state: "TX", postalCode: "75074" }),
  false,
);
assert.equal(
  companyCamAddressesMatch(jobAddress, { street: "100 Main St Apt 4", city: "Plano", state: "TX", postalCode: "75074" }),
  false,
);
assert.equal(
  companyCamAddressesMatch(jobAddress, { street: "100 Main St", city: "Allen", state: "TX", postalCode: "75074" }),
  false,
);
assert.equal(
  companyCamAddressesMatch(jobAddress, { street: "100 Main St", city: "Plano", state: "OK", postalCode: "75074" }),
  false,
);

const twin = parseCompanyCamProject({
  id: "43",
  name: "Smith again",
  address: { street_address_1: "100 Main St", city: "Plano", state: "TX", postal_code: "75074" },
});
assert.equal(companyCamProjectForJob([project, twin].filter((item) => item !== null), jobAddress, true), null);
assert.equal(companyCamProjectForJob(project ? [project] : [], jobAddress, false), null);
assert.equal(companyCamProjectForJob(project ? [project] : [], jobAddress, true)?.id, "42");

const addressJob = { id: "job-1", ...jobAddress, projectId: "" };
assert.equal(
  companyCamJobForProject([addressJob], { id: "42", street: "100 Main St", city: "Plano", state: "TX", postalCode: "75074" }, true)?.id,
  "job-1",
);
assert.equal(
  companyCamJobForProject(
    [addressJob, { id: "job-2", street: "100 Main St", city: "Plano", state: "TX", postalCode: "75074", projectId: "" }],
    { id: "42", ...jobAddress },
    true,
  ),
  null,
);
assert.equal(
  companyCamJobForProject(
    [{ ...addressJob, projectId: "99" }],
    { id: "42", street: "100 Main St", city: "Plano", state: "TX", postalCode: "75074" },
    true,
  ),
  null,
);
assert.equal(companyCamJobForProject([addressJob], { id: "42", ...jobAddress }, false), null);

const photo = parseCompanyCamPhoto({
  id: "8675309",
  project_id: 99,
  creator_name: "Ada",
  captured_at: 1_152_230_396,
  uris: [
    { type: "thumbnail", url: "https://static.companycam.com/shot-small.jpg" },
    { type: "original", uri: "https://static.companycam.com/shot.jpg" },
    { type: "web", url: "https://static.companycam.com/shot-web.jpg" },
  ],
});
assert.equal(photo?.url, "https://static.companycam.com/shot-web.jpg");
assert.deepEqual(photo?.urls, [
  "https://static.companycam.com/shot-web.jpg",
  "https://static.companycam.com/shot.jpg",
  "https://static.companycam.com/shot-small.jpg",
]);
assert.deepEqual(
  companyCamImageUrls({
    uris: [{ type: "original", url: "https://img.companycam.com/original.jpg" }],
    url: "https://img.companycam.com/original.jpg",
  }),
  ["https://img.companycam.com/original.jpg"],
);
assert.equal(companyCamPhotoNeedsLocalCopy({ storagePath: "", imageUrl: "https://img.companycam.com/a.jpg" }), true);
assert.equal(
  companyCamPhotoNeedsLocalCopy({
    storagePath: "company/job-photos/job/companycam-1.jpg",
    imageUrl: "https://img.companycam.com/a.jpg",
  }),
  true,
);
assert.equal(
  companyCamPhotoNeedsLocalCopy({
    storagePath: "company/job-photos/job/companycam-1.jpg",
    imageUrl: "/api/storage/object?path=company%2Fjob-photos%2Fjob%2Fcompanycam-1.jpg",
  }),
  false,
);
assert.equal(companyCamStorageName("3800921590", "jpg"), "companycam-3800921590.jpg");
assert.equal(companyCamStorageName("../etc", "jpg"), "companycam-etc.jpg");
assert.equal(companyCamStorageName("", "jpg"), "");
assert.deepEqual(companyCamImageFile(Uint8Array.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])), {
  contentType: "image/jpeg",
  extension: "jpg",
});
assert.equal(companyCamImageFile(Uint8Array.from(Buffer.from("Source is unreachable"))), null);
assert.equal(photo?.projectId, "99");
assert.equal(photo?.caption, "CompanyCam · Ada");
assert.equal(photo?.takenOn, companyCamCapturedDate(1_152_230_396));
assert.equal(parseCompanyCamPhoto({ id: "1", uris: [{ type: "web", url: "https://evil.example/shot.jpg" }] }), null);
assert.equal(isCompanyCamImageUrl("http://static.companycam.com/shot.jpg"), false);

const event = parseCompanyCamWebhook({
  event_type: "photo.created",
  payload: {
    photo: {
      id: "5",
      uris: [{ type: "original", url: "https://img.companycam.com/a.jpg" }],
    },
    project: { id: "77" },
  },
});
assert.equal(event.eventType, "photo.created");
assert.equal(event.photo?.projectId, "77");
assert.equal(parseCompanyCamWebhook({ event_type: "project.created", payload: { id: "1" } }).photo, null);

const removed = parseCompanyCamWebhook({
  event_type: "photo.deleted",
  payload: { id: "55", project_id: "77" },
});
assert.equal(removed.eventType, "photo.deleted");
assert.equal(removed.photo?.id, "55");
assert.equal(removed.photo?.projectId, "77");
assert.equal(removed.photo?.url, "");

assert.equal(companyCamUploadUrl("https://files.example.com/roof.jpg"), "https://files.example.com/roof.jpg");
assert.equal(companyCamUploadUrl("https://static.companycam.com/shot.jpg"), "");
assert.equal(companyCamUploadUrl("http://files.example.com/roof.jpg"), "");
assert.equal(companyCamCapturedUnix("2026-09-29T00:00:00.000Z"), Math.floor(Date.parse("2026-09-29T00:00:00.000Z") / 1000));
assert.deepEqual(
  companyCamPhotoCreateBody({
    uri: "https://files.example.com/roof.jpg",
    capturedAt: "2026-09-29T00:00:00.000Z",
    description: "Front slope",
  }),
  {
    photo: {
      uri: "https://files.example.com/roof.jpg",
      captured_at: companyCamCapturedUnix("2026-09-29T00:00:00.000Z"),
      description: "Front slope",
    },
  },
);
assert.deepEqual(companyCamPhotoIdsToDrop(["a", "b", ""], ["b"], true), ["a"]);
assert.deepEqual(companyCamPhotoIdsToDrop(["a"], [], false), []);

assert.equal(companyCamPhotoQuery({}), "per_page=100");
assert.equal(companyCamPhotoQuery({ after: "cursor-2" }), "per_page=100&after=cursor-2");
assert.equal(companyCamPhotoQuery({ after: "cursor 2", page: 4 }), "per_page=100&after=cursor+2");
assert.equal(companyCamPhotoQuery({ page: 2 }), "per_page=100&page=2");
assert.equal(
  companyCamNextPhotoCursor({
    get(name: string) {
      return name === "x-next-cursor" ? "cursor-2" : null;
    },
  }),
  "cursor-2",
);
assert.equal(
  companyCamNextPhotoCursor({
    get(name: string) {
      return name === "link"
        ? `<https://api.companycam.com/v2/projects/1/photos?per_page=100&after=cursor%2F2>; rel="next"`
        : null;
    },
  }),
  "cursor/2",
);

assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 50, nextCursor: "cursor-2", hasNext: "true", page: 1, previousCursor: "" }),
  { mode: "cursor", cursor: "cursor-2", page: 1, complete: false },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 25, nextCursor: "cursor-2", hasNext: "false", page: 1, previousCursor: "" }),
  { mode: "cursor", cursor: "cursor-2", page: 1, complete: false },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 25, nextCursor: "cursor-2", hasNext: "false", page: 2, previousCursor: "cursor-2" }),
  { mode: "stop", cursor: "", page: 2, complete: false },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 100, nextCursor: "", hasNext: "false", page: 3, previousCursor: "cursor-2" }),
  { mode: "stop", cursor: "", page: 3, complete: true },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 100, nextCursor: "", hasNext: "true", page: 1, previousCursor: "" }),
  { mode: "stop", cursor: "", page: 1, complete: false },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 50, nextCursor: "", hasNext: "", page: 1, previousCursor: "" }),
  { mode: "page", cursor: "", page: 2, complete: false },
);
assert.deepEqual(
  companyCamPhotoPageState({ rawCount: 0, nextCursor: "", hasNext: "", page: 2, previousCursor: "" }),
  { mode: "stop", cursor: "", page: 2, complete: true },
);
assert.equal(companyCamListedPhotoId({ id: 8675309, status: "active" }), "8675309");
assert.equal(companyCamListedPhotoId({ id: "55", status: "deleted" }), "");
assert.equal(companyCamListedPhotoId({ status: "active" }), "");

assert.deepEqual(asCompanyCamList({ projects: [{ id: "1" }] }), [{ id: "1" }]);

const created = companyCamProjectBody({
  name: "Smith",
  street: "100 Main",
  city: "Plano",
  state: "TX",
  postalCode: "75074",
  lat: 33.01,
  lng: -96.7,
});
assert.equal((created.coordinates as { lon: number }).lon, -96.7);
assert.equal(
  jobHasCompanyCamAddress({ street: "100 Main", city: "Plano", state: "TX", postalCode: "75074" }),
  true,
);
assert.equal(jobHasCompanyCamAddress({ street: "100 Main", city: "", state: "TX", postalCode: "" }), false);
