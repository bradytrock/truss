import { parseMentionedStaff } from "./mentions.ts";
import type { Activity, Job, Opportunity, StaffMember } from "./types.ts";

export type ActivityMentionNotice = {
  activity: Activity;
  reason: "tagged";
  preview: string;
  title: string;
  href: string;
};

function activityMentionsStaff(activity: Activity, staff: StaffMember, roster: StaffMember[]) {
  const ids = activity.mentionedStaffIds ?? [];
  if (ids.includes(staff.id)) return true;
  return parseMentionedStaff(activity.body, roster).some((member) => member.id === staff.id);
}

function activityAuthorIsStaff(activity: Activity, staff: StaffMember) {
  const authorId = activity.authorStaffId?.trim() ?? "";
  if (authorId) return authorId === staff.id;
  return activity.author.trim().toLowerCase() === staff.name.trim().toLowerCase();
}

function jobActivityHref(jobId: string) {
  return `/jobs?job=${encodeURIComponent(jobId)}#job-activity`;
}

function entityTitleAndHref(input: {
  activity: Activity;
  jobs: Job[];
  opportunities: Opportunity[];
}) {
  const { activity } = input;
  if (activity.entityType === "job") {
    const job = input.jobs.find((item) => item.id === activity.entityId);
    const title = job ? [job.code, job.name].filter(Boolean).join(" · ") || "Job" : "Job";
    return { title, href: jobActivityHref(activity.entityId) };
  }
  if (activity.entityType === "opportunity") {
    const opportunity = input.opportunities.find((item) => item.id === activity.entityId);
    const title = opportunity
      ? [opportunity.code, opportunity.name].filter(Boolean).join(" · ") || "Lead"
      : "Lead";
    return { title, href: `/opportunities/${activity.entityId}` };
  }
  return { title: "Client", href: `/clients/${activity.entityId}` };
}

/** Home-desk notices when someone tagged the signed-in seat on an activity note. */
export function activityMentionNotices(input: {
  staff: StaffMember;
  roster: StaffMember[];
  activities: Activity[];
  jobs: Job[];
  opportunities: Opportunity[];
}): ActivityMentionNotice[] {
  const notices: ActivityMentionNotice[] = [];
  const seen = new Set<string>();

  for (const activity of input.activities) {
    if (activityAuthorIsStaff(activity, input.staff)) continue;
    if (!activityMentionsStaff(activity, input.staff, input.roster)) continue;
    if (seen.has(activity.id)) continue;
    seen.add(activity.id);
    const { title, href } = entityTitleAndHref({
      activity,
      jobs: input.jobs,
      opportunities: input.opportunities,
    });
    notices.push({
      activity,
      reason: "tagged",
      preview: activity.body,
      title,
      href,
    });
  }

  return notices;
}

export function activityMentionedStaff(activity: Activity, staff: StaffMember[]) {
  const byId = staff.filter((member) => (activity.mentionedStaffIds ?? []).includes(member.id));
  if (byId.length > 0) return byId;
  return parseMentionedStaff(activity.body, staff);
}

export { parseMentionedStaff };
