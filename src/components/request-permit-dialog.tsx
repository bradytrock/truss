"use client";

import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PermitRequestForm } from "@/components/permit-request-form";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { useCrm } from "@/lib/crm-store";
import { localYmd } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import {
  activePermitNeededByPreset,
  defaultPermitAssigneeId,
  defaultPermitNeededBy,
  isPermitOfficeStaff,
  openPermitCount,
  permitAssigneeCaption,
  permitJurisdictionSuggestion,
  permitNeededByForPreset,
  permitPacketFiles,
  permitRequestSummary,
  type PermitNeededByPreset,
  type PermitStaff,
  type PermitType,
} from "@/lib/permits";
import { permitStoragePath, postPermit, uploadPermitFile, usePermits } from "@/lib/permits-client";
import { SEAT_ROLE_LABELS, type SeatRole, type StaffMember } from "@/lib/types";

export type PermitRequestJob = {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  location: string;
  street?: string;
  postalCode?: string;
  startDate?: string | null;
  clientId?: string | null;
  primaryContactId?: string | null;
};

const NEEDED_BY_PRESETS: Array<{ id: PermitNeededByPreset; label: string }> = [
  { id: "asap", label: "ASAP" },
  { id: "this_week", label: "This week" },
  { id: "before_build", label: "Before build" },
];

function asPermitStaff(staff: StaffMember[]): PermitStaff[] {
  return staff
    .filter((member) => !member.locked)
    .map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      title: member.title,
      email: member.email,
      profileId: null,
      locked: false,
    }));
}

function roleLabel(role: string) {
  return role in SEAT_ROLE_LABELS ? SEAT_ROLE_LABELS[role as SeatRole] : "";
}

function orderedAssignees(people: PermitStaff[]) {
  const rank: Record<string, number> = { accountant: 0, team_admin: 1, company_admin: 2 };
  const office = people.filter((member) => isPermitOfficeStaff(member));
  const field = people.filter((member) => !isPermitOfficeStaff(member));
  const byName = (left: PermitStaff, right: PermitStaff) => left.name.localeCompare(right.name);
  office.sort((left, right) => (rank[left.role] ?? 9) - (rank[right.role] ?? 9) || byName(left, right));
  field.sort(byName);
  return [...office, ...field];
}

export function RequestPermitDialog({
  job,
  open,
  onOpenChange,
  onCreated,
}: {
  job: PermitRequestJob;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}) {
  const crm = useCrm();
  const companyPermits = usePermits();
  const people = useMemo(() => asPermitStaff(crm.staff), [crm.staff]);
  const assignees = useMemo(() => orderedAssignees(people), [people]);
  const today = localYmd(new Date());
  const suggestion = permitJurisdictionSuggestion(job);
  const buildDay = defaultPermitNeededBy(job.startDate);
  const picks = useMemo(() => {
    const signed = crm.estimates
      .filter((estimate) => estimate.jobId === job.id && estimate.signedContractFileId)
      .map((estimate) => estimate.signedContractFileId as string);
    const measured = (crm.eagleviewOrders ?? [])
      .filter((order) => order.jobId === job.id && order.reportFileId)
      .map((order) => order.reportFileId as string);
    return permitPacketFiles({
      files: (crm.jobFiles ?? [])
        .filter((file) => file.jobId === job.id)
        .map((file) => ({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          path: file.storagePath,
          url: file.url,
        })),
      signedContractFileIds: signed,
      measurementFileIds: measured,
    });
  }, [crm.eagleviewOrders, crm.estimates, crm.jobFiles, job.id]);

  const [type, setType] = useState<PermitType>("reroof");
  const [jurisdiction, setJurisdiction] = useState(() => (open ? suggestion : ""));
  const [neededBy, setNeededBy] = useState(() => (open ? buildDay : ""));
  const [preset, setPreset] = useState<PermitNeededByPreset | null>(() => (open && buildDay ? "before_build" : null));
  const [notes, setNotes] = useState("");
  const [assigneeStaffId, setAssigneeStaffId] = useState(() => (open ? defaultPermitAssigneeId(people) || "" : ""));
  const [chosenIds, setChosenIds] = useState<string[] | null>(null);
  const [uploads, setUploads] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setType("reroof");
      setJurisdiction(suggestion);
      setNeededBy(buildDay);
      setPreset(buildDay ? "before_build" : null);
      setNotes("");
      setUploads([]);
      setChosenIds(null);
      setAssigneeStaffId(defaultPermitAssigneeId(people) || "");
    }
  }
  if (open && !assigneeStaffId) {
    const nextAssignee = defaultPermitAssigneeId(people);
    if (nextAssignee) setAssigneeStaffId(nextAssignee);
  }

  const selectedIds = chosenIds ?? picks.filter((pick) => pick.checked).map((pick) => pick.id);
  const selectedSet = new Set(selectedIds);
  const fileCount = picks.filter((pick) => selectedSet.has(pick.id)).length + uploads.length;
  const assignee = people.find((member) => member.id === assigneeStaffId);
  const contactName = job.primaryContactId ? (crm.getContact(job.primaryContactId)?.name.trim() ?? "") : "";
  const clientName = job.clientId ? (crm.getClient(job.clientId)?.name.trim() ?? "") : "";
  const party = contactName || clientName || job.name.trim();
  const address = jobAddress({
    street: job.street ?? "",
    city: job.city,
    state: job.state,
    postalCode: job.postalCode ?? "",
    location: job.location,
  });
  const jobLine = [party, address].filter(Boolean).join(" · ");
  const highlightedPreset = preset ?? activePermitNeededByPreset(neededBy, today, job.startDate);

  function choosePreset(next: PermitNeededByPreset) {
    const day = permitNeededByForPreset(next, today, job.startDate);
    if (!day) return;
    setNeededBy(day);
    setPreset(next);
  }

  function toggleFile(id: string) {
    setChosenIds((current) => {
      const base = current ?? picks.filter((pick) => pick.checked).map((pick) => pick.id);
      return base.includes(id) ? base.filter((item) => item !== id) : [...base, id];
    });
  }

  function addUploads(list: FileList | File[] | null) {
    const incoming = Array.from(list ?? []);
    if (!incoming.length) return;
    setUploads((current) => {
      const seen = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      return [...current, ...incoming.filter((file) => !seen.has(`${file.name}:${file.size}:${file.lastModified}`))];
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!assigneeStaffId) {
      toast.error("Choose who will handle this permit.");
      return;
    }
    setBusy(true);
    try {
      const folder = crypto.randomUUID();
      const attachments = picks
        .filter((pick) => selectedSet.has(pick.id))
        .map((pick) => ({ name: pick.name, path: pick.path, url: pick.url }));
      for (const file of uploads) {
        attachments.push(await uploadPermitFile(file, permitStoragePath(`requests/${folder}`, file)));
      }
      await postPermit({
        action: "create",
        jobId: job.id,
        type,
        jurisdiction,
        neededBy: neededBy || null,
        notes,
        assigneeStaffId,
        attachments,
      });
      toast.success("Permit requested.");
      onOpenChange(false);
      onCreated?.();
      window.dispatchEvent(new Event("permits:reload"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request the permit.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} unsavedGuard={false}>
      <DialogContent
        showCloseButton={false}
        aria-labelledby="permit-request-title"
        aria-describedby="permit-request-description"
        className="flex !max-h-[min(92dvh,52rem)] w-full !flex-col gap-0 overflow-hidden !p-0 sm:max-w-[35rem]"
      >
        <PermitRequestForm
          jobCode={job.code}
          jobLine={jobLine}
          type={type}
          onType={setType}
          jurisdiction={jurisdiction}
          onJurisdiction={setJurisdiction}
          showJobAddressHint={Boolean(suggestion) && jurisdiction.trim() === suggestion}
          neededBy={neededBy}
          onNeededBy={(day) => {
            setNeededBy(day);
            setPreset(activePermitNeededByPreset(day, today, job.startDate));
          }}
          presets={NEEDED_BY_PRESETS.map((item) => ({
            ...item,
            selected: highlightedPreset === item.id,
            disabled: item.id === "before_build" && !buildDay,
          }))}
          onPreset={choosePreset}
          assignees={assignees.map((member) => ({
            id: member.id,
            name: member.name,
            selected: member.id === assigneeStaffId,
            caption: permitAssigneeCaption({
              office: isPermitOfficeStaff(member),
              title: member.title,
              roleLabel: roleLabel(member.role),
              openCount: openPermitCount(companyPermits.permits, member.id),
            }),
          }))}
          onAssignee={setAssigneeStaffId}
          notes={notes}
          onNotes={setNotes}
          files={picks.map((pick) => ({ id: pick.id, label: pick.label, checked: selectedSet.has(pick.id) }))}
          onToggleFile={toggleFile}
          uploads={uploads.map((file) => ({ key: `${file.name}-${file.size}-${file.lastModified}`, name: file.name }))}
          onRemoveUpload={(index) => setUploads((current) => current.filter((_, item) => item !== index))}
          onAddUploads={addUploads}
          summary={permitRequestSummary(assignee?.name ?? "", fileCount)}
          busy={busy}
          canSubmit={assignees.length > 0}
          onCancel={() => onOpenChange(false)}
          onSubmit={(event) => void submit(event)}
        />
        <DialogClose className="absolute top-4 right-4 inline-flex size-8 items-center justify-center rounded-lg bg-[#f3f3f4] text-[#6b6b6b] hover:bg-[#e7e7e9]">
          <X className="size-4" />
          <span className="sr-only">Close</span>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
