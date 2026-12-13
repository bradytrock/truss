"use client";

import { useMemo, useState } from "react";
import { HomeDashboard } from "@/components/home-dashboard";
import type { HomeWidgetData } from "@/components/home-widgets";
import { AutomationConfirmations } from "@/components/automation-confirmations";
import { FirstWeek } from "@/components/first-week";
import { HomeOnboarding } from "@/components/home-onboarding";
import { ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { isBusinessDevelopment } from "@/lib/bd";
import { useCrm } from "@/lib/crm-store";
import { closedWonThisMonth, homeGoalScope, homeQuota, signedByDayThisMonth, wonDeals } from "@/lib/home-dashboard";
import { buildHomeActivity } from "@/lib/home-activity";
import { buildHomeDesk } from "@/lib/home-desk";
import { localYmd } from "@/lib/format";
import { qbQueue } from "@/lib/job-financials";
import { actionableJobCodeReviews } from "@/lib/job-code";
import { jobRecordHref } from "@/lib/job-record";
import { activityMentionNotices } from "@/lib/activity-mentions";
import { itemTitle, jobDocumentHref, pmReviewNotices } from "@/lib/qb-review";
import { allowsNotification } from "@/lib/notification-prefs";
import { useSavedNotificationPrefs } from "@/lib/notification-prefs-client";
import { actionableReturningClientNotices } from "@/lib/returning-client";
import { canViewAccounting, canViewProjectFinancials } from "@/lib/visibility";

export default function HomePage() {
  const crm = useCrm();
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [decidingCodeId, setDecidingCodeId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const notificationPrefs = useSavedNotificationPrefs(crm.effectiveStaff?.id);
  const reviewNotices = useMemo(() => {
    const staff = crm.effectiveStaff;
    if (!staff) return [];
    return pmReviewNotices({
      staff,
      roster: crm.staff,
      jobs: crm.jobs,
      invoices: crm.invoices,
      expenses: crm.expenses,
      payments: crm.payments,
      comments: crm.qbReviewComments ?? [],
    }).filter((notice) => {
      if (!notificationPrefs) return true;
      const kind = notice.reason === "returned" ? "accounting_returned" : "file_mention";
      return allowsNotification(notificationPrefs, kind, "in_app");
    });
  }, [crm.effectiveStaff, crm.expenses, crm.invoices, crm.jobs, crm.payments, crm.qbReviewComments, crm.staff, notificationPrefs]);

  const mentionNotices = useMemo(() => {
    const staff = crm.effectiveStaff;
    if (!staff) return [];
    if (notificationPrefs && !allowsNotification(notificationPrefs, "activity_mention", "in_app")) return [];
    return activityMentionNotices({
      staff,
      roster: crm.staff,
      activities: crm.activities,
      jobs: crm.jobs,
      opportunities: crm.opportunities,
    });
  }, [crm.activities, crm.effectiveStaff, crm.jobs, crm.opportunities, crm.staff, notificationPrefs]);

  const returningNotices = useMemo(() => {
    const notices = actionableReturningClientNotices(crm.returningClientLeads, crm.effectiveStaff);
    if (notificationPrefs && !allowsNotification(notificationPrefs, "returning_client", "in_app")) return [];
    return notices;
  }, [crm.effectiveStaff, crm.returningClientLeads, notificationPrefs]);

  const jobCodeReviews = useMemo(
    () => actionableJobCodeReviews(crm.tasks, crm.jobs, crm.effectiveStaff),
    [crm.effectiveStaff, crm.jobs, crm.tasks],
  );

  const desk = useMemo(() => {
    const viewer = crm.effectiveStaff;
    const { ownerIds, roster } = homeGoalScope(viewer, crm.staff);
    const deals = wonDeals({
      jobs: crm.jobs,
      estimates: crm.estimates,
      estimateLines: crm.estimateLines,
      opportunities: crm.opportunities,
      staff: crm.staff,
      ownerIds,
    });
    const closed = closedWonThisMonth(deals);
    const quota = homeQuota(viewer, crm.company, roster);
    const qb = viewer && canViewAccounting(viewer.role)
      ? qbQueue({
          invoices: crm.invoices,
          invoiceLines: crm.invoiceLines,
          payments: crm.payments,
          expenses: crm.expenses,
        })
      : null;
    return buildHomeDesk({
      firstName: crm.user.name.split(" ")[0] || "there",
      jobs: crm.jobs,
      opportunities: crm.opportunities,
      estimates: crm.estimates,
      lines: crm.estimateLines,
      tasks: crm.tasks,
      events: crm.events,
      activities: crm.activities,
      contacts: crm.contacts.map((contact) => ({
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
      })),
      customerName: (job) => crm.customerName(job),
      closeouts: (crm.commissionCloseouts ?? []).map((closeout) => ({
        jobId: closeout.jobId,
        status: closeout.status,
      })),
      signed: { amount: closed.amount, count: closed.count, avg: closed.avg, byDay: signedByDayThisMonth(deals) },
      quota,
      qb: qb
        ? {
            invoiceCount: qb.invoiceCount,
            expenseCount: qb.expenseCount,
            paymentCount: qb.paymentCount,
          }
        : null,
      accounting: [
        ...(canViewProjectFinancials(viewer?.role)
          ? reviewNotices.map((notice) => ({
              id: `${notice.item.kind}-${notice.item.id}`,
              title: itemTitle(notice.item),
              detail: `${notice.reason === "tagged" ? "You were tagged." : "Sent back for a change."} ${notice.preview}`,
              href: jobDocumentHref(notice.jobId, notice.item.kind, notice.item.id),
            }))
          : []),
        ...mentionNotices.map((notice) => ({
          id: `activity-${notice.activity.id}`,
          title: notice.title,
          detail: `You were tagged. ${notice.preview}`,
          href: notice.href,
        })),
      ],
      returning: returningNotices.map((notice) => {
        const opportunity = crm.getOpportunity(notice.opportunityId);
        const job = notice.jobId ? crm.getJob(notice.jobId) : undefined;
        const title = [opportunity?.code, opportunity?.name].filter(Boolean).join(" · ") || "Lead";
        return {
          notice,
          title,
          href: job ? jobRecordHref(job.id) : `/opportunities/${notice.opportunityId}`,
        };
      }),
      jobCodes: jobCodeReviews,
      showCommissions: !viewer || !isBusinessDevelopment(viewer.role),
      viewer: viewer
        ? { id: viewer.id, name: viewer.name }
        : { id: crm.user.staffId, name: crm.user.name },
    });
  }, [crm, jobCodeReviews, mentionNotices, returningNotices, reviewNotices]);

  const activity = useMemo(
    () =>
      buildHomeActivity({
        jobs: crm.jobs,
        opportunities: crm.opportunities,
        estimates: crm.estimates,
        signatureEvents: crm.estimateSignatureEvents,
        expenses: crm.expenses,
        messages: crm.messages,
        emails: crm.gmailMessages,
        activities: crm.activities,
        contacts: crm.contacts.map((contact) => ({
          id: contact.id,
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
        })),
      }),
    [crm],
  );

  async function decideReturning(
    noticeId: string,
    decision: "take" | "decline" | "reassigned" | "kept" | "dismiss",
  ) {
    setDecidingId(noticeId);
    try {
      await crm.decideReturningClientLead(noticeId, decision);
    } finally {
      setDecidingId(null);
    }
  }

  async function decideJobCode(jobId: string, decision: "redo" | "keep" | "change", code?: string) {
    setDecidingCodeId(jobId);
    try {
      await crm.decideJobCodeReview(jobId, decision, code);
    } finally {
      setDecidingCodeId(null);
    }
  }

  async function completeTask(taskId: string) {
    setCompletingId(taskId);
    try {
      await crm.toggleTask(taskId);
    } finally {
      setCompletingId(null);
    }
  }

  async function clearRow(row: { id: string; title: string; relatedId: string }) {
    setCompletingId(row.id);
    try {
      await crm.addTask({
        title: row.title,
        dueAt: localYmd(new Date()),
        relatedType: "job",
        relatedId: row.relatedId,
        assignee: crm.effectiveStaff?.name || crm.user.name,
        notes: "Cleared from Needs you today.",
        completed: true,
      });
    } finally {
      setCompletingId(null);
    }
  }

  if (!crm.hydrated) return <LoadingScreen />;

  const hasLeads = crm.opportunities.length > 0;
  const showBd = Boolean(crm.viewer && isBusinessDevelopment(crm.viewer.role));
  const data: HomeWidgetData = {
    now: new Date(),
    desk,
    activity,
    handlers: {
      busyId: completingId || decidingId || decidingCodeId,
      onCompleteTask: (id) => void completeTask(id),
      onClearRow: (row) => void clearRow(row),
      onReturning: (id, decision) => void decideReturning(id, decision),
      onJobCode: (jobId, decision, code) => void decideJobCode(jobId, decision, code),
    },
    jobs: crm.jobs,
    opportunities: crm.opportunities,
    events: crm.events,
    teams: crm.book.teams,
    staff: crm.book.staff,
    estimates: crm.estimates,
    lines: crm.estimateLines,
    signatureEvents: crm.estimateSignatureEvents,
    contacts: crm.contacts.map((contact) => ({ id: contact.id, name: contact.name, phone: contact.phone })),
    customerName: (job) => crm.customerName(job),
    bd: showBd && crm.viewer ? { state: crm.book, viewer: crm.viewer } : null,
  };

  return (
    <div className="space-y-4">
      {crm.hydrateError ? <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} /> : null}
      <AutomationConfirmations />
      <FirstWeek />
      {!hasLeads ? (
        <HomeOnboarding viewer={crm.effectiveStaff} />
      ) : (
        <HomeDashboard
          data={data}
          companyId={crm.user.companyId}
          staffId={crm.effectiveStaff?.id || crm.user.staffId}
          role={crm.effectiveStaff?.role ?? crm.user.role}
        />
      )}
    </div>
  );
}
