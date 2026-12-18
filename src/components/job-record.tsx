"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Ellipsis,
  FileText,
  Hammer,
  ImageIcon,
  Mail,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  User,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { AddressStreetField } from "@/components/address-street-field";
import { ActivityComposer, ActivityList } from "@/components/activity";
import { AddPhotoDialog, CreateInvoiceDialog } from "@/components/create-ops-dialogs";
import { CreateTaskDialog } from "@/components/create-task-dialog";
import { TaskRow } from "@/components/task-row";
import { StartEstimateDialogHost } from "@/components/start-estimate-button";
import { LogExpenseDialog } from "@/components/log-financial-dialogs";
import { CreatePageDialog } from "@/components/create-page-dialog";
import { DeleteJobDialog } from "@/components/delete-job-dialog";
import { JobDropboxPanel } from "@/components/job-dropbox-panel";
import { JobFilesTab } from "@/components/job-files-tab";
import { JobCompanyCamPanel } from "@/components/job-companycam";
import { JobPhotosPanel } from "@/components/job-photos-panel";
import { PhotoViewer } from "@/components/photo-viewer";
import { JobFinancials } from "@/components/job-financials";
import { JobCloseout } from "@/components/job-closeout";
import { CloseoutSubmitForm } from "@/components/closeout-submit-form";
import { JobInsurancePanel } from "@/components/job-insurance-panel";
import { JobLiensPanel } from "@/components/job-liens-panel";
import { JobPermits, RequestPermitDialog } from "@/components/job-permits";
import { JobPayAtClosePanel } from "@/components/job-pay-at-close-panel";
import { JobPaperTab } from "@/components/job-paper-tab";
import { JobStormChip } from "@/components/job-storm-chip";
import { claimTotals, type ClaimStatus } from "@/lib/insurance";
import {
  LIEN_STATUS_LABELS,
  isoDateFromLocalDate,
  lienIsOpen,
  lienUrgency,
  lienUrgencyLabel,
  type LienStatus,
  type LienUrgency,
} from "@/lib/liens";
import {
  PAY_AT_CLOSE_STATUS_LABELS,
  RECOMMENDATION_LABELS,
  interviewProgress,
  payAtCloseAwaitingApproval,
  type PayAtCloseStatus,
} from "@/lib/pay-at-close";
import { AutomationRuns } from "@/components/automation-runs";
import { PaperArchiveButton } from "@/components/paper-archive-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { TradesMenu } from "@/components/trades-field";
import { EstimateStatusBadge, InvoiceStatusBadge } from "@/components/status-badge";
import { useCrm } from "@/lib/crm-store";
import { formatCurrencyFull, formatDate, formatInboxTime, formatPhone, localYmd } from "@/lib/format";
import { telHref } from "@/lib/card";
import { sortPhotos } from "@/lib/photos-feed";
import { mailHref } from "@/lib/job-emails";
import { assignedCrewPatch, isDeletedJob, jobAddress, jobRecordHref, mapsUrl, primaryHomeownerPatch, uniqueIds, uniqueNames } from "@/lib/job-record";
import {
  canReviewJobCodes,
  isJobCodeReviewTask,
  parseJobCodeReviewNotes,
  suggestedJobCode,
  existingRecordCodes,
} from "@/lib/job-code";
import {
  isWaitingOnPm,
  itemTitle,
  jobDocumentHref,
  jobFinancialDocs,
  latestReturnNote,
  reviewItemStatus,
} from "@/lib/qb-review";
import { createPhotoReport } from "@/lib/photo-report";
import { livePhotos, primaryJobPhoto } from "@/lib/photo-trash";
import { shareUrl } from "@/lib/share";
import { leadSourceChoices, leadSourceLabel } from "@/lib/leads";
import { derivedInvoiceStatus, invoiceBalance } from "@/lib/money";
import {
  CHANGE_ORDER_STATUS_LABELS,
  changeOrderTotals,
  linesForChangeOrder,
  soldWithChangeOrders,
} from "@/lib/change-orders";
import { estimatesOnJob } from "@/lib/estimate-job";
import { amountForEstimate, featuredEstimateForJob, jobSoldAmount } from "@/lib/estimate-totals";
import { jobProfitAndLoss } from "@/lib/job-financials";
import { hasEstimateSignature } from "@/lib/estimate-signature";
import { workMarket } from "@/lib/market";
import { displayNextStep, nextStepFor, nextStepWhen, readNextStepFacts, type NextStepId } from "@/lib/next-steps";
import { WORK_COLUMNS, WORK_COLUMN_LABELS, workColumnFor, type WorkColumn } from "@/lib/work-board";
import { COURSE } from "@/lib/training/engine";
import { recommendedChapterIds } from "@/lib/training/recommend";
import {
  ESTIMATE_STATUS_LABELS,
  JOB_MARKET_LABELS,
  type Job,
  type LeadSource,
  type PageTemplateId,
  type PhotoPageLayout,
  type ScheduleEvent,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { PhotoReportBuilder } from "@/components/photo-report-builder";
import { PhotoChecklistBadge } from "@/components/photo-checklist-view";
import { useJobPhotoChecklist } from "@/components/job-photo-checklist";
import { confirmWorkColumnMove } from "@/lib/photo-checklist-client";
import { photoChecklistDetail, type ChecklistProgress } from "@/lib/photo-checklist";
import { canSubmitProjectCloseout } from "@/lib/commission-closeout";
import {
  canCreateEstimates,
  canCreatePages,
  canDeleteJobs,
  canEditPages,
  canManageCompanyCamMapping,
  canManageJobPhotos,
  canRequestPayAtClose,
  canViewInsurance,
  canViewLiens,
  canViewPayAtClose,
  canViewJobPaper,
  canViewProjectFinancials,
  canViewTraining,
} from "@/lib/visibility";
import { useStartEstimate } from "@/lib/start-estimate";
import { useStartMaterialOrder } from "@/lib/start-material-order";
import { materialOrderLinesFor, materialOrderTotal } from "@/lib/material-orders";
import { archivedPaper, livePaper } from "@/lib/paper-archive";
import { MaterialOrderFromTemplateDialog } from "@/components/material-order-from-template-dialog";
import { JobCalendarPanel } from "@/components/job-calendar";
import { JobEventDialog } from "@/components/job-event-dialog";
import { eventsOnJob, splitJobEvents } from "@/lib/job-event";
import { JobNewMenu } from "@/components/job-new-menu";
import { PayAtCloseInterviewDialog } from "@/components/pay-at-close-interview";
import { JobRelatedContacts } from "@/components/job-related-contacts";
import { JobTagField } from "@/components/job-tag-field";
import { jobTagSuggestions } from "@/lib/job-tags";

const JOB_TABS = ["overview", "calendar", "photos", "files", "dropbox", "insurance", "liens", "pay-at-close", "financials", "closeout", "paper"] as const;
type JobTab = (typeof JOB_TABS)[number];

function parseJobTab(raw: string | null): JobTab {
  const value = raw === "pages" ? "files" : raw;
  return JOB_TABS.includes(value as JobTab) ? (value as JobTab) : "overview";
}

function copyText(value: string, label: string) {
  if (!value) return;
  void navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copied.`),
    () => toast.error("Could not copy.")
  );
}

function JobSection({
  title,
  meta,
  defaultOpen = true,
  actions,
  children,
}: {
  title: string;
  meta?: ReactNode;
  defaultOpen?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b">
      <div className="flex items-center gap-2 py-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronDown
            className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
          />
          <span className="text-[11px] font-semibold tracking-[0.16em] text-foreground uppercase">
            {title}
          </span>
          {meta != null ? (
            <span className="ml-auto text-xs font-normal tracking-normal text-muted-foreground normal-case">
              {meta}
            </span>
          ) : null}
        </button>
        {actions}
      </div>
      {open ? <div className="pb-4">{children}</div> : null}
    </section>
  );
}

function personInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
}

function formatJobRange(start?: string | null, end?: string | null) {
  if (!start && !end) return "";
  if (start && end) {
    const left = new Date(`${start.slice(0, 10)}T12:00:00`);
    const right = new Date(`${end.slice(0, 10)}T12:00:00`);
    if (
      !Number.isNaN(left.getTime()) &&
      !Number.isNaN(right.getTime()) &&
      left.getFullYear() === right.getFullYear() &&
      left.getMonth() === right.getMonth()
    ) {
      const month = left.toLocaleDateString("en-US", { month: "short" });
      return `${month} ${left.getDate()} – ${right.getDate()}, ${right.getFullYear()}`;
    }
    return `${formatDate(start)} – ${formatDate(end)}`;
  }
  return formatDate(start || end);
}

const COLUMN_PILL: Record<WorkColumn, string> = {
  lead: "border-amber-200 bg-amber-50 text-amber-950",
  inspection: "border-cyan-200 bg-cyan-50 text-cyan-950",
  proposal_sent: "border-sky-200 bg-sky-50 text-sky-950",
  supplementing: "border-blue-200 bg-blue-50 text-blue-950",
  in_progress: "border-emerald-200 bg-emerald-50 text-emerald-950",
  punch: "border-orange-200 bg-orange-50 text-orange-950",
  complete: "border-emerald-200 bg-emerald-50 text-emerald-950",
  on_hold: "border-zinc-200 bg-zinc-100 text-zinc-800",
  unqualified: "border-rose-200 bg-rose-50 text-rose-900",
  lost: "border-rose-200 bg-rose-50 text-rose-900",
  deleted: "border-zinc-300 bg-zinc-100 text-zinc-700",
};

const COLUMN_DOT: Record<WorkColumn, string> = {
  lead: "bg-amber-500",
  inspection: "bg-cyan-600",
  proposal_sent: "bg-sky-500",
  supplementing: "bg-blue-500",
  in_progress: "bg-emerald-500",
  punch: "bg-orange-500",
  complete: "bg-emerald-600",
  on_hold: "bg-zinc-400",
  unqualified: "bg-rose-400",
  lost: "bg-rose-600",
  deleted: "bg-zinc-500",
};

function WorkRow({
  label,
  action,
  children,
  id,
}: {
  label: string;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <div id={id} className="grid items-start gap-2 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto] sm:items-center">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="min-w-0 text-sm">{children}</div>
      <div className="flex flex-wrap justify-end gap-1">{action}</div>
    </div>
  );
}

const quietSelect =
  "h-auto w-full justify-end border-0 bg-transparent p-0 shadow-none hover:bg-transparent dark:bg-transparent";

const pillSelect =
  "h-7 w-auto gap-1 rounded-full border bg-background px-2.5 text-xs font-medium shadow-none";

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 py-2.5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="min-w-0 text-right text-sm">{children}</div>
    </div>
  );
}

type SummaryTone = "warn" | "bad" | "idle" | "good";

const SUMMARY_TONE: Record<SummaryTone, string> = {
  warn: "bg-amber-100 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100",
  bad: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-100",
  idle: "bg-muted text-muted-foreground",
  good: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100",
};

function SummaryCard({
  eyebrow,
  title,
  detail,
  chip,
  tone,
  href,
  onClick,
}: {
  eyebrow: string;
  title: string;
  detail: ReactNode;
  chip: string;
  tone: SummaryTone;
  href?: string;
  onClick?: () => void;
}) {
  const interactive = Boolean(href || onClick);
  const className = cn(
    "flex h-full min-w-0 w-full flex-col rounded-[12px] border bg-card p-3 text-left @min-[32rem]/job-overview:w-auto @min-[32rem]/job-overview:flex-1 @min-[52rem]/job-overview:p-3.5",
    interactive && "transition-colors hover:bg-muted/40",
  );
  const body = (
    <>
      <p className="text-[11px] leading-tight font-semibold tracking-[0.14em] text-muted-foreground uppercase">{eyebrow}</p>
      <p className="mt-2 text-sm leading-snug font-semibold @min-[52rem]/job-overview:text-base">{title}</p>
      <div className="mt-1 line-clamp-3 text-sm leading-snug text-muted-foreground">{detail}</div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <span className={cn("inline-flex max-w-[78%] truncate rounded-full px-2 py-0.5 text-xs font-medium", SUMMARY_TONE[tone])}>
          {chip}
        </span>
        {interactive ? <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
      </div>
    </>
  );
  if (href) return <Link href={href} className={className}>{body}</Link>;
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    );
  }
  return <div className={className}>{body}</div>;
}

function NextStepIcon({ id }: { id?: NextStepId }) {
  const Icon =
    id === "text"
      ? MessageSquare
      : id === "schedule"
        ? Calendar
        : id === "estimate" || id === "send" || id === "supplement" || id === "follow_up"
          ? FileText
          : id === "production" || id === "punch" || id === "resume"
            ? Hammer
            : id === "closeout" || id === "sold" || id === "warranty"
              ? ClipboardCheck
              : Phone;
  return <Icon className="size-4" aria-hidden />;
}

function isCallbackTask(title: string) {
  return /^call\b.*\bback$/i.test(title.trim());
}

function estimateChip(estimate: { status: string; signatureImage?: string | null } | undefined): { label: string; tone: SummaryTone } {
  if (!estimate) return { label: "None", tone: "idle" };
  if (hasEstimateSignature(estimate) || estimate.status === "accepted") return { label: "Signed", tone: "good" };
  if (estimate.status === "declined") return { label: "Declined", tone: "bad" };
  return { label: "Needs signature", tone: "warn" };
}

function photoChip(progress: ChecklistProgress, loading: boolean): { label: string; tone: SummaryTone } {
  if (loading) return { label: "Checking", tone: "idle" };
  if (progress.complete) return { label: "Complete", tone: "good" };
  if (progress.required > 0) return { label: "Missing", tone: "bad" };
  return { label: "None", tone: "idle" };
}

function insuranceChip(status: ClaimStatus): { label: string; tone: SummaryTone } {
  if (status === "denied") return { label: "Denied", tone: "bad" };
  if (status === "closed") return { label: "Closed", tone: "good" };
  if (status === "approved" || status === "depreciation") return { label: "Approved", tone: "good" };
  return { label: "Open", tone: "warn" };
}

function lienChip(status: LienStatus, urgency: LienUrgency): { label: string; tone: SummaryTone } {
  if (urgency === "overdue") return { label: "Overdue", tone: "bad" };
  if (urgency === "due_soon") return { label: "Due", tone: "warn" };
  if (status === "not_needed") return { label: "Off", tone: "idle" };
  if (status === "paid" || status === "released") return { label: LIEN_STATUS_LABELS[status], tone: "good" };
  return { label: LIEN_STATUS_LABELS[status], tone: "warn" };
}

function payAtCloseChip(status: PayAtCloseStatus): { label: string; tone: SummaryTone } {
  switch (status) {
    case "paid":
      return { label: "Paid", tone: "good" };
    case "approved":
      return { label: "Approved", tone: "good" };
    case "declined":
      return { label: "Declined", tone: "bad" };
    case "fell_through":
      return { label: "Fell through", tone: "bad" };
    case "awaiting_close":
      return { label: "At closing", tone: "warn" };
    case "in_progress":
      return { label: "In progress", tone: "warn" };
    default:
      return { label: "Screening", tone: "idle" };
  }
}

function NextStepBanner({
  title,
  when,
  hint,
  icon,
  callHref,
  callLabel,
  onSecondary,
  secondaryLabel,
  onAllTasks,
}: {
  title: string;
  when: string;
  hint?: string;
  icon?: ReactNode;
  callHref?: string;
  callLabel?: string;
  onSecondary?: () => void;
  secondaryLabel?: string;
  onAllTasks?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[12px] bg-rose-50 px-3.5 py-3 @min-[36rem]/job-overview:flex-row @min-[36rem]/job-overview:items-center dark:bg-rose-950/40">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/80 dark:text-rose-100">
          {icon ?? <Phone className="size-4" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-rose-700 uppercase dark:text-rose-300">
            Next step · {when}
          </p>
          <p className="mt-0.5 truncate text-base font-semibold text-rose-950 dark:text-rose-50">{title}</p>
          {hint ? <p className="truncate text-sm text-rose-900/75 dark:text-rose-200/80">{hint}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {callHref ? (
          <Button
            nativeButton={false}
            size="sm"
            className="rounded-lg bg-rose-700 text-white hover:bg-rose-800"
            render={<a href={callHref} />}
            aria-label={callLabel || "Call now"}
          >
            Call now
          </Button>
        ) : null}
        {onSecondary ? (
          <Button type="button" size="sm" variant="outline" className="rounded-lg bg-card" onClick={onSecondary}>
            {secondaryLabel}
          </Button>
        ) : null}
        {onAllTasks ? (
          <button
            type="button"
            onClick={onAllTasks}
            className="inline-flex items-center gap-0.5 px-1 text-sm font-medium text-rose-950 hover:underline dark:text-rose-50"
          >
            All tasks
            <ChevronRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PeopleChips({
  names,
  onRemove,
  onAdd,
  options,
  empty,
}: {
  names: string[];
  onRemove: (name: string) => void;
  onAdd: (name: string) => void;
  options: string[];
  empty: string;
}) {
  const remaining = options.filter((name) => !names.includes(name));
  return (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {names.length === 0 ? <span className="text-muted-foreground">{empty}</span> : null}
      {names.map((name) => (
        <Badge key={name} variant="secondary" className="gap-1 pr-1">
          {name}
          <button
            type="button"
            className="rounded-sm p-0.5 hover:bg-foreground/10"
            onClick={() => onRemove(name)}
            aria-label={`Remove ${name}`}
          >
            <XIcon className="size-3" />
          </button>
        </Badge>
      ))}
      {remaining.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" className="size-6" />}>
            <Plus className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 min-w-44 overflow-auto">
            {remaining.map((name) => (
              <DropdownMenuItem key={name} onClick={() => onAdd(name)}>
                {name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

export function JobRecord({
  job,
  className,
  onClose,
  expanded,
  onToggleExpand,
}: {
  job: Job;
  className?: string;
  onClose?: () => void;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  const crm = useCrm();
  const descriptionRef = useRef(job.description);
  const crmRef = useRef(crm);
  useEffect(() => {
    descriptionRef.current = job.description;
    crmRef.current = crm;
  }, [crm, job.description]);
  useEffect(() => {
    const id = job.id;
    return () => {
      const field = document.getElementById(`job-description-${id}`);
      if (!(field instanceof HTMLTextAreaElement) || field.dataset.edited !== "true") return;
      if (field.value === descriptionRef.current) return;
      void crmRef.current.updateJob(id, { description: field.value });
    };
  }, [job.id]);
  const router = useRouter();
  const searchParams = useSearchParams();
  const startEstimateFlow = useStartEstimate();
  const { prompt: startEstimate, pending: estimatePending } = startEstimateFlow;
  const { start: startMaterialOrder, pending: materialPending } = useStartMaterialOrder();
  const [changePending, setChangePending] = useState(false);
  const seatRole = crm.effectiveStaff?.role;
  const showFinancials = canViewProjectFinancials(seatRole);
  const showPaper = canViewJobPaper(seatRole);
  const showInsurance = canViewInsurance(seatRole);
  const showLiens = canViewLiens(seatRole);
  const showPayAtClose = canViewPayAtClose(seatRole);
  const allowPayAtCloseRequest = canRequestPayAtClose(seatRole);
  const payAtClose = (crm.jobPayAtClose ?? []).find((item) => item.jobId === job.id);
  const lienFile = (crm.jobLiens ?? []).find((item) => item.jobId === job.id);
  const lienToday = isoDateFromLocalDate(new Date());
  const lienLabel = lienFile ? lienUrgencyLabel(lienFile, lienToday) : null;
  const lienTone = lienFile ? lienUrgency(lienFile, lienToday) : "none";
  const lienOpen = Boolean(lienFile && lienIsOpen(lienFile.status));
  const claim = (crm.jobInsurance ?? []).find((item) => item.jobId === job.id);
  // The tab and overview card only appear once a request has been started from New.
  const payAtCloseStarted = showPayAtClose && payAtClose != null;
  const allowEstimates = canCreateEstimates(seatRole);
  const allowPages = canCreatePages(seatRole);
  const editPages = canEditPages(seatRole);
  const allowCompanyCamMap = canManageCompanyCamMapping(seatRole);
  const showTraining = canViewTraining(seatRole);
  const managePhotos = canManageJobPhotos(seatRole);
  const closeout = (crm.commissionCloseouts ?? []).find((item) => item.jobId === job.id) ?? null;
  const showCloseout = showFinancials && closeout != null;
  // Dropbox lives inside Files now; old ?tab=dropbox links (and the Dropbox OAuth return) land there.
  const rawTab = parseJobTab(searchParams.get("tab"));
  const requestedTab = rawTab === "dropbox" ? "files" : rawTab;
  // Insurance and Liens only take a tab once the job has one (or someone opens it from New).
  const showInsuranceTab = showInsurance && (claim != null || requestedTab === "insurance");
  const showLiensTab = showLiens && (lienFile != null || requestedTab === "liens");
  const tab =
    (requestedTab === "financials" && !showFinancials) ||
    (requestedTab === "paper" && !showPaper) ||
    (requestedTab === "insurance" && !showInsurance) ||
    (requestedTab === "liens" && !showLiens) ||
    (requestedTab === "pay-at-close" && !payAtCloseStarted) ||
    (requestedTab === "closeout" && !showCloseout)
      ? "overview"
      : requestedTab;
  const [addressOpen, setAddressOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoViewOpen, setPhotoViewOpen] = useState(false);
  const [headerPhotoId, setHeaderPhotoId] = useState<string | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [payAtCloseInterviewOpen, setPayAtCloseInterviewOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [materialTemplateOpen, setMaterialTemplateOpen] = useState(false);
  const [activityFocus, setActivityFocus] = useState(0);
  const [reportId, setReportId] = useState<string | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  const [pageCreateOpen, setPageCreateOpen] = useState(false);
  const [pageCreating, setPageCreating] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [street, setStreet] = useState(job.street);
  const [city, setCity] = useState(job.city);
  const [state, setState] = useState(job.state);
  const [postalCode, setPostalCode] = useState(job.postalCode);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeDraft, setCodeDraft] = useState(job.code);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [permitRequestOpen, setPermitRequestOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ScheduleEvent | null>(null);
  const [eventDay, setEventDay] = useState<string | undefined>(undefined);
  const [calendarFocus, setCalendarFocus] = useState<{ day: string; nonce: number } | null>(null);
  const [closeoutFormOpen, setCloseoutFormOpen] = useState(false);

  const canTrash = canDeleteJobs(crm.viewer) && !crm.impersonatedStaff;
  const deleted = isDeletedJob(job);

  function setJobTab(next: JobTab) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    const qs = params.toString();
    router.replace(qs ? `/jobs?${qs}` : "/jobs", { scroll: false });
  }

  function promptJobEstimate() {
    if (!allowEstimates) return;
    startEstimate({
      jobId: job.id,
      opportunityId: job.opportunityId,
      contactId: job.primaryContactId,
      clientId: job.clientId,
    });
  }

  async function startChangeOrder() {
    if (deleted || changePending) return;
    setChangePending(true);
    try {
      const created = await crm.addChangeOrder(job.id);
      router.push(`/change-orders/${created.id}`);
    } catch {
      // The store already explains a missing signed estimate.
    } finally {
      setChangePending(false);
    }
  }

  function openNew(kind: "estimate" | "invoice" | "interaction" | "expense" | "materials" | "pay-at-close") {
    if (deleted) return;
    if (kind === "pay-at-close") {
      if (!showPayAtClose || !allowPayAtCloseRequest) return;
      const existing = (crm.jobPayAtClose ?? []).find((item) => item.jobId === job.id);
      // A submitted interview opens the file; anything else resumes the interview.
      if (existing && interviewProgress(existing).submitted) {
        setJobTab("pay-at-close");
        return;
      }
      setPayAtCloseInterviewOpen(true);
      return;
    }
    if (kind === "estimate") {
      if (!allowEstimates) return;
      if (showPaper) setJobTab("paper");
      promptJobEstimate();
      return;
    }
    if (kind === "materials") {
      if (showPaper) setJobTab("paper");
      void startMaterialOrder(job.id);
      return;
    }
    if (kind === "invoice") {
      if (!showFinancials) return;
      if (showPaper) setJobTab("paper");
      setInvoiceOpen(true);
      return;
    }
    if (kind === "expense") {
      if (!showFinancials) return;
      setJobTab("financials");
      setExpenseOpen(true);
      return;
    }
    setJobTab("overview");
    window.setTimeout(() => setActivityFocus((value) => value + 1), 50);
  }

  function openJobEvent(day?: string, existing?: ScheduleEvent | null) {
    setEditingEvent(existing ?? null);
    setEventDay(existing ? undefined : day);
    setEventOpen(true);
  }

  const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
  const referralSource = job.leadSource || opportunity?.leadSource || "";
  const referralLabel =
    referralSource === "referral" || referralSource === "realtor"
      ? opportunity?.referralName?.trim() ||
        (opportunity?.referralContactId ? (crm.getContact(opportunity.referralContactId)?.name ?? "") : "")
      : "";
  const payAtCloseHighFlags = (payAtClose?.report?.flags ?? []).filter((flag) => flag.severity === "high").length;
  const claimMath = claim ? claimTotals(claim) : null;
  const client = crm.getClient(job.clientId);
  const primary = crm.getContact(job.primaryContactId);
  const photos = livePhotos(crm.photos, job.id);
  const photoChecklist = useJobPhotoChecklist(job.id, job.trades, photos);
  const gallery = sortPhotos(photos, "newest");
  const reports = crm.photoReports.filter((report) => report.jobId === job.id);
  const openReport = reportId ? reports.find((report) => report.id === reportId) : undefined;
  const hero = primaryJobPhoto(crm.photos, job);
  const shownPhoto = hero ?? photos[0] ?? null;
  const headerPhoto = gallery.find((item) => item.id === headerPhotoId) ?? shownPhoto;
  const address = jobAddress(job);
  const cityLine = [job.city, [job.state, job.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const jobFiles = (crm.jobFiles ?? []).filter((file) => file.jobId === job.id);
  const fileCount = jobFiles.length + reports.length;
  // The Files tab also lists vendor bills and measurement reports, so its count matches the "All" pill inside.
  const filesTabCount =
    fileCount +
    (crm.eagleviewOrders ?? []).filter((order) => order.jobId === job.id).length +
    (showFinancials ? crm.expenses.filter((expense) => expense.jobId === job.id).length : 0);
  const jobEstimates = estimatesOnJob(job, crm.estimates);
  const jobInvoices = crm.invoices.filter((invoice) => invoice.jobId === job.id);
  const jobMaterialOrders = (crm.materialOrders ?? []).filter((order) => order.jobId === job.id);
  const estimates = livePaper(jobEstimates);
  const invoices = livePaper(jobInvoices);
  const materialOrders = livePaper(jobMaterialOrders);
  const archivedEstimates = archivedPaper(jobEstimates);
  const archivedInvoices = archivedPaper(jobInvoices);
  const archivedMaterialOrders = archivedPaper(jobMaterialOrders);
  const financialDocs = jobFinancialDocs(job.id, {
    invoices: crm.invoices,
    expenses: crm.expenses,
    payments: crm.payments,
  });
  const returnedDocs = financialDocs.filter((item) => isWaitingOnPm(reviewItemStatus(item)));
  const activities = crm.activities.filter(
    (activity) =>
      (activity.entityType === "job" && activity.entityId === job.id) ||
      (job.opportunityId &&
        activity.entityType === "opportunity" &&
        activity.entityId === job.opportunityId)
  );
  const tasks = crm.tasks.filter((task) => task.relatedType === "job" && task.relatedId === job.id);
  const actor = crm.effectiveStaff;
  const canSendCloseout =
    !deleted &&
    Boolean(actor) &&
    canSubmitProjectCloseout({
      role: actor?.role,
      title: actor?.title,
      viewerName: actor?.name ?? "",
      viewerStaffId: actor?.id,
      projectManager: job.projectManager,
      ownerStaffId: job.ownerStaffId,
    }) &&
    (!closeout || closeout.status === "returned");
  const canEditCode = canReviewJobCodes(crm.effectiveStaff?.role);
  const codeReviewTask = tasks.find((task) => !task.completed && isJobCodeReviewTask(task));
  const codeReview = codeReviewTask ? parseJobCodeReviewNotes(codeReviewTask.notes) : null;
  const suggestedCode = codeReview
    ? codeReview.suggestedCode ||
      suggestedJobCode(
        job.projectManager || codeReview.toName,
        job.code,
        existingRecordCodes([...crm.jobs, ...crm.opportunities]),
      )
    : "";
  const tagSuggestions = useMemo(
    () => jobTagSuggestions(crm.jobs.map((item) => item.tags ?? [])),
    [crm.jobs],
  );
  const pmOptions = [
    ...crm.staff.filter((member) => !member.locked),
    ...(job.projectManager && !crm.staff.some((member) => member.name === job.projectManager)
      ? [{ id: `pm-${job.id}`, name: job.projectManager, locked: false }]
      : []),
  ];
  const books = showFinancials
    ? jobProfitAndLoss({
        job,
        invoices: crm.invoices,
        invoiceLines: crm.invoiceLines,
        payments: crm.payments,
        expenses: crm.expenses,
        basis: "accrual",
      })
    : null;
  const soldFor = soldWithChangeOrders(
    job,
    crm.estimates,
    crm.estimateLines,
    crm.changeOrders ?? [],
    crm.changeOrderLines ?? [],
  );
  const jobChangeOrders = (crm.changeOrders ?? []).filter((order) => order.jobId === job.id);
  const draftEstimateTotal = estimates
    .filter((estimate) => estimate.status === "draft")
    .reduce(
      (sum, estimate) => sum + amountForEstimate(estimate, crm.estimateLines, workMarket(job, opportunity)),
      0,
    );
  const featuredEstimate = featuredEstimateForJob(estimates);
  const hintTask = [...tasks, ...crm.tasks.filter(
    (task) =>
      !task.completed &&
      Boolean(opportunity) &&
      task.relatedType === "opportunity" &&
      task.relatedId === opportunity?.id,
  )]
    .filter((task) => !task.completed && !isCallbackTask(task.title))
    .sort((left, right) => (left.dueAt || "z").localeCompare(right.dueAt || "z"))[0];
  const pipelineColumn = workColumnFor(job, opportunity);
  const step = nextStepFor(
    readNextStepFacts({
      job,
      opportunity: opportunity ?? null,
      estimates,
      events: crm.events ?? [],
      messages: crm.messages ?? [],
      activities,
      claimStatus: claim?.status ?? null,
      photoCount: photos.length,
      firstName: (primary?.name || "").trim().split(/\s+/)[0] || "",
      address: job.street || address,
    }),
  );
  const savedTitle = displayNextStep(opportunity?.nextStep);
  const nextStepTitle = savedTitle || step?.title || WORK_COLUMN_LABELS[pipelineColumn];
  const taskHint = hintTask
    ? [hintTask.title.trim(), hintTask.dueAt ? formatDate(hintTask.dueAt) : ""].filter(Boolean).join(" · ")
    : "";
  const nextStepDetail = taskHint || (savedTitle ? "" : step?.detail || "");
  const nextStepAction = deleted || !step?.action ? undefined : step.id === "call" ? "Log call" : step.action;
  const markTask = step?.id === "call" ? undefined : hintTask;
  const nextStepHref =
    deleted || step?.id !== "text" || !primary ? undefined : `/messages?job=${job.id}&contact=${primary.id}`;
  const hasWork =
    estimates.length + invoices.length + tasks.length + materialOrders.length + jobChangeOrders.length > 0;
  const dateRange = formatJobRange(job.startDate, job.substantialCompletion);
  const homeownerName = primary?.name || client?.name || crm.customerName(job) || "Add a homeowner";
  const partyLabel = client && primary ? "Contact" : client ? "Customer" : "Homeowner";
  const latestPage = reports[0];
  const jobMail = (crm.gmailMessages ?? [])
    .filter((message) => message.jobId === job.id)
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  async function logCall() {
    const name = primary?.name?.trim();
    const ok = await crm.addActivity({
      entityType: "job",
      entityId: job.id,
      type: "call",
      body: name ? `Called ${name}.` : "Called.",
    });
    if (ok) toast.success(name ? `Logged a call with ${name}.` : "Call logged.");
  }

  function setPrimaryHomeowner(contactId: string) {
    if (deleted) return;
    const next = primaryHomeownerPatch(job, contactId);
    if (!next) return;
    patch(next);
    if (opportunity && opportunity.primaryContactId !== contactId) {
      void crm.updateOpportunity(opportunity.id, { primaryContactId: contactId });
    }
    const name = crm.getContact(contactId)?.name?.trim();
    toast.success(name ? `${name} is now the primary homeowner.` : "Primary homeowner updated.");
  }

  function addRelatedContact(contactId: string) {
    return crm.updateJob(job.id, {
      relatedContactIds: uniqueIds([...(job.relatedContactIds ?? []), contactId]),
    });
  }

  function removeRelatedContact(contactId: string) {
    return crm.updateJob(job.id, {
      relatedContactIds: (job.relatedContactIds ?? []).filter((id) => id !== contactId),
      subcontractorIds: (job.subcontractorIds ?? []).filter((id) => id !== contactId),
    });
  }

  async function createRelatedContact(input: {
    name: string;
    phone: string;
    email: string;
    title: string;
    isReferralPartner: boolean;
  }) {
    try {
      const created = await crm.addContact({
        clientId: null,
        name: input.name,
        title: input.title,
        email: input.email,
        phone: input.phone,
        ownerStaffId: crm.user.staffId,
        isReferralPartner: input.isReferralPartner,
        listingWatchUrl: "",
        listingWatchEnabled: false,
      });
      const ok = await crm.updateJob(job.id, {
        relatedContactIds: uniqueIds([...(job.relatedContactIds ?? []), created.id]),
      });
      return ok ? "added" : "created";
    } catch {
      return "failed";
    }
  }

  async function startPage(template: PageTemplateId, photoLayout: PhotoPageLayout) {
    if (!allowPages) return;
    setPageCreating(true);
    try {
      const created = await crm.addPhotoReport(
        createPhotoReport({
          job,
          customer: crm.customerName(job),
          photos,
          author: crm.user.name,
          template,
          photoLayout,
          opportunity,
        }),
      );
      setPageCreateOpen(false);
      setReportId(created.id);
    } finally {
      setPageCreating(false);
    }
  }

  function patch(next: Partial<Job>) {
    void crm.updateJob(job.id, next);
  }

  function assignProjectManager(name: string) {
    const member = crm.staff.find((item) => item.name === name);
    patch({
      projectManager: name,
      ownerStaffId: member?.id || job.ownerStaffId,
      assigned: uniqueNames([name, ...(job.assigned ?? [])]),
    });
  }

  async function decideCode(decision: "redo" | "keep" | "change", code?: string) {
    setReviewBusy(true);
    try {
      const ok = await crm.decideJobCodeReview(job.id, decision, code);
      if (ok) setCodeOpen(false);
    } finally {
      setReviewBusy(false);
    }
  }

  function saveAddress() {
    const location =
      [street.trim(), [city.trim(), state.trim()].filter(Boolean).join(", "), postalCode.trim()]
        .filter(Boolean)
        .join(", ") || job.location;
    patch({
      street: street.trim(),
      city: city.trim(),
      state: state.trim(),
      postalCode: postalCode.trim(),
      location,
    });
    setAddressOpen(false);
    toast.success("Job site saved.");
  }

  async function duplicateJob() {
    if (deleted || duplicating) return;
    setDuplicating(true);
    try {
      const created = await crm.addJob({
        name: job.name,
        opportunityId: null,
        clientId: job.clientId,
        primaryContactId: job.primaryContactId,
        status: job.status,
        contractValue: job.contractValue,
        startDate: job.startDate,
        substantialCompletion: job.substantialCompletion,
        superintendent: job.superintendent,
        projectManager: job.projectManager,
        location: job.location,
        description: job.description,
        tags: job.tags,
        street: job.street,
        city: job.city,
        state: job.state,
        postalCode: job.postalCode,
        lat: job.lat,
        lng: job.lng,
        salesRep: job.salesRep,
        assigned: job.assigned,
        subcontractorIds: job.subcontractorIds,
        relatedContactIds: job.relatedContactIds,
        customFields: job.customFields,
        projectType: job.projectType,
        leadSource: job.leadSource,
        market: job.market,
        trades: job.trades,
        otherTradeName: job.otherTradeName,
      });
      toast.success(`Duplicated as ${created.code}.`);
      router.replace(jobRecordHref(created.id), { scroll: false });
    } catch {
      // addJob already reports the failure.
    } finally {
      setDuplicating(false);
    }
  }

  // One obvious next move for the stage the job is in; everything else stays in New.
  const nextStep: { label: string; icon: typeof FileText; run: () => void } | null =
    deleted
      ? null
      : pipelineColumn === "lead" && allowEstimates && estimates.length === 0
        ? { label: "Write estimate", icon: FileText, run: () => openNew("estimate") }
        : pipelineColumn === "complete" && canSendCloseout && !closeout
          ? { label: "Send for closeout", icon: Send, run: () => openCloseoutForm() }
          : null;

  function openCloseoutForm() {
    if (!expanded) onToggleExpand?.();
    setCloseoutFormOpen(true);
  }

  if (closeoutFormOpen) {
    return (
      <div className={cn("flex h-full min-h-0 flex-col", className)}>
        <CloseoutSubmitForm
          job={job}
          onCancel={() => setCloseoutFormOpen(false)}
          onClose={onClose}
          onSubmitted={() => {
            setCloseoutFormOpen(false);
            setJobTab("closeout");
          }}
        />
      </div>
    );
  }

  const jobEvents = eventsOnJob(crm.events ?? [], job.id);
  const upcomingJobEvents = splitJobEvents(jobEvents).upcoming;

  const newMenu = !deleted ? (
    <JobNewMenu
      pending={estimatePending || materialPending || changePending}
      showEstimate={allowEstimates}
      showChangeOrder={allowEstimates}
      onChangeOrder={() => void startChangeOrder()}
      showInvoice={showFinancials}
      showMaterialOrder={showPaper}
      showExpense={showFinancials}
      onEstimate={() => openNew("estimate")}
      onInvoice={() => openNew("invoice")}
      onMaterialOrder={() => openNew("materials")}
      onMaterialTemplate={() => setMaterialTemplateOpen(true)}
      onInteraction={() => openNew("interaction")}
      onExpense={() => openNew("expense")}
      onEvent={() => openJobEvent()}
      showPayAtClose={showPayAtClose && allowPayAtCloseRequest}
      payAtCloseStarted={Boolean(payAtClose)}
      onPayAtClose={() => openNew("pay-at-close")}
      onRequestPermit={() => setPermitRequestOpen(true)}
      onInsurance={showInsurance && !claim && !deleted ? () => setJobTab("insurance") : undefined}
      onLien={showLiens && !lienFile && !deleted ? () => setJobTab("liens") : undefined}
      onCloseout={canSendCloseout ? openCloseoutForm : undefined}
      closeoutReturned={closeout?.status === "returned"}
    />
  ) : null;

  return (
    <div className={cn("flex h-full min-h-0 flex-col bg-background", className)}>
      <div className="shrink-0 px-4 pt-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {job.code ? (
              <button
                type="button"
                className="inline-flex h-7 items-center gap-1.5 rounded-full border bg-card px-2.5 font-mono text-xs"
                onClick={() => copyText(job.code, "Job code")}
              >
                {job.code}
                <Copy className="size-3 text-muted-foreground" />
              </button>
            ) : null}
            <Select
              value={pipelineColumn}
              disabled={deleted}
              onValueChange={(value) => {
                if (!value || deleted) return;
                const column = value as WorkColumn;
                if (column === pipelineColumn || column === "deleted") return;
                void (async () => {
                  const proceed = await confirmWorkColumnMove({
                    jobId: job.id,
                    column,
                    companyId: crm.user.companyId,
                    trades: job.trades,
                    livePhotoIds: new Set(photos.map((photo) => photo.id)),
                  });
                  if (!proceed) return;
                  await crm.moveWork(job.id, column);
                  toast.success("Pipeline status updated.");
                })();
              }}
              items={WORK_COLUMNS.filter((column) => column !== "deleted" || pipelineColumn === "deleted").map((column) => ({
                value: column,
                label: WORK_COLUMN_LABELS[column],
              }))}
            >
              <SelectTrigger className={cn(pillSelect, "bg-card", COLUMN_PILL[pipelineColumn])} aria-label="Pipeline status">
                <span className={cn("size-1.5 rounded-full", COLUMN_DOT[pipelineColumn])} />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WORK_COLUMNS.filter((column) => column !== "deleted" || pipelineColumn === "deleted").map((column) => (
                  <SelectItem key={column} value={column}>
                    {WORK_COLUMN_LABELS[column]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {photoChecklist.schemaMissing || photoChecklist.loading ? null : (
              <PhotoChecklistBadge progress={photoChecklist.progress} onOpen={() => setJobTab("photos")} />
            )}
            <Select
              value={job.market || "residential"}
              disabled={deleted}
              onValueChange={(value) => {
                const market = value as Job["market"];
                if (market !== "residential" && market !== "commercial") return;
                patch({ market });
                if (opportunity && opportunity.market !== market) {
                  void crm.updateOpportunity(opportunity.id, { market });
                }
                if (market === "residential") {
                  for (const estimate of crm.estimates.filter(
                    (item) =>
                      item.taxRate !== 0 &&
                      (item.jobId === job.id ||
                        (job.opportunityId && item.opportunityId === job.opportunityId)),
                  )) {
                    void crm.updateEstimate(estimate.id, { taxRate: 0 });
                  }
                }
              }}
              items={[
                { value: "residential", label: JOB_MARKET_LABELS.residential },
                { value: "commercial", label: JOB_MARKET_LABELS.commercial },
              ]}
            >
              <SelectTrigger className={cn(pillSelect, "bg-card")} aria-label="Residential">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="residential">{JOB_MARKET_LABELS.residential}</SelectItem>
                <SelectItem value="commercial">{JOB_MARKET_LABELS.commercial}</SelectItem>
              </SelectContent>
            </Select>
            <TradesMenu
              value={job.trades}
              otherName={job.otherTradeName ?? ""}
              disabled={deleted}
              emptyLabel="Add trades"
              separator=" · "
              onChange={(trades, otherTradeName) => crm.updateJob(job.id, { trades, otherTradeName })}
            />
          </div>
          <div className="flex items-center gap-1">
            {onToggleExpand ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onToggleExpand}
                aria-label={expanded ? "Shrink job window" : "Expand job window"}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="icon-sm" aria-label="More job actions" />}>
                <Ellipsis />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                {job.code ? (
                  <DropdownMenuItem onClick={() => copyText(job.code, "Job code")}>Copy job code</DropdownMenuItem>
                ) : null}
                {canEditCode && !deleted ? (
                  <DropdownMenuItem
                    onClick={() => {
                      setCodeDraft(suggestedCode || job.code);
                      setCodeOpen(true);
                    }}
                  >
                    Change code
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
            {onClose ? (
              <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
                <XIcon />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 id="job-window-title" className="font-heading text-[1.65rem] leading-tight font-medium text-balance">
              {job.name}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />
                {cityLine || address || "Add a job-site address"}
              </span>
              {job.projectManager ? (
                <span className="inline-flex items-center gap-1">
                  <User className="size-3.5" />
                  PM {job.projectManager}
                </span>
              ) : null}
              {dateRange ? (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="size-3.5" />
                  {dateRange}
                </span>
              ) : null}
            </p>
            <JobStormChip job={job} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {primary?.phone ? (
              <Button
                nativeButton={false}
                variant="outline"
                size="sm"
                className="rounded-lg bg-card"
                render={<Link href={`/messages?job=${job.id}&contact=${primary.id}`} />}
              >
                <MessageSquare data-icon="inline-start" />
                Text
              </Button>
            ) : null}
            <Button
              nativeButton={false}
              variant="outline"
              size="sm"
              className="rounded-lg bg-card"
              render={<Link href={mailHref({ job: job.id, contact: primary?.id })} />}
            >
              <Mail data-icon="inline-start" />
              Mail
            </Button>
            {nextStep ? (
              <Button type="button" size="sm" className="rounded-lg" onClick={nextStep.run}>
                <nextStep.icon data-icon="inline-start" />
                {nextStep.label}
              </Button>
            ) : null}
            {newMenu}
          </div>
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (typeof value === "string") setJobTab(parseJobTab(value));
        }}
        className="min-h-0 flex-1"
      >
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b px-4 sm:px-5">
          <TabsList variant="line" className="h-auto justify-start gap-4 overflow-visible rounded-none bg-transparent px-0 pt-3 pb-0">
            <TabsTrigger value="overview" className="flex-none px-0 after:bg-primary">Overview</TabsTrigger>
            <TabsTrigger value="calendar" className="flex-none px-0 after:bg-primary">
              Calendar
              {upcomingJobEvents.length ? (
                <span className="text-primary tabular-nums">{upcomingJobEvents.length}</span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="photos" className="flex-none px-0 after:bg-primary">
              Photos
              <span className="text-primary tabular-nums">{photos.length}</span>
            </TabsTrigger>
            <TabsTrigger value="files" className="flex-none px-0 after:bg-primary">
              Files
              <span className="text-primary tabular-nums">{filesTabCount}</span>
            </TabsTrigger>
            {showPaper ? (
              <TabsTrigger value="paper" className="flex-none px-0 after:bg-primary">
                Paper
                <span className="text-primary tabular-nums">{estimates.length + invoices.length}</span>
              </TabsTrigger>
            ) : null}
            {showInsuranceTab ? (
              <TabsTrigger value="insurance" className="flex-none px-0 after:bg-primary">
                Insurance
                {claimMath?.openCount ? (
                  <span className="text-primary tabular-nums">{claimMath.openCount}</span>
                ) : null}
              </TabsTrigger>
            ) : null}
            {showLiensTab ? (
              <TabsTrigger value="liens" className="flex-none px-0 after:bg-primary">
                Liens
                {lienOpen ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground tabular-nums">
                    1
                  </span>
                ) : null}
              </TabsTrigger>
            ) : null}
            {payAtCloseStarted ? (
              <TabsTrigger value="pay-at-close" className="flex-none px-0 after:bg-primary">
                Pay at close
                {payAtClose && payAtCloseAwaitingApproval(payAtClose) ? (
                  <span className="text-primary">Approval</span>
                ) : payAtCloseHighFlags ? (
                  <span className="text-primary tabular-nums">{payAtCloseHighFlags}</span>
                ) : null}
              </TabsTrigger>
            ) : null}
            {showFinancials ? (
              <TabsTrigger value="financials" className="flex-none px-0 after:bg-primary">Financials</TabsTrigger>
            ) : null}
            {showCloseout ? (
              <TabsTrigger value="closeout" className="flex-none px-0 after:bg-primary">
                Closeout
              </TabsTrigger>
            ) : null}
          </TabsList>
          <p className="shrink-0 pb-2 text-sm tabular-nums">
            {showFinancials && books ? (
              <>
                <span className="font-medium">{formatCurrencyFull(books.invoiced)}</span>
                <span className="text-muted-foreground"> invoiced</span>
                <span className="mx-2 text-muted-foreground"> </span>
                <span className="font-medium text-primary">{formatCurrencyFull(draftEstimateTotal)}</span>
                <span className="text-muted-foreground"> est. draft</span>
              </>
            ) : (
              <>
                <span className="font-medium">{soldFor > 0 ? formatCurrencyFull(soldFor) : "Not sold"}</span>
                <span className="text-muted-foreground">{soldFor > 0 ? " sold" : ""}</span>
              </>
            )}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {deleted ? (
            <div className="mx-4 mt-4 rounded-[12px] border bg-muted/60 px-4 py-3 sm:mx-5">
              <p className="text-sm font-medium">This job is in Deleted.</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {job.deletedBy ? `${job.deletedBy} removed it` : "Removed"}
                {job.deletedAt ? ` ${formatDate(job.deletedAt)}` : ""}.
                {job.deletedReason ? ` Reason: ${job.deletedReason}` : ""}
              </p>
            </div>
          ) : null}

          {codeReview && canEditCode && !deleted ? (
            <div className="mx-4 mt-4 rounded-[12px] border bg-primary/8 px-4 py-3 sm:mx-5">
              <p className="text-sm font-medium">
                {job.projectManager || codeReview.toName || "A new project manager"} now owns this job.
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Redo {job.code} as {suggestedCode} from their initials, keep the current code, or type a new one.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" disabled={reviewBusy} onClick={() => void decideCode("redo", suggestedCode)}>
                  {reviewBusy ? "Saving…" : `Redo as ${suggestedCode}`}
                </Button>
                <Button size="sm" variant="outline" disabled={reviewBusy} onClick={() => void decideCode("keep")}>
                  Keep {job.code}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={reviewBusy}
                  onClick={() => {
                    setCodeDraft(suggestedCode || job.code);
                    setCodeOpen(true);
                  }}
                >
                  Change
                </Button>
              </div>
            </div>
          ) : null}

          {showFinancials && returnedDocs.length > 0 ? (
            <div className="mx-4 mt-4 rounded-[12px] border bg-primary/8 px-4 py-3 sm:mx-5">
              <p className="text-sm font-medium">
                Accounting sent {returnedDocs.length} file{returnedDocs.length === 1 ? "" : "s"} back.
              </p>
              <ul className="mt-1 space-y-1">
                {returnedDocs.map((item) => {
                  const note = latestReturnNote(crm.qbReviewComments ?? [], item.kind, item.id);
                  return (
                    <li key={`${item.kind}-${item.id}`}>
                      <Link
                        href={jobDocumentHref(job.id, item.kind, item.id)}
                        className="text-sm text-primary hover:underline"
                        onClick={(event) => {
                          event.preventDefault();
                          router.replace(jobDocumentHref(job.id, item.kind, item.id), { scroll: false });
                        }}
                      >
                        {itemTitle(item)}
                        {note ? ` — ${note.body}` : ""}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div
            className={cn(
              "grid gap-6 px-4 py-5 sm:px-5 lg:items-start",
              tab !== "paper" && tab !== "files" && tab !== "liens" && tab !== "calendar" && "lg:grid-cols-[17.75rem_minmax(0,1fr)]",
            )}
          >
            {/* Paper, Files, Liens, and Calendar are full-width views. Dropbox is folded into Files. */}
            {tab === "paper" || tab === "files" || tab === "liens" || tab === "calendar" ? null : (
            <aside className="min-w-0 space-y-4">
              <section>
                <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                  {partyLabel}
                </p>
                <div className="flex items-center gap-3 rounded-[12px] border bg-card p-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-sm font-medium text-rose-700">
                    {personInitials(homeownerName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={primary ? `/contacts?contact=${primary.id}` : client ? `/clients/${client.id}` : "/contacts"}
                      className="block truncate text-sm font-medium hover:underline"
                    >
                      {homeownerName}
                    </Link>
                    {client && primary ? (
                      <Link href={`/clients/${client.id}`} className="block truncate text-xs text-muted-foreground hover:underline">
                        {client.name}
                      </Link>
                    ) : null}
                    <p className="truncate text-xs text-muted-foreground">
                      {primary?.phone ? formatPhone(primary.phone) : "No phone"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {primary?.phone ? (
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="bg-card"
                        nativeButton={false}
                        render={<a href={`tel:${primary.phone}`} />}
                        aria-label={`Call ${primary.name}`}
                      >
                        <Phone />
                      </Button>
                    ) : null}
                    {primary?.phone ? (
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="bg-card"
                        nativeButton={false}
                        render={<Link href={`/messages?job=${job.id}&contact=${primary.id}`} />}
                        aria-label={`Text ${primary.name}`}
                      >
                        <MessageSquare />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </section>

              <JobRelatedContacts
                job={job}
                contacts={crm.contacts}
                deleted={deleted}
                onAdd={addRelatedContact}
                onRemove={removeRelatedContact}
                onCreate={createRelatedContact}
                onMakePrimary={setPrimaryHomeowner}
              />

              <div className="relative overflow-hidden rounded-[12px] border bg-muted">
                {shownPhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderPhotoId(shownPhoto.id);
                      setPhotoViewOpen(true);
                    }}
                    className="block w-full"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={shownPhoto.imageUrl}
                      alt={shownPhoto.caption || job.name}
                      className="aspect-[16/10] w-full object-cover"
                    />
                  </button>
                ) : managePhotos && !deleted ? (
                  <button
                    type="button"
                    onClick={() => setPhotoOpen(true)}
                    className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 text-muted-foreground"
                  >
                    <ImageIcon className="size-8" />
                    <span className="text-sm">Add a job-site photo</span>
                  </button>
                ) : (
                  <div className="flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 text-muted-foreground">
                    <ImageIcon className="size-8" />
                    <span className="text-sm">No job-site photo yet</span>
                  </div>
                )}
                {shownPhoto && job.primaryPhotoId === shownPhoto.id ? (
                  <span className="absolute top-2 left-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase">
                    Primary
                  </span>
                ) : null}
                {photos.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setJobTab("photos")}
                    className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-card px-2 py-1 text-xs font-medium shadow-sm"
                  >
                    <ImageIcon className="size-3.5" />
                    All {photos.length} photo{photos.length === 1 ? "" : "s"}
                  </button>
                ) : null}
              </div>

              <div className="divide-y rounded-[12px] border bg-card px-3">
                <DetailRow label="Lead source">
                  <Select
                    value={job.leadSource || undefined}
                    onValueChange={(value) => {
                      if (value) patch({ leadSource: value as LeadSource });
                    }}
                    items={leadSourceChoices(job.leadSource).map((source) => ({
                      value: source,
                      label: leadSourceLabel(source),
                    }))}
                  >
                    <SelectTrigger className={cn(quietSelect, !job.leadSource && "text-muted-foreground")}>
                      <SelectValue placeholder="How they found you" />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {leadSourceChoices(job.leadSource).map((source) => (
                        <SelectItem key={source} value={source}>
                          {leadSourceLabel(source)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DetailRow>
                {referralLabel ? (
                  <DetailRow label="Referral">
                    <span className="block truncate">{referralLabel}</span>
                  </DetailRow>
                ) : null}
                <DetailRow label="Project manager">
                  <Select
                    value={job.projectManager || undefined}
                    disabled={deleted}
                    onValueChange={(value) => {
                      if (value) assignProjectManager(value);
                    }}
                    items={pmOptions.map((member) => ({
                      value: member.name,
                      label: member.name,
                    }))}
                  >
                    <SelectTrigger className={cn(quietSelect, !job.projectManager && "text-muted-foreground")}>
                      <SelectValue placeholder="Assign a project manager" />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {pmOptions.map((member) => (
                        <SelectItem key={member.id} value={member.name}>
                          {member.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DetailRow>
                <DetailRow label="Start">
                  <label className="relative inline-flex cursor-pointer items-center justify-end gap-1">
                    <span className={job.startDate ? "" : "text-muted-foreground"}>
                      {job.startDate ? formatDate(job.startDate) : "Set date"}
                    </span>
                    <ChevronDown className="size-3.5 text-muted-foreground" />
                    <input
                      type="date"
                      aria-label="Start date"
                      value={job.startDate?.slice(0, 10) ?? ""}
                      onChange={(event) => patch({ startDate: event.target.value })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </DetailRow>
                <DetailRow label="End">
                  <label className="relative inline-flex cursor-pointer items-center justify-end gap-1">
                    <span className={job.substantialCompletion ? "" : "text-muted-foreground"}>
                      {job.substantialCompletion ? formatDate(job.substantialCompletion) : "Set date"}
                    </span>
                    <ChevronDown className="size-3.5 text-muted-foreground" />
                    <input
                      type="date"
                      aria-label="End date"
                      value={job.substantialCompletion?.slice(0, 10) ?? ""}
                      onChange={(event) => patch({ substantialCompletion: event.target.value || null })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </DetailRow>
                <DetailRow label="Assigned">
                  <PeopleChips
                    names={job.assigned ?? []}
                    options={crm.teamMembers}
                    empty="Add crew"
                    onRemove={(name) => patch(assignedCrewPatch(job.assigned.filter((item) => item !== name), crm.staff, job))}
                    onAdd={(name) => patch(assignedCrewPatch([...job.assigned, name], crm.staff, job))}
                  />
                </DetailRow>
                <DetailRow label="Tags">
                  <JobTagField
                    tags={job.tags ?? []}
                    suggestions={tagSuggestions}
                    onChange={(tags) => crm.updateJob(job.id, { tags })}
                  />
                </DetailRow>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-card"
                  disabled={!address}
                  nativeButton={false}
                  render={address ? <a href={mapsUrl(address)} target="_blank" rel="noreferrer" /> : undefined}
                >
                  <MapPin data-icon="inline-start" />
                  Map
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-card"
                  disabled={deleted || duplicating}
                  onClick={() => void duplicateJob()}
                >
                  <Copy data-icon="inline-start" />
                  {duplicating ? "Copying…" : "Duplicate"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-card"
                  onClick={() => {
                    setStreet(job.street);
                    setCity(job.city);
                    setState(job.state);
                    setPostalCode(job.postalCode);
                    setAddressOpen(true);
                  }}
                >
                  <Pencil data-icon="inline-start" />
                  Edit
                </Button>
              </div>
              {canTrash ? (
                <div>
                  {deleted ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={restoring}
                      onClick={() => {
                        setRestoring(true);
                        void crm.restoreJob(job.id).then((ok) => {
                          setRestoring(false);
                          if (ok) toast.success(`${job.code || job.name} is back on the board.`);
                        });
                      }}
                    >
                      <RotateCcw data-icon="inline-start" />
                      Restore
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Trash2 data-icon="inline-start" />
                      Delete job
                    </Button>
                  )}
                </div>
              ) : null}
            </aside>
            )}

            <div className="min-w-0">
        <TabsContent value="overview" className="mt-0">
          <div className="@container/job-overview mb-6 space-y-3">
            <NextStepBanner
              title={nextStepTitle}
              when={nextStepWhen(step?.dueAt)}
              hint={nextStepDetail || undefined}
              icon={<NextStepIcon id={step?.id} />}
              callHref={!deleted && step?.id === "call" && primary?.phone ? telHref(primary.phone) : undefined}
              callLabel={primary?.name ? `Call ${primary.name}` : "Call now"}
              onSecondary={
                deleted
                  ? undefined
                  : step?.id === "call"
                    ? () => void logCall()
                    : markTask
                      ? () => void crm.toggleTask(markTask.id)
                      : nextStepAction
                        ? () => {
                          if (nextStepHref) {
                            router.push(nextStepHref);
                            return;
                          }
                          if (step?.column) {
                            void crm.moveWork(job.id, step.column);
                            toast.success(step.title);
                            return;
                          }
                          if (step?.stage && opportunity) {
                            void crm.moveOpportunity(opportunity.id, step.stage);
                            toast.success(step.title);
                            return;
                          }
                          if (step?.id === "estimate" || step?.id === "send") {
                            const draft = estimates.find((estimate) => estimate.status === "draft");
                            if (step.id === "send" && draft) {
                              router.push(`/estimates/${draft.id}`);
                              return;
                            }
                            promptJobEstimate();
                            return;
                          }
                          if (showPaper && !hasWork) setJobTab("paper");
                          else setTaskOpen(true);
                        }
                        : undefined
              }
              secondaryLabel={step?.id === "call" && !deleted ? "Log call" : markTask ? "Mark done" : nextStepAction}
              onAllTasks={
                deleted
                  ? undefined
                  : () => {
                      const tasksRow = document.getElementById("job-tasks");
                      if (tasksRow) {
                        tasksRow.scrollIntoView({ behavior: "smooth", block: "center" });
                        return;
                      }
                      if (showPaper && !hasWork) setJobTab("paper");
                      else setTaskOpen(true);
                    }
              }
            />
            <div className="grid grid-cols-2 gap-3 @min-[32rem]/job-overview:flex">
            <SummaryCard
              eyebrow="Estimate"
              title={
                featuredEstimate
                  ? formatCurrencyFull(
                      amountForEstimate(featuredEstimate, crm.estimateLines, workMarket(job, opportunity)),
                    )
                  : "No estimate yet"
              }
              detail={
                featuredEstimate
                  ? `${featuredEstimate.number} · ${ESTIMATE_STATUS_LABELS[featuredEstimate.status].toLowerCase()}, ${
                      hasEstimateSignature(featuredEstimate)
                        ? `signed by ${featuredEstimate.signatureName}`
                        : featuredEstimate.status === "declined"
                          ? "declined"
                          : "not signed"
                    }`
                  : "Build one from a measurement report or by hand."
              }
              chip={estimateChip(featuredEstimate).label}
              tone={estimateChip(featuredEstimate).tone}
              href={featuredEstimate ? `/estimates/${featuredEstimate.id}` : undefined}
              onClick={featuredEstimate || deleted || !allowEstimates ? undefined : promptJobEstimate}
            />
            {photoChecklist.schemaMissing ? null : (
              <SummaryCard
                eyebrow="Required photos"
                title={
                  photoChecklist.loading
                    ? "Checking photos"
                    : photoChecklist.progress.required > 0
                      ? `${photoChecklist.progress.satisfied} / ${photoChecklist.progress.required}`
                      : photoChecklist.progress.hasItems
                        ? "No required photos"
                        : "No checklist yet"
                }
                detail={photoChecklist.loading ? "Looking up the shots this job asks for." : photoChecklistDetail(photoChecklist.progress)}
                chip={photoChip(photoChecklist.progress, photoChecklist.loading).label}
                tone={photoChip(photoChecklist.progress, photoChecklist.loading).tone}
                onClick={() => setJobTab("photos")}
              />
            )}
            <SummaryCard
              eyebrow="Files"
              title={fileCount > 0 ? `${fileCount} uploaded` : "None yet"}
              detail={
                latestPage?.title ||
                jobFiles[0]?.name ||
                (featuredEstimate
                  ? "Measurements, reports, uploads"
                  : "Photo reports and job files land here.")
              }
              chip={fileCount > 0 ? "Uploaded" : "Empty"}
              tone={fileCount > 0 ? "good" : "idle"}
              onClick={() => setJobTab("files")}
            />
            {showInsurance ? (
              <SummaryCard
                eyebrow="Insurance"
                title={claim?.carrier || "No claim"}
                detail={
                  claim && claimMath
                    ? [
                        claim.claimNumber || "No claim number",
                        claim.adjusterName || null,
                        claimMath.openCount
                          ? `${claimMath.openCount} supplement${claimMath.openCount === 1 ? "" : "s"} open`
                          : null,
                        showFinancials ? `${formatCurrencyFull(claimMath.outstanding)} still to collect` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Carrier, supplements, checks"
                }
                chip={claim ? insuranceChip(claim.status).label : "Not started"}
                tone={claim ? insuranceChip(claim.status).tone : "idle"}
                onClick={() => setJobTab("insurance")}
              />
            ) : null}
            {showLiens ? (
              <SummaryCard
                eyebrow="Liens"
                title={lienFile ? LIEN_STATUS_LABELS[lienFile.status] : "Not tracking"}
                detail={
                  lienFile
                    ? [
                        lienFile.amountOwed ? `${formatCurrencyFull(lienFile.amountOwed)} owed` : null,
                        lienFile.lienFilingDeadline ? `filing estimate ${formatDate(lienFile.lienFilingDeadline)}` : "no filing date yet",
                        lienLabel,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Dates, deadline, waivers"
                }
                chip={lienFile ? lienChip(lienFile.status, lienTone).label : "Off"}
                tone={lienFile ? lienChip(lienFile.status, lienTone).tone : "idle"}
                onClick={() => setJobTab("liens")}
              />
            ) : null}
            {payAtCloseStarted && payAtClose ? (
              <SummaryCard
                eyebrow="Pay at close"
                title={PAY_AT_CLOSE_STATUS_LABELS[payAtClose.status]}
                detail={[
                  payAtClose.contractValue ? `${formatCurrencyFull(payAtClose.contractValue)} due at closing` : null,
                  payAtClose.expectedCloseDate ? `closes ${formatDate(payAtClose.expectedCloseDate)}` : "no closing date",
                  payAtClose.report ? `${RECOMMENDATION_LABELS[payAtClose.report.recommendation]} · score ${payAtClose.report.score}` : "not reviewed yet",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                chip={payAtCloseChip(payAtClose.status).label}
                tone={payAtCloseChip(payAtClose.status).tone}
                onClick={() => setJobTab("pay-at-close")}
              />
            ) : null}
            </div>
          </div>

          {showPaper && hasWork ? (
            <section className="mb-6 overflow-hidden rounded-[12px] border bg-card">
              <div className="border-b px-4 py-3">
                <p className="text-sm font-medium">Work on this job</p>
              </div>
              <WorkRow
                label={estimates.length ? `Estimates ${estimates.length}` : "Estimates"}
                action={
                  allowEstimates && !deleted ? (
                    <Button type="button" size="sm" variant="outline" className="bg-card" onClick={promptJobEstimate}>
                      <Plus data-icon="inline-start" />
                      New
                    </Button>
                  ) : null
                }
              >
                {estimates.length === 0 ? (
                  <span className="text-muted-foreground">No estimates yet.</span>
                ) : (
                  <ul className="space-y-2">
                    {estimates.map((estimate) => (
                      <li key={estimate.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link href={`/estimates/${estimate.id}`} className="font-medium hover:underline">
                          {estimate.number}
                        </Link>
                        <EstimateStatusBadge status={estimate.status} />
                        <span className="text-muted-foreground">
                          {hasEstimateSignature(estimate)
                            ? `Signed by ${estimate.signatureName}`
                            : estimate.status === "declined"
                              ? "Declined"
                              : "Open to collect a signature"}
                        </span>
                        <span className="ml-auto tabular-nums">
                          {formatCurrencyFull(
                            amountForEstimate(estimate, crm.estimateLines, workMarket(job, opportunity)),
                          )}
                        </span>
                        {!deleted ? (
                          <PaperArchiveButton
                            compact
                            archivedAt={estimate.archivedAt}
                            label={estimate.number}
                            onChange={(archivedAt) => crm.updateEstimate(estimate.id, { archivedAt })}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </WorkRow>
              <WorkRow
                label={jobChangeOrders.length ? `Change orders ${jobChangeOrders.length}` : "Change orders"}
                action={
                  allowEstimates && !deleted ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="bg-card"
                      disabled={changePending}
                      onClick={() => void startChangeOrder()}
                    >
                      <Plus data-icon="inline-start" />
                      New
                    </Button>
                  ) : null
                }
              >
                {jobChangeOrders.length === 0 ? (
                  <span className="text-muted-foreground">
                    None yet. A change order amends the signed estimate.
                  </span>
                ) : (
                  <ul className="space-y-2">
                    {jobChangeOrders.map((order) => {
                      const total = changeOrderTotals(order, linesForChangeOrder(crm.changeOrderLines ?? [], order.id)).total;
                      return (
                        <li key={order.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Link href={`/change-orders/${order.id}`} className="font-medium hover:underline">
                            {order.number}
                          </Link>
                          <span className="text-muted-foreground">{CHANGE_ORDER_STATUS_LABELS[order.status]}</span>
                          <span className="ml-auto tabular-nums">
                            {total < 0 ? "−" : "+"}
                            {formatCurrencyFull(Math.abs(total))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </WorkRow>
              {showFinancials ? (
                <WorkRow
                  label="Invoices"
                  action={
                    deleted ? null : (
                      <Button type="button" size="sm" variant="outline" className="bg-card" onClick={() => setInvoiceOpen(true)}>
                        <Plus data-icon="inline-start" />
                        New
                      </Button>
                    )
                  }
                >
                  {invoices.length === 0 ? (
                    <span className="text-muted-foreground">No invoices on this job.</span>
                  ) : (
                    <ul className="space-y-2">
                      {invoices.map((invoice) => (
                        <li key={invoice.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <button
                            type="button"
                            className="font-medium hover:underline"
                            onClick={() => router.replace(jobDocumentHref(job.id, "invoice", invoice.id), { scroll: false })}
                          >
                            {invoice.number}
                          </button>
                          <InvoiceStatusBadge status={derivedInvoiceStatus(invoice, crm.invoiceLines, crm.payments)} />
                          <span className="ml-auto tabular-nums text-muted-foreground">
                            {formatCurrencyFull(invoiceBalance(invoice.id, crm.invoiceLines, crm.payments))} due
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </WorkRow>
              ) : null}
              <JobPermits job={job} onRequest={() => setPermitRequestOpen(true)} />
              <WorkRow
                id="job-tasks"
                label="Tasks"
                action={
                  deleted ? null : (
                    <Button type="button" size="sm" variant="outline" className="bg-card" onClick={() => setTaskOpen(true)}>
                      <Plus data-icon="inline-start" />
                      New
                    </Button>
                  )
                }
              >
                {tasks.length === 0 ? (
                  <span className="text-muted-foreground">No tasks on this job yet.</span>
                ) : (
                  <ul className="divide-y overflow-hidden rounded-lg border">
                    {tasks.map((task) => (
                      <TaskRow key={task.id} task={task} onToggle={() => void crm.toggleTask(task.id)} />
                    ))}
                  </ul>
                )}
              </WorkRow>
              <WorkRow
                label="Material orders"
                action={
                  deleted ? null : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="bg-card"
                        disabled={materialPending}
                        onClick={() => setMaterialTemplateOpen(true)}
                      >
                        From template
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="bg-card"
                        disabled={materialPending}
                        onClick={() => void startMaterialOrder(job.id)}
                      >
                        <Plus data-icon="inline-start" />
                        New
                      </Button>
                    </>
                  )
                }
              >
                {materialOrders.length === 0 ? (
                  <span className="text-muted-foreground">
                    None yet. Build one from the price book — it does not follow the estimate.
                  </span>
                ) : (
                  <ul className="space-y-2">
                    {materialOrders.map((order) => {
                      const lines = materialOrderLinesFor(order.id, crm.materialOrderLines ?? []);
                      return (
                        <li key={order.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Link href={`/material-orders/${order.id}`} className="font-medium hover:underline">
                            {order.number}
                          </Link>
                          <span className="text-muted-foreground">{order.vendor.trim() || "No supplier yet"}</span>
                          {showFinancials ? (
                            <span className="ml-auto tabular-nums text-muted-foreground">
                              {formatCurrencyFull(materialOrderTotal(lines))} est.
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </WorkRow>
            </section>
          ) : null}

          {!hasWork ? (
          <>
          <section className="mb-2">
            <p className="mb-2 text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
              Description
            </p>
            <Textarea
              id={`job-description-${job.id}`}
              defaultValue={job.description}
              placeholder="Scope, roof type, damage notes..."
              rows={3}
              className="rounded-[12px] bg-card"
              onInput={(event) => {
                event.currentTarget.dataset.edited = "true";
              }}
              onBlur={(event) => {
                if (event.target.value !== job.description) {
                  patch({ description: event.target.value });
                }
              }}
            />
          </section>

          {showTraining ? (
            <JobSection title="Training for this job" defaultOpen={false}>
              <ul className="space-y-2">
                {recommendedChapterIds(job.projectType || opportunity?.projectType).map((chapterId) => {
                  const chapter = COURSE.chapters.find((item) => item.id === chapterId);
                  if (!chapter) return null;
                  return (
                    <li key={chapterId}>
                      <Link href={`/training/${chapter.id}`} className="text-sm font-medium hover:underline">
                        {chapter.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">{chapter.tagline}</p>
                    </li>
                  );
                })}
            </ul>
          </JobSection>
          ) : null}
          </>
          ) : null}

          <section className="pt-2" id="job-activity">
            {jobMail.length > 0 ? (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Tagged mail</p>
                <ul className="space-y-2">
                  {jobMail.map((message) => (
                    <li key={message.id}>
                      <Link
                        href={mailHref({ thread: message.threadId || message.id, job: job.id })}
                        className="block rounded-md border px-3 py-2 hover:bg-muted/50"
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-medium">
                            {message.subject.trim() || "(no subject)"}
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {formatInboxTime(message.receivedAt)}
                          </span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {message.direction === "outbound" ? "To" : "From"}{" "}
                          {message.fromName || message.fromEmail} · {message.snippet || message.bodyText}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <ActivityComposer entityType="job" entityId={job.id} focusRequest={activityFocus} tone="record" />
            <ActivityList
              items={activities}
              tone="record"
              empty="No field notes yet. Log a call, text, or what the crew needs to see."
            />
            <AutomationRuns jobId={job.id} variant="activity" />
          </section>
        </TabsContent>

        <TabsContent value="calendar" className="mt-0">
          <JobCalendarPanel
            events={jobEvents}
            viewerName={crm.user.name}
            canCreate={!deleted}
            focus={calendarFocus}
            onCreate={(day) => openJobEvent(day)}
            onOpen={(event) => openJobEvent(undefined, event)}
          />
        </TabsContent>

        <TabsContent value="photos" className="mt-0">
          <JobCompanyCamPanel
            jobId={job.id}
            disabled={deleted}
            mappingLocked={!allowCompanyCamMap}
          />
          <JobPhotosPanel
            jobId={job.id}
            disabled={deleted || !managePhotos}
            onAddPhoto={() => {
              if (managePhotos) setPhotoOpen(true);
            }}
          />
        </TabsContent>

        <TabsContent value="files" className="mt-0">
          <JobFilesTab
            job={job}
            deleted={deleted}
            photoCount={photos.length}
            reports={reports}
            allowPages={allowPages}
            pageCreating={pageCreating}
            onStartPage={(template, layout) => void startPage(template, layout)}
            onOpenPage={(id) => setReportId(id)}
            onSharePage={(id) => {
              void (async () => {
                try {
                  const token = await crm.ensurePageShareToken(id);
                  copyText(shareUrl("p", token), "Client link");
                } catch {
                  toast.error("Could not create a share link.");
                }
              })();
            }}
            showBills={showFinancials}
            onOpenExpense={(id) => router.push(jobDocumentHref(job.id, "expense", id), { scroll: false })}
          />
          <section aria-label="Dropbox" className="mt-8 border-t pt-6">
            <JobDropboxPanel key={job.id} jobId={job.id} disabled={deleted} />
          </section>
        </TabsContent>

        {showInsurance ? (
          <TabsContent value="insurance" className="mt-0">
            <JobInsurancePanel job={job} readOnly={deleted} />
          </TabsContent>
        ) : null}

        {showLiens ? (
          <TabsContent value="liens" className="mt-0">
            <JobLiensPanel
              job={job}
              readOnly={deleted}
              financials={
                showFinancials
                  ? { invoiced: books?.invoiced ?? 0, draftEstimate: draftEstimateTotal }
                  : null
              }
            />
          </TabsContent>
        ) : null}

        {payAtCloseStarted ? (
          <TabsContent value="pay-at-close" className="mt-0">
            <JobPayAtClosePanel job={job} readOnly={deleted} />
          </TabsContent>
        ) : null}

        {showFinancials ? (
          <TabsContent value="financials" className="mt-0">
            <JobFinancials job={job} />
          </TabsContent>
        ) : null}

        {showCloseout ? (
          <TabsContent value="closeout" className="mt-0">
            <JobCloseout job={job} onSendAgain={canSendCloseout ? openCloseoutForm : undefined} />
          </TabsContent>
        ) : null}

        {showPaper ? (
        <TabsContent value="paper" className="mt-0">
          <JobPaperTab
            job={job}
            opportunity={opportunity}
            estimates={estimates}
            invoices={invoices}
            materialOrders={materialOrders}
            archivedEstimates={archivedEstimates}
            archivedInvoices={archivedInvoices}
            archivedMaterialOrders={archivedMaterialOrders}
            deleted={deleted}
            allowEstimates={allowEstimates}
            showFinancials={showFinancials}
            estimatePending={estimatePending}
            materialPending={materialPending}
            onNewEstimate={promptJobEstimate}
            onBlankInvoice={() => setInvoiceOpen(true)}
            onNewMaterialOrder={() => void startMaterialOrder(job.id)}
            onMaterialTemplate={() => setMaterialTemplateOpen(true)}
          />
        </TabsContent>
        ) : null}

            </div>
          </div>
        </div>
      </Tabs>

      {showPayAtClose ? (
        <PayAtCloseInterviewDialog
          job={job}
          open={payAtCloseInterviewOpen}
          onOpenChange={setPayAtCloseInterviewOpen}
          onSubmitted={() => setJobTab("pay-at-close")}
        />
      ) : null}

      <Dialog unsavedGuard={false} open={addressOpen} onOpenChange={setAddressOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Job site</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="job-street">Street</Label>
              <AddressStreetField
                id="job-street"
                street={street}
                city={city}
                state={state}
                onStreetChange={setStreet}
                onPick={(address) => {
                  setStreet(address.street);
                  setCity(address.city);
                  setState(address.state || state);
                  setPostalCode(address.postalCode);
                }}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_5rem_6rem]">
              <div className="grid gap-1.5">
                <Label htmlFor="job-city">City</Label>
                <Input id="job-city" value={city} onChange={(event) => setCity(event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="job-state">State</Label>
                <Input id="job-state" value={state} onChange={(event) => setState(event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="job-zip">ZIP</Label>
                <Input id="job-zip" value={postalCode} onChange={(event) => setPostalCode(event.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddressOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveAddress}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RequestPermitDialog
        job={job}
        open={permitRequestOpen}
        onOpenChange={setPermitRequestOpen}
      />
      <AddPhotoDialog open={photoOpen} onOpenChange={setPhotoOpen} jobId={job.id} />
      <PhotoViewer
        photo={headerPhoto}
        photos={gallery}
        open={photoViewOpen && Boolean(headerPhoto)}
        onOpenChange={(open) => {
          setPhotoViewOpen(open);
          if (!open) setHeaderPhotoId(null);
        }}
        onSelect={setHeaderPhotoId}
        canManage={managePhotos && !deleted}
        photographer={headerPhoto?.createdBy}
      />
      <CreatePageDialog
        open={pageCreateOpen}
        onOpenChange={setPageCreateOpen}
        pending={pageCreating}
        onCreate={(template, photoLayout) => void startPage(template, photoLayout)}
      />
      <CreateInvoiceDialog
        unsavedGuard={false}
        open={invoiceOpen}
        onOpenChange={setInvoiceOpen}
        defaultClientId={job.clientId}
        defaultJobId={job.id}
        onCreated={() => setJobTab("paper")}
      />
      <LogExpenseDialog unsavedGuard={false} open={expenseOpen} onOpenChange={setExpenseOpen} defaultJobId={job.id} />
      <CreateTaskDialog
        unsavedGuard={false}
        open={taskOpen}
        onOpenChange={setTaskOpen}
        defaultRelatedType="job"
        defaultRelatedId={job.id}
        lockRelated
      />
      <MaterialOrderFromTemplateDialog
        jobId={job.id}
        open={materialTemplateOpen}
        onOpenChange={setMaterialTemplateOpen}
      />
      <JobEventDialog
        open={eventOpen}
        onOpenChange={(open) => {
          setEventOpen(open);
          if (!open) {
            setEditingEvent(null);
            setEventDay(undefined);
          }
        }}
        job={job}
        event={editingEvent}
        defaultDay={eventDay}
        onSaved={(saved) => {
          setCalendarFocus({ day: localYmd(new Date(saved.startsAt)), nonce: Date.now() });
          setJobTab("calendar");
        }}
      />
      <StartEstimateDialogHost flow={startEstimateFlow} />
      {openReport ? (
        <PhotoReportBuilder
          job={job}
          report={openReport}
          readOnly={!editPages || deleted}
          onClose={() => setReportId(null)}
        />
      ) : null}
      <Dialog unsavedGuard={false} open={codeOpen} onOpenChange={setCodeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change job code</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="job-code-draft">Job code</Label>
            <Input
              id="job-code-draft"
              value={codeDraft}
              onChange={(event) => setCodeDraft(event.target.value)}
              placeholder={suggestedCode || job.code}
            />
            {suggestedCode ? (
              <p className="text-xs text-muted-foreground">
                Suggested from {job.projectManager || "the project manager"}: {suggestedCode}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Codes use the assigned project manager&apos;s initials and the original date stamp.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCodeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={reviewBusy || !codeDraft.trim()}
              onClick={() => void decideCode("change", codeDraft)}
            >
              {reviewBusy ? "Saving…" : "Save code"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DeleteJobDialog job={job} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  );
}
