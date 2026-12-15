import type { SeatRole } from "@/lib/types";

export const NOTIFICATION_GROUPS = [
  {
    key: "closeouts",
    name: "Closeouts",
    description: "Emailed when a closeout form is sent.",
  },
  {
    key: "permits",
    name: "Permits",
    description: "Emailed when a permit is requested.",
  },
] as const;

export type NotificationGroupKey = (typeof NOTIFICATION_GROUPS)[number]["key"];

export const NOTIFICATION_GROUP_ROLES = ["company_admin", "director", "accountant"] as const;
export type NotificationGroupRole = (typeof NOTIFICATION_GROUP_ROLES)[number];

const GROUP_KEYS = new Set<string>(NOTIFICATION_GROUPS.map((group) => group.key));

export function isNotificationGroupKey(value: string): value is NotificationGroupKey {
  return GROUP_KEYS.has(value);
}

export function notificationGroupEligible(role: string | null | undefined): role is NotificationGroupRole {
  return role === "company_admin" || role === "director" || role === "accountant";
}

/** Drop unknown keys, and drop every group when the seat cannot be on a list. */
export function normalizeNotificationGroups(role: SeatRole | string | null | undefined, groups: readonly string[] | null | undefined) {
  if (!notificationGroupEligible(role)) return [] as NotificationGroupKey[];
  const next: NotificationGroupKey[] = [];
  for (const group of groups ?? []) {
    if (!isNotificationGroupKey(group) || next.includes(group)) continue;
    next.push(group);
  }
  return next.sort();
}

export function notificationGroupLabel(groups: readonly string[]) {
  const names = NOTIFICATION_GROUPS.filter((group) => groups.includes(group.key)).map((group) => group.name);
  return names.length ? names.join(", ") : "None";
}

export type NotificationGroupMember = {
  id: string;
  name: string;
  email: string;
  role: string;
  locked?: boolean;
  notificationGroups?: readonly string[];
};

function deliverable(member: NotificationGroupMember) {
  return !member.locked && member.email.trim().includes("@");
}

function dedupe<T extends { id: string }>(members: T[]) {
  const seen = new Set<string>();
  return members.filter((member) => {
    if (seen.has(member.id)) return false;
    seen.add(member.id);
    return true;
  });
}

export function membersInNotificationGroup<T extends NotificationGroupMember>(staff: readonly T[], key: NotificationGroupKey) {
  return staff.filter(
    (member) =>
      deliverable(member) &&
      notificationGroupEligible(member.role) &&
      (member.notificationGroups ?? []).includes(key),
  );
}

/** Seats the permit request form can assign. Email is not required; the work stays in the app. */
export function permitGroupAssignees<T extends NotificationGroupMember>(staff: readonly T[]) {
  return staff.filter(
    (member) =>
      !member.locked &&
      notificationGroupEligible(member.role) &&
      (member.notificationGroups ?? []).includes("permits"),
  );
}

/** Match job assignee names to seats. Comparison ignores surrounding space and case. */
export function staffNamed<T extends NotificationGroupMember>(staff: readonly T[], names: readonly string[]) {
  const wanted = names.map((name) => name.trim().toLowerCase()).filter(Boolean);
  const found: T[] = [];
  for (const name of wanted) {
    const member = staff.find((item) => deliverable(item) && item.name.trim().toLowerCase() === name);
    if (member) found.push(member);
  }
  return dedupe(found);
}

export function closeoutNoticeRecipients<T extends NotificationGroupMember>(
  job: { projectManager?: string | null },
  staff: readonly T[],
) {
  return dedupe([
    ...staffNamed(staff, [job.projectManager ?? ""]),
    ...membersInNotificationGroup(staff, "closeouts"),
  ]);
}

export function permitSubmissionRecipients<T extends NotificationGroupMember>(
  job: { assigned?: readonly string[] | null; projectManager?: string | null },
  staff: readonly T[],
) {
  return dedupe([
    ...staffNamed(staff, [...(job.assigned ?? []), job.projectManager ?? ""]),
    ...membersInNotificationGroup(staff, "permits"),
  ]);
}
