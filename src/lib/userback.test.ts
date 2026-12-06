import assert from "node:assert/strict";
import {
  USERBACK_ACCESS_TOKEN,
  USERBACK_WIDGET_SRC,
  applyUserbackIdentity,
  userbackAttributes,
  userbackBootstrapScript,
  userbackIdentityFromAccount,
  type UserbackWidget,
} from "./userback.ts";

const script = userbackBootstrapScript();
assert.match(script, /window\.Userback = window\.Userback \|\| \{\}/);
assert.match(script, new RegExp(`Userback\\.access_token = ${JSON.stringify(USERBACK_ACCESS_TOKEN)}`));
assert.match(script, new RegExp(USERBACK_WIDGET_SRC.replace(/[.]/g, "\\.")));
assert.equal(script.includes("someone@example.com"), false);
assert.equal(script.includes("123456"), false);

assert.equal(userbackIdentityFromAccount({ id: "", name: "Guest" }), null);
assert.equal(userbackIdentityFromAccount({ id: "local", companyId: "local", name: "Ada Lopez" }), null);
assert.equal(userbackIdentityFromAccount({ id: "profile-1", name: "   " }), null);

const identity = userbackIdentityFromAccount({
  id: " profile-1 ",
  companyId: "company-1",
  name: " Ada Lopez ",
  email: " ada@northlineco.com ",
  company: " Northline Construction ",
  role: " company_admin ",
  title: " Owner · via Someone Else ",
});
assert.deepEqual(identity, {
  id: "profile-1",
  name: "Ada Lopez",
  email: "ada@northlineco.com",
  company: "Northline Construction",
  role: "company_admin",
  title: "Owner",
});

assert.deepEqual(userbackAttributes(identity!), {
  name: "Ada Lopez",
  email: "ada@northlineco.com",
  company: "Northline Construction",
  role: "company_admin",
  title: "Owner",
});

const namelessEmail = userbackIdentityFromAccount({
  id: "profile-2",
  name: "Jordan Lee",
  email: "  ",
  company: "",
});
assert.deepEqual(userbackAttributes(namelessEmail!), { name: "Jordan Lee" });

const pending: { Userback?: UserbackWidget } = {};
assert.equal(applyUserbackIdentity(pending, identity!), false);
assert.equal(pending.Userback?.access_token, USERBACK_ACCESS_TOKEN);
assert.deepEqual(pending.Userback?.user_data, {
  id: "profile-1",
  info: {
    name: "Ada Lopez",
    email: "ada@northlineco.com",
    company: "Northline Construction",
    role: "company_admin",
    title: "Owner",
  },
});

const seen: Array<{ id: string; attributes: Record<string, string> }> = [];
pending.Userback!.identify = (id, attributes) => {
  seen.push({ id, attributes });
};
assert.equal(applyUserbackIdentity(pending, identity!), true);
assert.deepEqual(seen, [
  {
    id: "profile-1",
    attributes: {
      name: "Ada Lopez",
      email: "ada@northlineco.com",
      company: "Northline Construction",
      role: "company_admin",
      title: "Owner",
    },
  },
]);

console.log("userback.test.ts ok");
