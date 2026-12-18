import assert from "node:assert/strict";
import {
  closeoutNoticeRecipients,
  membersInNotificationGroup,
  normalizeNotificationGroups,
  notificationGroupEligible,
  permitGroupAssignees,
  permitSubmissionRecipients,
  type NotificationGroupMember,
} from "./notification-groups.ts";

function person(partial: Partial<NotificationGroupMember> & Pick<NotificationGroupMember, "id" | "role">): NotificationGroupMember {
  return {
    name: partial.name ?? partial.id,
    email: partial.email ?? `${partial.id}@roofing.test`,
    locked: false,
    notificationGroups: [],
    ...partial,
  };
}

const pm = person({ id: "pm", name: "Drew Field", role: "project_manager" });
const admin = person({
  id: "admin",
  name: "Avery Admin",
  role: "company_admin",
  notificationGroups: ["closeouts", "permits"],
});
const books = person({ id: "books", name: "Blair Books", role: "accountant", notificationGroups: ["permits"] });
const director = person({ id: "director", name: "Dana Director", role: "director", notificationGroups: ["closeouts"] });
const locked = person({
  id: "old",
  name: "Former Admin",
  role: "company_admin",
  locked: true,
  notificationGroups: ["closeouts", "permits"],
});
const noEmail = person({ id: "quiet", name: "No Mail", role: "director", email: "", notificationGroups: ["permits"] });
const sneaky = person({ id: "sneaky", name: "Pat Field", role: "project_manager", notificationGroups: ["permits"] });
const crew = person({ id: "crew", name: "Sam Crew", role: "superintendent" });
const staff = [pm, admin, books, director, locked, noEmail, crew, sneaky];

assert.equal(notificationGroupEligible("accountant"), true);
assert.equal(notificationGroupEligible("project_manager"), false);
assert.deepEqual(normalizeNotificationGroups("project_manager", ["closeouts", "permits"]), []);
assert.deepEqual(normalizeNotificationGroups("director", ["permits", "nope", "permits", "closeouts"]), ["closeouts", "permits"]);
assert.deepEqual(
  membersInNotificationGroup(staff, "closeouts").map((member) => member.id),
  ["admin", "director"],
);
assert.deepEqual(
  permitGroupAssignees(staff).map((member) => member.id),
  ["admin", "books", "quiet"],
);

const closeout = closeoutNoticeRecipients({ projectManager: "drew field" }, staff);
assert.deepEqual(
  closeout.map((member) => member.id),
  ["pm", "admin", "director"],
);

const permits = permitSubmissionRecipients(
  { assigned: ["Sam Crew", "Drew Field"], projectManager: "Blair Books" },
  staff,
);
assert.deepEqual(
  permits.map((member) => member.id),
  ["crew", "pm", "books", "admin"],
);

const permitsAgain = permitSubmissionRecipients(
  { assigned: ["Avery Admin"], projectManager: "Avery Admin" },
  staff,
);
assert.deepEqual(
  permitsAgain.map((member) => member.id),
  ["admin", "books"],
);

console.log("notification-groups.test.ts ok");
