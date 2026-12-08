import type { StaffMember } from "./types.ts";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function activeMentionQuery(body: string) {
  const match = /(?:^|\s)@([^\n@]*)$/.exec(body);
  if (!match) return null;
  return match[1] ?? "";
}

export function mentionCandidates(staff: StaffMember[], query: string) {
  const needle = query.trim().toLowerCase();
  return staff
    .filter((member) => !member.locked)
    .filter((member) => {
      if (!needle) return true;
      return (
        member.name.toLowerCase().includes(needle) ||
        member.initials.toLowerCase().includes(needle) ||
        member.title.toLowerCase().includes(needle)
      );
    })
    .slice(0, 8);
}

export function insertMention(body: string, name: string) {
  return body.replace(/(?:^|\s)@([^\n@]*)$/, (chunk) => {
    const prefix = /^\s/.test(chunk) ? chunk[0] : "";
    return `${prefix}@${name} `;
  });
}

export function parseMentionedStaff(body: string, staff: StaffMember[]) {
  const named = [...staff]
    .filter((member) => !member.locked && member.name.trim())
    .sort((a, b) => b.name.length - a.name.length);
  const found = new Map<string, StaffMember>();
  for (const member of named) {
    const pattern = new RegExp(`@${escapeRegExp(member.name)}\\b`, "i");
    if (pattern.test(body)) found.set(member.id, member);
  }
  return [...found.values()];
}
