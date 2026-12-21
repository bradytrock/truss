"use client";

import { useEffect, useRef, useState } from "react";
import {
  Download,
  FolderOpen,
  Link2,
  Link2Off,
  MoreHorizontal,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { CompletionCertificateDialog } from "@/components/completion-certificate-dialog";
import { RecordSignedContractDialog } from "@/components/record-signed-contract-dialog";
import { LaborWarrantyDialog } from "@/components/labor-warranty-dialog";
import { toast } from "sonner";
import { CompanyFilePickerList } from "@/components/company-files";
import { FileDropZone } from "@/components/file-drop-zone";
import { FilePreviewDialog } from "@/components/file-preview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCrm } from "@/lib/crm-store";
import { formatDate, formatFileSize } from "@/lib/format";
import { fileExtensionLabel, fileTypeLabel, matchesSearch } from "@/lib/job-files-tab";
import { isContractScan, signedContractForFile } from "@/lib/signed-contract";
import type { CompanyFile, JobFile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/components/ui/confirm-dialog";

export function JobFilesPanel({
  jobId,
  disabled,
  openPicker = 0,
  search = "",
  className,
}: {
  jobId: string;
  disabled?: boolean;
  /** Bump to open the file picker from outside (the Upload button in the filter bar). */
  openPicker?: number;
  search?: string;
  className?: string;
}) {
  const crm = useCrm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);
  const [warrantyOpen, setWarrantyOpen] = useState(false);
  const [attachingFromDirectory, setAttachingFromDirectory] = useState(false);
  const [previewFile, setPreviewFile] = useState<JobFile | null>(null);
  const [paperFileId, setPaperFileId] = useState<string | null>(null);
  const files = (crm.jobFiles ?? [])
    .filter((file) => file.jobId === jobId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const visible = files.filter((file) => matchesSearch(search, file.name, fileTypeLabel(file), file.createdBy));
  const job = crm.getJob(jobId);
  const openedPicker = useRef(0);
  const busy = disabled || uploading || attachingFromDirectory;

  useEffect(() => {
    if (!openPicker || disabled || openPicker === openedPicker.current) return;
    openedPicker.current = openPicker;
    inputRef.current?.click();
  }, [disabled, openPicker]);

  async function attach(list: FileList | File[] | null) {
    const incoming = list ? Array.from(list) : [];
    if (!incoming.length || disabled) return;
    setUploading(true);
    try {
      const saved = await crm.addJobFiles(jobId, incoming);
      if (saved.length === 1) {
        toast.success(`Attached ${saved[0].name}.`);
      } else if (saved.length > 1) {
        toast.success(`Attached ${saved.length} files.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach files.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function attachFromDirectory(file: CompanyFile) {
    if (disabled) return;
    setAttachingFromDirectory(true);
    try {
      const saved = await crm.attachCompanyFileToJob(jobId, file.id);
      if (saved) {
        toast.success(`Copied “${saved.name}” onto this job.`);
        setDirectoryOpen(false);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach from directory.");
    } finally {
      setAttachingFromDirectory(false);
    }
  }

  async function remove(file: JobFile) {
    if (disabled) return;
    if (!(await confirmDialog(`Remove ${file.name} from this job?`))) return;
    const ok = await crm.deleteJobFile(file.id);
    if (ok) toast.success(`${file.name} removed.`);
  }

  function openPreview(file: JobFile) {
    setPreviewFile(file);
    void crm.logAudit({
      entityType: "job_file",
      entityId: file.id,
      action: "opened",
      after: { name: file.name, url: file.url },
      label: file.name,
      relatedJobId: file.jobId,
    });
  }

  async function copyShareLink(file: JobFile) {
    if (disabled) return;
    setSharingId(file.id);
    try {
      const url = await crm.shareJobFile(file.id);
      if (!url) return;
      await navigator.clipboard.writeText(url);
      toast.success("Share link copied. Anyone with the link can open this file.");
    } catch {
      toast.error("Could not copy that share link.");
    } finally {
      setSharingId(null);
    }
  }

  async function revokeShare(file: JobFile) {
    if (disabled) return;
    if (!(await confirmDialog(`Revoke the public link for ${file.name}?`))) return;
    setSharingId(file.id);
    try {
      const ok = await crm.revokeJobFileShare(file.id);
      if (ok) toast.success("Share link revoked.");
    } finally {
      setSharingId(null);
    }
  }

  return (
    <section className={cn("@container rounded-[12px] border bg-card p-4", className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">
            Uploads <span className="ml-1 font-normal text-muted-foreground tabular-nums">{files.length}</span>
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Private to your team. Share a link only when someone outside needs one file.
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => void attach(event.target.files)}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-card"
            disabled={busy || !job}
            title="Certificate of completion"
            onClick={() => setCertificateOpen(true)}
          >
            <Plus data-icon="inline-start" />
            Certificate
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="bg-card"
            disabled={busy || !job}
            title="Lifetime labor and material warranty"
            onClick={() => setWarrantyOpen(true)}
          >
            <Plus data-icon="inline-start" />
            Warranty
          </Button>
          <Button type="button" size="sm" variant="outline" className="bg-card" disabled={busy} onClick={() => setDirectoryOpen(true)}>
            <FolderOpen data-icon="inline-start" />
            From directory
          </Button>
        </div>
      </div>
      {job ? (
        <>
          <CompletionCertificateDialog job={job} open={certificateOpen} onOpenChange={setCertificateOpen} />
          <LaborWarrantyDialog job={job} open={warrantyOpen} onOpenChange={setWarrantyOpen} />
        </>
      ) : null}
      <Dialog open={directoryOpen} onOpenChange={setDirectoryOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Company file directory</DialogTitle>
            <DialogDescription>
              Copy a warranty, product sheet, or template onto this job. The original stays in Settings → File
              directory.
            </DialogDescription>
          </DialogHeader>
          <CompanyFilePickerList disabled={busy} onPick={(file) => attachFromDirectory(file)} />
        </DialogContent>
      </Dialog>
      <FilePreviewDialog
        file={previewFile}
        onOpenChange={(open) => {
          if (!open) setPreviewFile(null);
        }}
      />

      {files.length > 0 ? (
        visible.length > 0 ? (
          <div className="overflow-hidden rounded-[10px] border">
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="bg-muted/40 text-left text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-semibold">Name</th>
                  <th className="hidden w-36 px-3 py-2 font-semibold @lg:table-cell">Type</th>
                  <th className="hidden w-28 px-3 py-2 font-semibold @md:table-cell">Added</th>
                  <th className="hidden w-20 px-3 py-2 font-semibold @lg:table-cell">Size</th>
                  <th className="w-[4.5rem] px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((file) => {
                  const shared = Boolean(file.shareToken?.trim());
                  const signed = signedContractForFile(crm.estimates, file.id);
                  return (
                    <tr key={file.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <FileChip file={file} />
                          <button
                            type="button"
                            className="min-w-0 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                            onClick={() => openPreview(file)}
                            aria-label={`Preview ${file.name}`}
                          >
                            <span className="block truncate font-medium hover:underline">{file.name}</span>
                            {signed ? (
                              <span className="mt-0.5 block text-xs font-medium text-foreground">
                                Signed contract · {signed.number}
                              </span>
                            ) : null}
                            <span className="mt-0.5 block text-xs text-muted-foreground @md:hidden">
                              {[formatDate(file.createdAt), formatFileSize(file.sizeBytes), shared ? "shared" : null]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </button>
                        </div>
                      </td>
                      <td className="hidden px-3 py-2 @lg:table-cell">
                        <Badge variant="outline" className="font-medium text-foreground/80">
                          {fileTypeLabel(file)}
                        </Badge>
                      </td>
                      <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground @md:table-cell">
                        {formatDate(file.createdAt)}
                        {shared ? <span className="ml-1.5 text-xs">· shared</span> : null}
                      </td>
                      <td className="hidden px-3 py-2 whitespace-nowrap text-muted-foreground tabular-nums @lg:table-cell">
                        {formatFileSize(file.sizeBytes)}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={disabled || sharingId === file.id}
                            onClick={() => void copyShareLink(file)}
                            aria-label={shared ? `Copy share link for ${file.name}` : `Share ${file.name}`}
                            title={shared ? "Copy share link" : "Create share link"}
                          >
                            <Link2 className="size-3.5" />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={<Button type="button" size="icon-sm" variant="ghost" aria-label={`More for ${file.name}`} />}
                            >
                              <MoreHorizontal className="size-3.5" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-44">
                              <DropdownMenuItem onClick={() => openPreview(file)}>Preview</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => window.open(file.url, "_blank", "noopener,noreferrer")}>
                                <Download />
                                Open in new tab
                              </DropdownMenuItem>
                              {shared ? (
                                <DropdownMenuItem disabled={disabled || sharingId === file.id} onClick={() => void revokeShare(file)}>
                                  <Link2Off />
                                  Revoke share link
                                </DropdownMenuItem>
                              ) : null}
                              {!signed && isContractScan(file) ? (
                                <DropdownMenuItem disabled={disabled} onClick={() => setPaperFileId(file.id)}>
                                  Use as signed contract
                                </DropdownMenuItem>
                              ) : null}
                              {signed ? null : (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem variant="destructive" disabled={disabled} onClick={() => void remove(file)}>
                                    <Trash2 />
                                    Remove from job
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-[10px] border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
            No uploads match “{search.trim()}”.
          </p>
        )
      ) : null}

      {paperFileId ? (
        <RecordSignedContractDialog
          open
          onOpenChange={(next) => {
            if (!next) setPaperFileId(null);
          }}
          jobId={jobId}
          initialFileId={paperFileId}
        />
      ) : null}
      <FileDropZone disabled={busy} onFiles={(dropped) => void attach(dropped)}>
        {(dragOver) => (
          <button
            type="button"
            className={cn(
              "mt-3 flex w-full items-center justify-center gap-2 rounded-[10px] border border-dashed px-3 text-sm text-muted-foreground transition-colors",
              files.length === 0 ? "py-8" : "py-3",
              dragOver ? "border-primary bg-primary/5 text-foreground" : "border-border bg-muted/20 hover:bg-muted/40",
            )}
            aria-label="Drop files to attach them to this job"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="size-3.5" aria-hidden="true" />
            {uploading ? (
              "Uploading…"
            ) : dragOver ? (
              "Drop to attach"
            ) : (
              <span>
                Drop PDFs, photos, spreadsheets or docs here — or{" "}
                <span className="font-medium text-primary">browse</span>
              </span>
            )}
          </button>
        )}
      </FileDropZone>
    </section>
  );
}

const CHIP_TONES: Record<string, string> = {
  PDF: "bg-rose-50 text-rose-700 border-rose-100",
  DOC: "bg-sky-50 text-sky-700 border-sky-100",
  DOCX: "bg-sky-50 text-sky-700 border-sky-100",
  XLS: "bg-emerald-50 text-emerald-700 border-emerald-100",
  XLSX: "bg-emerald-50 text-emerald-700 border-emerald-100",
  CSV: "bg-emerald-50 text-emerald-700 border-emerald-100",
  ZIP: "bg-amber-50 text-amber-800 border-amber-100",
};

function FileChip({ file }: { file: JobFile }) {
  if (file.mimeType.startsWith("image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={file.url} alt="" className="size-9 shrink-0 rounded-md border object-cover" />
    );
  }
  const label = fileExtensionLabel(file);
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-md border text-xs font-bold tracking-wide",
        CHIP_TONES[label] ?? "border-border bg-muted text-muted-foreground",
      )}
    >
      {label.slice(0, 4)}
    </span>
  );
}
