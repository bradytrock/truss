"use client";

import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PermitRequestForm, type PermitContactDraft } from "@/components/permit-request-form";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { useCrm } from "@/lib/crm-store";
import { localYmd } from "@/lib/format";
import { jobAddress } from "@/lib/job-record";
import { permitGroupAssignees } from "@/lib/notification-groups";
import {
  activePermitNeededByPreset,
  defaultPermitNeededBy,
  emptyPermitRequestDetails,
  isPermitOfficeStaff,
  openPermitCount,
  permitAssigneeCaption,
  permitJurisdictionSuggestion,
  permitNeededByForPreset,
  permitPacketFiles,
  permitRequestSummary,
  type PermitNeededByPreset,
  type PermitRequestDetails,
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
  projectManager?: string;
  contractValue?: number;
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

function scopeSeed(job: PermitRequestJob): PermitRequestDetails {
  const value = job.contractValue;
  return {
    ...emptyPermitRequestDetails(),
    roofInstallOn: defaultPermitNeededBy(job.startDate),
    valueOfWork: value != null && Number.isFinite(value) && value > 0 ? value.toFixed(2) : "",
  };
}

function orderedAssignees(people: PermitStaff[]) {
  const rank: Record<string, number> = { accountant: 0, director: 1, team_admin: 2, company_admin: 3 };
  const byName = (left: PermitStaff, right: PermitStaff) => left.name.localeCompare(right.name);
  return [...people].sort((left, right) => (rank[left.role] ?? 9) - (rank[right.role] ?? 9) || byName(left, right));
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
  const people = useMemo(() => asPermitStaff(permitGroupAssignees(crm.staff)), [crm.staff]);
  const assignees = useMemo(() => orderedAssignees(people), [people]);
  const defaultAssigneeId = assignees[0]?.id ?? "";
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
  const [scope, setScope] = useState<PermitRequestDetails>(() => scopeSeed(job));
  const [editingContact, setEditingContact] = useState(false);
  const [contactDraft, setContactDraft] = useState<PermitContactDraft>({ name: "", phone: "", email: "" });
  const [contactBusy, setContactBusy] = useState(false);
  const [requestKey, setRequestKey] = useState(0);
  const [assigneeStaffId, setAssigneeStaffId] = useState(() => (open ? defaultAssigneeId : ""));
  const [chosenIds, setChosenIds] = useState<string[] | null>(null);
  const [uploads, setUploads] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const contact = job.primaryContactId ? (crm.getContact(job.primaryContactId) ?? null) : null;
  const clientRecord = job.clientId ? (crm.getClient(job.clientId) ?? null) : null;
  const managerName = job.projectManager?.trim() ?? "";
  const manager =
    crm.staff.find((member) => managerName && member.name.trim().toLowerCase() === managerName.toLowerCase()) ?? null;
  const signedIn = crm.staff.find((member) => member.id === crm.user.staffId) ?? null;
  const requestorPerson = manager ?? (managerName ? null : signedIn);
  const requestorName = manager?.name || managerName || signedIn?.name || crm.user.name;
  const requestorRole = requestorPerson?.role === "project_manager" ? "PM" : roleLabel(requestorPerson?.role ?? "");
  const requestor = [requestorName, requestorRole].filter(Boolean).join(" · ");
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setType("reroof");
      setJurisdiction(suggestion);
      setNeededBy(buildDay);
      setPreset(buildDay ? "before_build" : null);
      setNotes("");
      setScope(scopeSeed(job));
      setEditingContact(false);
      setContactDraft({
        name: contact?.name?.trim() || clientRecord?.name?.trim() || "",
        phone: contact?.phone ?? "",
        email: contact?.email ?? "",
      });
      setRequestKey((key) => key + 1);
      setUploads([]);
      setChosenIds(null);
      setAssigneeStaffId(defaultAssigneeId);
    }
  }
  if (open && !assignees.some((member) => member.id === assigneeStaffId)) {
    if (assigneeStaffId !== defaultAssigneeId) setAssigneeStaffId(defaultAssigneeId);
  }

  const selectedIds = chosenIds ?? picks.filter((pick) => pick.checked).map((pick) => pick.id);
  const selectedSet = new Set(selectedIds);
  const fileCount = picks.filter((pick) => selectedSet.has(pick.id)).length + uploads.length;
  const assignee = people.find((member) => member.id === assigneeStaffId);
  const contactName = contact?.name.trim() ?? "";
  const clientName = clientRecord?.name.trim() ?? "";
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

  async function saveContact() {
    if (!job.primaryContactId) return;
    setContactBusy(true);
    const saved = await crm.updateContact(job.primaryContactId, {
      name: contactDraft.name.trim(),
      phone: contactDraft.phone.trim(),
      email: contactDraft.email.trim(),
    });
    setContactBusy(false);
    if (!saved) return;
    setEditingContact(false);
    toast.success("Contact updated.");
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
    if (!assignees.some((member) => member.id === assigneeStaffId)) {
      toast.error("Assign this permit to someone in the Permits group.");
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
        details: scope,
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
          changedFromJobAddress={suggestion && jurisdiction.trim() !== suggestion ? suggestion : ""}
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
          jobSource={{
            requestor,
            requestorEmailOnFile: Boolean(requestorPerson?.email.trim().includes("@")),
            clientName: contactName || clientName,
            phoneOnFile: Boolean(contact?.phone.trim()),
            emailOnFile: Boolean(contact?.email.trim()),
            address,
          }}
          editingContact={editingContact}
          canEditContact={Boolean(job.primaryContactId)}
          onEditContact={() => {
            setContactDraft({
              name: contact?.name?.trim() || clientRecord?.name?.trim() || "",
              phone: contact?.phone ?? "",
              email: contact?.email ?? "",
            });
            setEditingContact((current) => !current);
          }}
          contactDraft={contactDraft}
          onContactDraft={(patch) => setContactDraft((current) => ({ ...current, ...patch }))}
          onSaveContact={() => void saveContact()}
          contactBusy={contactBusy}
          scope={scope}
          onScope={(patch) => setScope((current) => ({ ...current, ...patch }))}
          requestKey={requestKey}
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
