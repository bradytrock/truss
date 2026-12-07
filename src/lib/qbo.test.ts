import assert from "node:assert/strict";
import {
  QBO_REQUIRED_CREDENTIALS,
  QBO_SCOPE,
  isQboOAuthConfigured,
  qboApiBase,
  qboAuthUrl,
  qboCredentialChecklist,
  qboQuery,
  qboRedirectUri,
} from "./qbo.ts";

assert.equal(QBO_SCOPE, "com.intuit.quickbooks.accounting");
assert.equal(QBO_REQUIRED_CREDENTIALS.length, 2);
assert.equal(qboApiBase(true), "https://sandbox-quickbooks.api.intuit.com");
assert.equal(qboApiBase(false), "https://quickbooks.api.intuit.com");
assert.equal(qboRedirectUri("https://crmtrock.com"), "https://crmtrock.com/api/qbo/callback");
assert.match(qboQuery("Customer", "DisplayName = 'Ada'", 5), /select \* from Customer where DisplayName = 'Ada' maxresults 5/);

const checklist = qboCredentialChecklist(isQboOAuthConfigured());
assert.equal(checklist.scopes[0], QBO_SCOPE);
assert.equal(checklist.redirectPath, "/api/qbo/callback");
assert.ok(checklist.required.some((item) => item.key === "INTUIT_CLIENT_ID"));
assert.ok(checklist.required.some((item) => item.key === "INTUIT_CLIENT_SECRET"));
assert.ok(checklist.notes.length >= 3);

if (isQboOAuthConfigured()) {
  const url = new URL(qboAuthUrl({ origin: "https://crmtrock.com", state: "abc" }));
  assert.equal(url.origin + url.pathname, "https://appcenter.intuit.com/connect/oauth2");
  assert.equal(url.searchParams.get("scope"), QBO_SCOPE);
  assert.equal(url.searchParams.get("redirect_uri"), "https://crmtrock.com/api/qbo/callback");
}

console.log("qbo.test.ts ok");
