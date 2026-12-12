import assert from "node:assert/strict";
import {
  CRM_FILE_COPY_LIMIT,
  DROPBOX_SCOPES,
  DROPBOX_UPLOAD_LIMIT,
  dropboxApiArg,
  dropboxFileName,
  dropboxFinishUrl,
  dropboxFolderAccess,
  dropboxFolderId,
  dropboxPathRootHeader,
  dropboxReturnPath,
  dropboxUploadPath,
  isDirectChildPath,
  mimeFromFileName,
  teamRootNamespaceId,
} from "./dropbox.ts";

assert.equal(dropboxReturnPath("/settings/dropbox"), "/settings/dropbox");
assert.equal(
  dropboxReturnPath("/jobs?job=11111111-1111-4111-8111-111111111111&tab=dropbox"),
  "/jobs?job=11111111-1111-4111-8111-111111111111&tab=dropbox",
);
assert.equal(dropboxReturnPath("/jobs?job=not-a-uuid&tab=dropbox"), null);
assert.equal(dropboxReturnPath("/jobs?tab=files"), null);
assert.equal(dropboxReturnPath("https://evil.example/settings/dropbox"), null);
assert.equal(dropboxReturnPath("//evil.example/settings/dropbox"), null);
assert.equal(dropboxReturnPath("/settings/dropbox?next=/admin"), null);
assert.equal(dropboxFinishUrl("https://myroofingtools.com", "/calendar").pathname, "/settings/dropbox");

assert.equal(dropboxFolderId("id:abc_DEF-123"), "id:abc_DEF-123");
assert.equal(dropboxFolderId("/Smith Job"), null);
assert.equal(dropboxFolderId("id:../secret"), null);

assert.equal(dropboxFileName("invoices/Smith Estimate.pdf"), "Smith Estimate.pdf");
assert.equal(dropboxFileName("a<b>:c.pdf"), "a-b--c.pdf");
assert.equal(dropboxFileName("   "), "file");
assert.equal(dropboxUploadPath("id:folder1", "Estimate.pdf"), "id:folder1/Estimate.pdf");
assert.throws(() => dropboxUploadPath("/tmp", "a.pdf"));

assert.equal(dropboxApiArg({ path: "id:folder/café.pdf" }).includes("\\u00e9"), true);
assert.equal(JSON.parse(dropboxApiArg({ path: "id:folder/a.pdf" }).replace(/\\u([0-9a-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))).path, "id:folder/a.pdf");

assert.equal(isDirectChildPath("/Jobs/Smith", "/Jobs/Smith/estimate.pdf"), true);
assert.equal(isDirectChildPath("/Jobs/Smith", "/Jobs/Smith/more/estimate.pdf"), false);
assert.equal(isDirectChildPath("/Jobs/Smith", "/Jobs/Smyth/estimate.pdf"), false);
assert.equal(isDirectChildPath("", "/estimate.pdf"), false);

assert.equal(teamRootNamespaceId({ ".tag": "team", root_namespace_id: "128" }), "128");
assert.equal(teamRootNamespaceId({ ".tag": "user", root_namespace_id: "7" }), "");
assert.equal(teamRootNamespaceId({ ".tag": "team", root_namespace_id: "abc" }), "");
assert.equal(dropboxPathRootHeader("128"), dropboxApiArg({ ".tag": "root", root: "128" }));
assert.equal(dropboxPathRootHeader(""), "");
assert.equal(dropboxPathRootHeader("../7"), "");
assert.equal(dropboxFolderAccess({ no_access: true }), "hidden");
assert.equal(dropboxFolderAccess({ traverse_only: true }), "traverse");
assert.equal(dropboxFolderAccess(undefined), "full");

assert.equal(mimeFromFileName("Estimate.PDF"), "application/pdf");
assert.equal(mimeFromFileName("photo.jpeg"), "image/jpeg");
assert.equal(mimeFromFileName("notes"), "application/octet-stream");

assert.ok(DROPBOX_SCOPES.includes("files.content.write"));
assert.ok(DROPBOX_UPLOAD_LIMIT > CRM_FILE_COPY_LIMIT);

console.log("dropbox tests ok");
