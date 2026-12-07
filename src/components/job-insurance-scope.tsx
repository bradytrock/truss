"use client";

import { useRef, useState, type ReactNode } from "react";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/currency-input";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCrm } from "@/lib/crm-store";
import { formatCurrencyFull } from "@/lib/format";
import {
  CLAIM_DOCUMENT_ROLE_LABELS,
  CLAIM_DOCUMENT_ROLES,
  applyLineTotalsToClaim,
  emptyClaimLineItem,
  type ClaimDocument,
  type ClaimDocumentRole,
  type ClaimLineItem,
  type JobInsurance,
} from "@/lib/insurance";
import {
  INSURANCE_CSV_TEMPLATE,
  isEsxFileName,
  parseInsuranceEstimateCsv,
  xactimateEsxEmptyState,
} from "@/lib/insurance-import";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function MoneyField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <CurrencyInput
        value={value || ""}
        disabled={disabled}
        aria-label={label}
        onValueChange={(text) => {
          const amount = Number(text);
          onChange(text === "" || text === "." || !Number.isFinite(amount) ? 0 : amount);
        }}
      />
    </Field>
  );
}

export function JobInsuranceScopeSection({
  draft,
  readOnly,
  patch,
}: {
  draft: JobInsurance;
  readOnly: boolean;
  patch: (partial: Partial<JobInsurance>) => void;
}) {
  const crm = useCrm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [esxNotice, setEsxNotice] = useState<string | null>(null);
  const jobFiles = (crm.jobFiles ?? []).filter((file) => file.jobId === draft.jobId);
  const baseLines = draft.lineItems.filter((line) => !line.supplementId);
  const lineRcv = baseLines.reduce((sum, line) => sum + line.rcv, 0);

  function setLines(lineItems: ClaimLineItem[]) {
    const next = applyLineTotalsToClaim({ ...draft, lineItems });
    patch({
      lineItems: next.lineItems,
      rcv: next.rcv,
      acv: next.acv,
      depreciation: next.depreciation,
    });
  }

  function updateLine(id: string, partial: Partial<ClaimLineItem>) {
    setLines(draft.lineItems.map((line) => (line.id === id ? { ...line, ...partial } : line)));
  }

  async function onPickFile(list: FileList | null) {
    const file = list?.[0];
    if (!file || readOnly) return;
    setEsxNotice(null);
    if (isEsxFileName(file.name)) {
      const empty = xactimateEsxEmptyState();
      setEsxNotice(`${empty.title}. ${empty.description} Credentials: ${empty.credentials.join(", ")}.`);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setImporting(true);
    try {
      if (/\.(csv|tsv|txt)$/i.test(file.name)) {
        const text = await file.text();
        const preview = parseInsuranceEstimateCsv(text);
        if (!preview.lines.length) {
          toast.error(preview.issues[0]?.message ?? "No line items in that CSV.");
          return;
        }
        setLines([...draft.lineItems.filter((line) => line.supplementId), ...preview.lines]);
        toast.success(`Imported ${preview.lines.length} line${preview.lines.length === 1 ? "" : "s"} from CSV.`);
        if (preview.issues.length) toast.message(`${preview.issues.length} row warning${preview.issues.length === 1 ? "" : "s"}.`);
        return;
      }

      const form = new FormData();
      form.set("jobId", draft.jobId);
      form.set("file", file);
      form.set("mode", "replace");
      const response = await fetch("/api/insurance/import", { method: "POST", body: form });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        needsCredentials?: boolean;
        credentials?: string[];
        title?: string;
        lines?: ClaimLineItem[];
        issues?: { line: number; message: string }[];
        totals?: { rcv: number };
      };
      if (!response.ok) {
        if (body.needsCredentials && body.credentials?.length) {
          setEsxNotice(
            `${body.title ?? "Xactimate .esx needs credentials"}. ${body.error ?? ""} Credentials: ${body.credentials.join(", ")}.`,
          );
          return;
        }
        toast.error(body.error ?? "Could not import that file.");
        return;
      }
      const lines = Array.isArray(body.lines) ? body.lines : [];
      if (!lines.length) {
        toast.error(body.issues?.[0]?.message ?? "No line items found in that file.");
        return;
      }
      setLines([...draft.lineItems.filter((line) => line.supplementId), ...lines]);
      toast.success(`Imported ${lines.length} line${lines.length === 1 ? "" : "s"}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not import that file.");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function downloadTemplate() {
    const blob = new Blob([INSURANCE_CSV_TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "insurance-estimate-lines.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function linkJobFile(jobFileId: string, role: ClaimDocumentRole) {
    if (!jobFileId || draft.documents.some((doc) => doc.jobFileId === jobFileId)) return;
    const file = jobFiles.find((item) => item.id === jobFileId);
    patch({
      documents: [
        ...draft.documents,
        {
          id: crypto.randomUUID(),
          jobFileId,
          role,
          label: file?.name ?? "Claim document",
          supplementId: null,
          attachedAt: new Date().toISOString(),
        },
      ],
    });
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-[12px] border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium">Carrier scope</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Line items from the estimate. Totals roll into RCV / ACV when you import or edit.
              {baseLines.length ? ` · ${formatCurrencyFull(lineRcv)} on scope` : ""}
            </p>
          </div>
          {readOnly ? null : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
                CSV template
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={importing}
                onClick={() => fileRef.current?.click()}
              >
                <FileUp className="size-3.5" />
                {importing ? "Importing…" : "Import CSV / PDF"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setLines([
                    ...draft.lineItems,
                    { ...emptyClaimLineItem(crypto.randomUUID()), source: "manual" },
                  ])
                }
              >
                <Plus className="size-3.5" />
                Add line
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.tsv,.txt,.pdf,.esx,text/csv,application/pdf"
                className="hidden"
                onChange={(event) => void onPickFile(event.target.files)}
              />
            </div>
          )}
        </div>

        {esxNotice ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {esxNotice}
          </div>
        ) : null}

        {baseLines.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Import a Xactimate CSV or PDF printout, or add lines by hand. .esx files need Verisk credentials on the
            host — they are never mocked.
          </p>
        ) : (
          <ul className="space-y-3">
            {baseLines.map((line) => (
              <ScopeLineRow
                key={line.id}
                line={line}
                readOnly={readOnly}
                supplements={draft.supplements}
                onChange={(partial) => updateLine(line.id, partial)}
                onRemove={() => setLines(draft.lineItems.filter((item) => item.id !== line.id))}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-[12px] border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium">Claim documents</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Link files already on the job (scope PDFs, letters, check images). Upload new files on the Files tab.
            </p>
          </div>
        </div>
        {readOnly ? null : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1">
              <Field label="Job file">
                <Select
                  value="pick"
                  onValueChange={(value) => {
                    if (value && value !== "pick") linkJobFile(value, "scope");
                  }}
                  items={[
                    { value: "pick", label: jobFiles.length ? "Pick a file" : "No files on this job yet" },
                    ...jobFiles
                      .filter((file) => !draft.documents.some((doc) => doc.jobFileId === file.id))
                      .map((file) => ({ value: file.id, label: file.name })),
                  ]}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={jobFiles.length ? "Pick a file" : "No files on this job yet"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pick">{jobFiles.length ? "Pick a file" : "No files on this job yet"}</SelectItem>
                    {jobFiles
                      .filter((file) => !draft.documents.some((doc) => doc.jobFileId === file.id))
                      .map((file) => (
                        <SelectItem key={file.id} value={file.id}>
                          {file.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </div>
        )}
        {draft.documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">No claim documents linked yet.</p>
        ) : (
          <ul className="space-y-2">
            {draft.documents.map((doc) => (
              <DocumentRow
                key={doc.id}
                doc={doc}
                fileName={jobFiles.find((file) => file.id === doc.jobFileId)?.name ?? doc.label}
                fileUrl={jobFiles.find((file) => file.id === doc.jobFileId)?.url}
                readOnly={readOnly}
                onRole={(role) =>
                  patch({
                    documents: draft.documents.map((item) => (item.id === doc.id ? { ...item, role } : item)),
                  })
                }
                onRemove={() => patch({ documents: draft.documents.filter((item) => item.id !== doc.id) })}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ScopeLineRow({
  line,
  readOnly,
  supplements,
  onChange,
  onRemove,
}: {
  line: ClaimLineItem;
  readOnly: boolean;
  supplements: JobInsurance["supplements"];
  onChange: (partial: Partial<ClaimLineItem>) => void;
  onRemove: () => void;
}) {
  return (
    <li className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={line.cat}
          disabled={readOnly}
          placeholder="CAT"
          className="w-20"
          onChange={(event) => onChange({ cat: event.target.value.toUpperCase() })}
        />
        <Input
          value={line.sel}
          disabled={readOnly}
          placeholder="SEL"
          className="w-28"
          onChange={(event) => onChange({ sel: event.target.value })}
        />
        <Input
          value={line.description}
          disabled={readOnly}
          placeholder="Description"
          className="min-w-48 flex-1"
          onChange={(event) => onChange({ description: event.target.value })}
        />
        {readOnly ? null : (
          <Button type="button" variant="ghost" size="icon" aria-label="Remove line" onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Qty">
          <Input
            value={line.quantity || ""}
            disabled={readOnly}
            inputMode="decimal"
            onChange={(event) => {
              const quantity = Number(event.target.value);
              const nextQty = event.target.value === "" || !Number.isFinite(quantity) ? 0 : quantity;
              const rcv =
                nextQty && line.unitPrice ? Math.round(nextQty * line.unitPrice * 100) / 100 : line.rcv;
              onChange({ quantity: nextQty, rcv });
            }}
          />
        </Field>
        <Field label="Unit">
          <Input value={line.unit} disabled={readOnly} onChange={(event) => onChange({ unit: event.target.value })} />
        </Field>
        <MoneyField
          label="Unit price"
          value={line.unitPrice}
          disabled={readOnly}
          onChange={(unitPrice) => {
            const rcv =
              line.quantity && unitPrice ? Math.round(line.quantity * unitPrice * 100) / 100 : line.rcv;
            onChange({ unitPrice, rcv });
          }}
        />
        <MoneyField label="RCV" value={line.rcv} disabled={readOnly} onChange={(rcv) => onChange({ rcv })} />
        <MoneyField label="ACV" value={line.acv} disabled={readOnly} onChange={(acv) => onChange({ acv })} />
        <MoneyField
          label="Depreciation"
          value={line.depreciation}
          disabled={readOnly}
          onChange={(depreciation) => onChange({ depreciation })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Section">
          <Input
            value={line.section}
            disabled={readOnly}
            onChange={(event) => onChange({ section: event.target.value })}
          />
        </Field>
        <Field label="Move to supplement">
          <Select
            value={line.supplementId ?? "base"}
            disabled={readOnly || supplements.length === 0}
            onValueChange={(value) => onChange({ supplementId: !value || value === "base" ? null : value })}
            items={[
              { value: "base", label: "Base scope" },
              ...supplements.map((item) => ({
                value: item.id,
                label: item.title.trim() || "Untitled supplement",
              })),
            ]}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="base">Base scope</SelectItem>
              {supplements.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.title.trim() || "Untitled supplement"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Source">
          <Input value={line.source} disabled readOnly />
        </Field>
      </div>
    </li>
  );
}

function DocumentRow({
  doc,
  fileName,
  fileUrl,
  readOnly,
  onRole,
  onRemove,
}: {
  doc: ClaimDocument;
  fileName: string;
  fileUrl?: string;
  readOnly: boolean;
  onRole: (role: ClaimDocumentRole) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
      {fileUrl ? (
        <a href={fileUrl} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
          {fileName}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{fileName}</span>
      )}
      <Select
        value={doc.role}
        disabled={readOnly}
        onValueChange={(value) => {
          if (value) onRole(value as ClaimDocumentRole);
        }}
        items={CLAIM_DOCUMENT_ROLES.map((role) => ({ value: role, label: CLAIM_DOCUMENT_ROLE_LABELS[role] }))}
      >
        <SelectTrigger className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CLAIM_DOCUMENT_ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {CLAIM_DOCUMENT_ROLE_LABELS[role]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {readOnly ? null : (
        <Button type="button" variant="ghost" size="icon" aria-label="Unlink document" onClick={onRemove}>
          <Trash2 className="size-3.5" />
        </Button>
      )}
    </li>
  );
}

export function SupplementLinesEditor({
  draft,
  supplementId,
  readOnly,
  patch,
}: {
  draft: JobInsurance;
  supplementId: string;
  readOnly: boolean;
  patch: (partial: Partial<JobInsurance>) => void;
}) {
  const lines = draft.lineItems.filter((line) => line.supplementId === supplementId);
  const requested = lines.reduce((sum, line) => sum + line.rcv, 0);

  function setLines(lineItems: ClaimLineItem[]) {
    const nextSupplements = draft.supplements.map((item) =>
      item.id === supplementId
        ? {
            ...item,
            lineIds: lineItems.filter((line) => line.supplementId === supplementId).map((line) => line.id),
            requested: item.requested || requested,
          }
        : item,
    );
    // Recompute requested from lines when lines exist
    const withRequested = nextSupplements.map((item) => {
      if (item.id !== supplementId) return item;
      const delta = lineItems.filter((line) => line.supplementId === supplementId).reduce((sum, line) => sum + line.rcv, 0);
      return delta ? { ...item, requested: delta, lineIds: lineItems.filter((l) => l.supplementId === supplementId).map((l) => l.id) } : item;
    });
    patch({ lineItems, supplements: withRequested });
  }

  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Line-item delta{lines.length ? ` · ${formatCurrencyFull(requested)}` : ""}
        </p>
        {readOnly ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              setLines([
                ...draft.lineItems,
                {
                  ...emptyClaimLineItem(crypto.randomUUID()),
                  supplementId,
                  source: "manual",
                  description: "",
                },
              ])
            }
          >
            <Plus className="size-3.5" />
            Add delta line
          </Button>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="text-xs text-muted-foreground">Optional. Add the lines the carrier left off, or move them from scope above.</p>
      ) : (
        <ul className="space-y-2">
          {lines.map((line) => (
            <li key={line.id} className="grid gap-2 sm:grid-cols-[1fr_5rem_6rem_auto]">
              <Input
                value={line.description}
                disabled={readOnly}
                placeholder="What was left off"
                onChange={(event) =>
                  setLines(
                    draft.lineItems.map((item) =>
                      item.id === line.id ? { ...item, description: event.target.value } : item,
                    ),
                  )
                }
              />
              <Input
                value={line.quantity || ""}
                disabled={readOnly}
                placeholder="Qty"
                onChange={(event) => {
                  const quantity = Number(event.target.value);
                  setLines(
                    draft.lineItems.map((item) =>
                      item.id === line.id
                        ? {
                            ...item,
                            quantity: event.target.value === "" || !Number.isFinite(quantity) ? 0 : quantity,
                          }
                        : item,
                    ),
                  );
                }}
              />
              <CurrencyInput
                value={line.rcv || ""}
                disabled={readOnly}
                aria-label="Line RCV"
                onValueChange={(text) => {
                  const amount = Number(text);
                  setLines(
                    draft.lineItems.map((item) =>
                      item.id === line.id
                        ? { ...item, rcv: text === "" || !Number.isFinite(amount) ? 0 : amount }
                        : item,
                    ),
                  );
                }}
              />
              {readOnly ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove delta line"
                  onClick={() => setLines(draft.lineItems.filter((item) => item.id !== line.id))}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
