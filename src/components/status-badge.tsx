import { Badge } from "@/components/ui/badge";
import {
  BOARD_ESTIMATE_TAG_LABELS,
  type BoardEstimateTag,
} from "@/lib/board-estimate-tags";
import { cn } from "@/lib/utils";
import {
  CLIENT_TYPE_LABELS,
  ESTIMATE_STATUS_LABELS,
  EVENT_KIND_LABELS,
  INVOICE_STATUS_LABELS,
  JOB_MARKET_LABELS,
  JOB_STATUS_LABELS,
  PHOTO_CATEGORY_LABELS,
  PROJECT_TYPE_LABELS,
  STAGE_LABELS,
  type ClientType,
  type EstimateStatus,
  type EventKind,
  type InvoiceStatus,
  type JobMarket,
  type JobStatus,
  type PhotoCategory,
  type PipelineStage,
  type ProjectType,
  type QbSyncStatus,
} from "@/lib/types";
import { WORK_COLUMN_LABELS, type WorkColumn } from "@/lib/work-board";

const quiet =
  "border-border bg-transparent font-medium text-foreground/80";
const hot = "border-primary/30 bg-primary/8 font-medium text-primary";
const done = "border-border bg-foreground/[0.06] font-medium text-foreground";
const danger = "border-destructive/30 bg-destructive/8 font-medium text-destructive";
const mute = "border-border bg-transparent font-medium text-muted-foreground";

const stageClass: Record<PipelineStage, string> = {
  pursuing: quiet,
  estimating: quiet,
  inspection: quiet,
  bid_submitted: hot,
  interview: hot,
  supplementing: hot,
  awarded: done,
  lost: mute,
  unqualified: mute,
};

const jobClass: Record<JobStatus, string> = {
  precon: quiet,
  in_progress: hot,
  punch: hot,
  complete: done,
  on_hold: mute,
};

const estimateClass: Record<EstimateStatus, string> = {
  draft: mute,
  sent: hot,
  viewed: hot,
  accepted: done,
  declined: danger,
};

const invoiceClass: Record<InvoiceStatus, string> = {
  draft: mute,
  sent: quiet,
  partial: hot,
  paid: done,
  overdue: danger,
  void: mute,
};

export function StageBadge({ stage }: { stage: PipelineStage }) {
  return (
    <Badge variant="outline" className={cn(stageClass[stage])}>
      {STAGE_LABELS[stage]}
    </Badge>
  );
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge variant="outline" className={cn(jobClass[status])}>
      {JOB_STATUS_LABELS[status]}
    </Badge>
  );
}

const workClass: Record<WorkColumn, string> = {
  lead: quiet,
  inspection: quiet,
  proposal_sent: hot,
  in_progress: hot,
  supplementing: hot,
  punch: hot,
  complete: done,
  on_hold: mute,
  unqualified: mute,
  lost: mute,
  deleted: danger,
};

export function WorkColumnBadge({ column }: { column: WorkColumn }) {
  return (
    <Badge variant="outline" className={cn(workClass[column])}>
      {WORK_COLUMN_LABELS[column]}
    </Badge>
  );
}

export function MarketBadge({ market }: { market: JobMarket }) {
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      {JOB_MARKET_LABELS[market]}
    </Badge>
  );
}

export function TypeBadge({ type }: { type: ProjectType | ClientType }) {
  const label =
    type in PROJECT_TYPE_LABELS
      ? PROJECT_TYPE_LABELS[type as ProjectType]
      : CLIENT_TYPE_LABELS[type as ClientType];
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      {label}
    </Badge>
  );
}

export function EstimateStatusBadge({ status }: { status: EstimateStatus }) {
  return (
    <Badge variant="outline" className={cn(estimateClass[status])}>
      {ESTIMATE_STATUS_LABELS[status]}
    </Badge>
  );
}

const boardEstimateClass: Record<BoardEstimateTag, string> = {
  signed: done,
  viewed: hot,
  sent: hot,
};

export function BoardEstimateTagBadge({ tag }: { tag: BoardEstimateTag }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        boardEstimateClass[tag],
        "h-auto max-w-full whitespace-normal py-0.5 text-left leading-tight",
      )}
    >
      {BOARD_ESTIMATE_TAG_LABELS[tag]}
    </Badge>
  );
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <Badge variant="outline" className={cn(invoiceClass[status])}>
      {INVOICE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function EventKindBadge({ kind }: { kind: EventKind }) {
  return (
    <Badge variant="outline" className="font-normal text-muted-foreground">
      {EVENT_KIND_LABELS[kind]}
    </Badge>
  );
}

export function QbStatusBadge({ status }: { status: QbSyncStatus }) {
  const tone =
    status === "entered"
      ? done
      : status === "error"
        ? danger
        : status === "queued"
          ? quiet
          : status === "returned"
            ? hot
            : quiet;
  const label =
    status === "entered"
      ? "In QuickBooks"
      : status === "error"
        ? "QB rejected"
        : status === "queued"
          ? "Queued for QuickBooks"
          : status === "returned"
            ? "Returned to PM"
            : "Needs review";
  return (
    <Badge variant="outline" className={tone}>
      {label}
    </Badge>
  );
}

export function PhotoCategoryBadge({
  category,
  className,
}: {
  category: PhotoCategory;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn("font-normal text-muted-foreground", className)}>
      {PHOTO_CATEGORY_LABELS[category]}
    </Badge>
  );
}
