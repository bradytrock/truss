"use client";

import { useRef, useState, type FormEvent } from "react";
import { Download, Link2, Mail, Pin, Plus, Send, X } from "lucide-react";
import { PhoneInput } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { smsSegmentCount } from "@/lib/automations/merge";
import { ESTIMATE_EMAIL_BUTTON } from "@/lib/email-templates";
import { formatPhoneInput } from "@/lib/phone";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export type EstimateSendPerson = {
  id: string;
  name: string;
  role: string;
  phone: string;
  email: string;
  textOn: boolean;
  emailOn: boolean;
  editing: "text" | "email" | null;
};

export type EstimateSendTemplate = {
  id: string;
  label: string;
};

function insertAtCursor(value: string, insert: string, field: HTMLTextAreaElement | HTMLInputElement | null) {
  const start = field?.selectionStart ?? value.length;
  const end = field?.selectionEnd ?? value.length;
  const gap = start > 0 && value[start - 1] && !/\s/.test(value[start - 1]) ? " " : "";
  const next = `${value.slice(0, start)}${gap}${insert}${value.slice(end)}`;
  const cursor = start + gap.length + insert.length;
  return { next, cursor };
}

function previewClock() {
  return `Today ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

function MessageBubble({ text, url }: { text: string; url: string }) {
  const link = url.trim();
  const index = link ? text.indexOf(link) : -1;
  if (index < 0) {
    return <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{text || "Write a message to preview it."}</p>;
  }
  const host = (() => {
    try {
      return new URL(link).host.replace(/^www\./, "");
    } catch {
      return link;
    }
  })();
  return (
    <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
      {text.slice(0, index)}
      <span className="text-primary">{host}</span>
      {text.slice(index + link.length)}
    </p>
  );
}

export function EstimateSendComposer({
  number,
  title,
  subtitle,
  signedLabel,
  onResign,
  people,
  onToggleChannel,
  onEditChannel,
  onPhone,
  onEmail,
  canAddSigner,
  addingSigner,
  draftName,
  draftPhone,
  draftEmail,
  addingPending,
  onStartAdd,
  onCancelAdd,
  onDraftName,
  onDraftPhone,
  onDraftEmail,
  onSubmitSigner,
  messageMode,
  onMessageMode,
  templates,
  activeTemplateId,
  onApplyTemplate,
  onSaveTemplate,
  message,
  onMessage,
  subject,
  onSubject,
  emailHeadline,
  onEmailHeadline,
  emailBody,
  onEmailBody,
  inserts,
  pmName,
  pmTitle,
  pmPhone,
  pmNote,
  includePm,
  skipPmOnText,
  onPmNote,
  onIncludePm,
  onSkipPmOnText,
  previewText,
  previewUrl,
  previewCompany,
  previewTitle,
  previewDomain,
  previewSubject,
  previewHeadline,
  previewEmailBody,
  linkMissing,
  onCopy,
  onDownload,
  onTest,
  onSend,
  sendLabel,
  pending,
  canSend,
}: {
  number: string;
  title: string;
  subtitle: string;
  signedLabel: string;
  onResign?: () => void;
  people: EstimateSendPerson[];
  onToggleChannel: (id: string, field: "text" | "email", checked: boolean) => void;
  onEditChannel: (id: string, field: "text" | "email" | null) => void;
  onPhone: (id: string, value: string) => void;
  onEmail: (id: string, value: string) => void;
  canAddSigner: boolean;
  addingSigner: boolean;
  draftName: string;
  draftPhone: string;
  draftEmail: string;
  addingPending: boolean;
  onStartAdd: () => void;
  onCancelAdd: () => void;
  onDraftName: (value: string) => void;
  onDraftPhone: (value: string) => void;
  onDraftEmail: (value: string) => void;
  onSubmitSigner: (event: FormEvent) => void;
  messageMode: "text" | "email";
  onMessageMode: (mode: "text" | "email") => void;
  templates: EstimateSendTemplate[];
  activeTemplateId: string | null;
  onApplyTemplate: (id: string) => void;
  onSaveTemplate: (name: string) => void;
  message: string;
  onMessage: (value: string) => void;
  subject: string;
  onSubject: (value: string) => void;
  emailHeadline: string;
  onEmailHeadline: (value: string) => void;
  emailBody: string;
  onEmailBody: (value: string) => void;
  inserts: Array<{ id: string; label: string; value: string }>;
  pmName: string;
  pmTitle: string;
  pmPhone: string;
  pmNote: string;
  includePm: boolean;
  skipPmOnText: boolean;
  onPmNote: (value: string) => void;
  onIncludePm: (checked: boolean) => void;
  onSkipPmOnText: (checked: boolean) => void;
  previewText: string;
  previewUrl: string;
  previewCompany: string;
  previewTitle: string;
  previewDomain: string;
  previewSubject: string;
  previewHeadline: string;
  previewEmailBody: string;
  linkMissing: boolean;
  onCopy: () => void;
  onDownload?: () => void;
  onTest: () => void;
  onSend: () => void;
  sendLabel: string;
  pending: boolean;
  canSend: boolean;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const emailRef = useRef<HTMLTextAreaElement>(null);
  const [namingTemplate, setNamingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const clock = previewClock();
  const sms = smsSegmentCount(messageMode === "text" ? message : emailBody);
  const companyInitials = initials(previewCompany) || "•";
  const pmInitials = initials(pmName) || "•";
  const showLinkCard = Boolean(previewUrl) && previewText.includes(previewUrl);

  function insert(value: string) {
    if (!value) return;
    const field = messageMode === "text" ? textRef.current : emailRef.current;
    const current = messageMode === "text" ? message : emailBody;
    const { next, cursor } = insertAtCursor(current, value, field);
    if (messageMode === "text") onMessage(next);
    else onEmailBody(next);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(cursor, cursor);
    });
  }

  function saveTemplate(event?: FormEvent) {
    event?.preventDefault();
    const name = templateName.trim();
    if (!name) return;
    onSaveTemplate(name);
    setTemplateName("");
    setNamingTemplate(false);
  }

  return (
    <>
      <DialogClose className="absolute top-4 right-4 z-10 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-4" />
        <span className="sr-only">Close</span>
      </DialogClose>
      <div className="flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4 pr-14">
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
            Proposal{number ? ` · ${number}` : ""}
          </p>
          <DialogTitle className="mt-1 font-sans text-[1.35rem] leading-snug font-semibold tracking-tight">
            {title}
            {subtitle ? <span className="ml-2 font-normal text-muted-foreground">{subtitle}</span> : null}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Edit the text and the email, then send this proposal. Each signer gets a private link.
          </DialogDescription>
        </div>
        {signedLabel ? (
          <div className="mt-1 flex shrink-0 flex-col items-end gap-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              <CheckMark />
              {signedLabel}
            </span>
            {onResign ? (
              <button type="button" className="text-xs font-medium text-primary" onClick={onResign}>
                Re-sign
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.12fr)_minmax(280px,0.88fr)]">
        <div className="min-h-0 overflow-y-auto px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Send to</h2>
            {canAddSigner && !addingSigner ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary"
                onClick={onStartAdd}
              >
                <Plus className="size-3.5" />
                Add another signer
              </button>
            ) : null}
          </div>

          <ul className="mt-3 space-y-4">
            {people.map((person) => (
              <li key={person.id}>
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background">
                    {initials(person.name) || "•"}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{person.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {person.role} · private link, no login
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <ChannelChip
                    label="Text"
                    checked={person.textOn}
                    editing={person.editing === "text"}
                    value={person.phone ? formatPhoneInput(person.phone) : ""}
                    placeholder="Add mobile"
                    kind="tel"
                    onCheckedChange={(checked) => onToggleChannel(person.id, "text", checked)}
                    onEdit={() => onEditChannel(person.id, "text")}
                    onBlur={() => onEditChannel(person.id, null)}
                    onValueChange={(value) => onPhone(person.id, value)}
                  />
                  <ChannelChip
                    label="Email"
                    checked={person.emailOn}
                    editing={person.editing === "email"}
                    value={person.email}
                    placeholder="Add email"
                    kind="email"
                    onCheckedChange={(checked) => onToggleChannel(person.id, "email", checked)}
                    onEdit={() => onEditChannel(person.id, "email")}
                    onBlur={() => onEditChannel(person.id, null)}
                    onValueChange={(value) => onEmail(person.id, value)}
                  />
                </div>
              </li>
            ))}
          </ul>

          {addingSigner ? (
            <form className="mt-3 grid gap-2 rounded-xl border p-3" onSubmit={onSubmitSigner}>
              <Input
                autoFocus
                value={draftName}
                placeholder="Name"
                aria-label="Signer name"
                onChange={(event) => onDraftName(event.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <PhoneInput
                  value={draftPhone}
                  placeholder="Mobile"
                  aria-label="Signer mobile"
                  onValueChange={onDraftPhone}
                />
                <Input
                  type="email"
                  value={draftEmail}
                  placeholder="Email"
                  aria-label="Signer email"
                  onChange={(event) => onDraftEmail(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onCancelAdd}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={addingPending}>
                  {addingPending ? "Adding…" : "Add"}
                </Button>
              </div>
            </form>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Message</h2>
            <div className="inline-flex rounded-lg border bg-muted/50 p-0.5" role="tablist" aria-label="Message channel">
              {(
                [
                  ["text", "Text"],
                  ["email", "Email"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={messageMode === key}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-medium",
                    messageMode === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                  onClick={() => onMessageMode(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {templates.map((template) => (
              <button
                key={template.id}
                type="button"
                className={cn(
                  "rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-foreground/80",
                  activeTemplateId === template.id && "bg-card ring-1 ring-border",
                )}
                onClick={() => onApplyTemplate(template.id)}
              >
                {template.label}
              </button>
            ))}
            {namingTemplate ? (
              <form className="ml-auto flex items-center gap-1.5" onSubmit={saveTemplate}>
                <Input
                  autoFocus
                  value={templateName}
                  aria-label="Template name"
                  placeholder="Template name"
                  className="h-7 w-36 text-xs"
                  onChange={(event) => setTemplateName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setNamingTemplate(false);
                      setTemplateName("");
                    }
                  }}
                />
                <button type="submit" className="text-xs font-medium text-primary">
                  Save
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="ml-auto text-sm font-medium text-primary"
                onClick={() => setNamingTemplate(true)}
              >
                Save as template
              </button>
            )}
          </div>

          {messageMode === "email" ? (
            <div className="mt-3 grid gap-2">
              <Input
                aria-label="Email subject"
                value={subject}
                placeholder="Subject"
                onChange={(event) => onSubject(event.target.value)}
              />
              <Input
                aria-label="Email headline"
                value={emailHeadline}
                placeholder="Headline"
                onChange={(event) => onEmailHeadline(event.target.value)}
              />
            </div>
          ) : null}

          <Textarea
            ref={messageMode === "text" ? textRef : emailRef}
            aria-label={messageMode === "text" ? "Text message" : "Email message"}
            rows={5}
            value={messageMode === "text" ? message : emailBody}
            placeholder={messageMode === "text" ? "Text that goes to their phone" : "Paragraph in the email"}
            className="mt-3 min-h-24 resize-y bg-card"
            onChange={(event) =>
              messageMode === "text" ? onMessage(event.target.value) : onEmailBody(event.target.value)
            }
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Insert</span>
            {inserts.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={!item.value}
                className="rounded-full border bg-card px-2.5 py-1 text-xs text-foreground/80 disabled:opacity-40"
                onClick={() => insert(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {sms.chars} characters
            {messageMode === "text" && sms.segments > 0 ? ` · ${sms.segments} SMS` : ""}
          </p>
          {linkMissing ? (
            <p className="mt-1 text-xs text-primary">Keep the link in the text so they can open the proposal.</p>
          ) : null}

          <section className="mt-5 rounded-xl border p-3">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                {pmInitials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Message from your Project Manager</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[pmName, pmTitle, pmPhone ? formatPhoneInput(pmPhone) : ""].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-sm">
                <Checkbox
                  checked={includePm}
                  aria-label="Include project manager message"
                  onCheckedChange={(value) => onIncludePm(Boolean(value))}
                />
                <button type="button" onClick={() => onIncludePm(!includePm)}>
                  Include
                </button>
              </div>
            </div>
            <Textarea
              aria-label="Project manager message"
              rows={3}
              value={pmNote}
              disabled={!includePm}
              placeholder="A short note from you. It opens the proposal, above the line items."
              className="mt-3 min-h-16 resize-y bg-card"
              onChange={(event) => onPmNote(event.target.value)}
            />
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Pin className="size-3.5" />
                Pinned at the top of the proposal page
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-3.5" />
                Shown in the email
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2 text-sm">
              <Checkbox
                checked={skipPmOnText}
                disabled={!includePm}
                aria-label="Leave the project manager message off the text"
                onCheckedChange={(value) => onSkipPmOnText(Boolean(value))}
              />
              <button
                type="button"
                className="text-left disabled:opacity-50"
                disabled={!includePm}
                onClick={() => onSkipPmOnText(!skipPmOnText)}
              >
                Not added to the text (keeps it short)
              </button>
            </div>
          </section>
        </div>

        <aside className="min-h-0 overflow-y-auto border-t bg-[#f6f5f8] px-5 py-4 lg:border-t-0 lg:border-l">
          <h2 className="text-sm font-semibold">Live preview</h2>
          {messageMode === "text" ? (
            <div className="mt-3 rounded-[18px] bg-white px-4 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.04]">
              <div className="flex flex-col items-center text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {companyInitials}
                </span>
                <p className="mt-2 text-sm font-semibold">{previewCompany || "Your company"}</p>
                <p className="text-xs text-muted-foreground">{clock}</p>
              </div>
              <div className="mt-5">
                <div className="max-w-[92%] rounded-[18px] bg-[#f1f0f3] px-3.5 py-2.5">
                  <MessageBubble text={previewText} url={previewUrl} />
                </div>
                {showLinkCard ? (
                  <div className="mt-2 max-w-[280px] overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
                    <div className="bg-neutral-950 px-4 py-7 text-center">
                      <p className="text-[13px] font-semibold tracking-[0.14em] text-white uppercase">
                        {previewCompany || "Proposal"}
                      </p>
                    </div>
                    <div className="px-3.5 py-3">
                      <p className="text-sm">{previewTitle}</p>
                      {previewDomain ? <p className="mt-0.5 text-xs text-muted-foreground">{previewDomain}</p> : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-[18px] bg-white px-4 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.04]">
              <p className="text-[11px] font-medium tracking-[0.14em] text-muted-foreground uppercase">Email</p>
              <p className="mt-2 text-sm font-semibold break-words">{previewSubject || "Subject"}</p>
              {previewHeadline ? (
                <p className="mt-4 text-sm leading-relaxed break-words">{previewHeadline}</p>
              ) : null}
              <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground/90">
                {previewEmailBody || "Write the email to preview it."}
              </p>
              <div className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
                {ESTIMATE_EMAIL_BUTTON}
              </div>
            </div>
          )}
        </aside>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 border-t px-3 py-3">
        <Button type="button" variant="ghost" className="text-muted-foreground" disabled={pending || !previewUrl} onClick={onCopy}>
          <Link2 />
          Copy link
        </Button>
        {onDownload ? (
          <Button type="button" variant="ghost" className="text-muted-foreground" disabled={pending} onClick={onDownload}>
            <Download />
            Download PDF
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="ml-auto bg-card" disabled={pending || !previewUrl} onClick={onTest}>
          Send test to me
        </Button>
        <Button type="button" className="h-10 rounded-[10px] px-3.5" disabled={pending || !canSend} onClick={onSend}>
          <Send />
          {sendLabel}
        </Button>
      </div>
    </>
  );
}

function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
      <path
        d="M3.5 8.2 6.4 11l6.1-6.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChannelChip({
  label,
  checked,
  editing,
  value,
  placeholder,
  kind,
  onCheckedChange,
  onEdit,
  onBlur,
  onValueChange,
}: {
  label: string;
  checked: boolean;
  editing: boolean;
  value: string;
  placeholder: string;
  kind: "tel" | "email";
  onCheckedChange: (checked: boolean) => void;
  onEdit: () => void;
  onBlur: () => void;
  onValueChange: (value: string) => void;
}) {
  return (
    <div
      className={cn(
        "inline-flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5",
        checked ? "border-primary/40 bg-primary/5" : "bg-card",
      )}
    >
      <Checkbox checked={checked} aria-label={label} onCheckedChange={(next) => onCheckedChange(Boolean(next))} />
      {editing ? (
        kind === "tel" ? (
          <PhoneInput
            autoFocus
            value={value}
            aria-label={`${label} number`}
            placeholder={placeholder}
            className="h-6 w-36 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
            onValueChange={onValueChange}
            onBlur={onBlur}
          />
        ) : (
          <Input
            autoFocus
            type="email"
            value={value}
            aria-label={`${label} address`}
            placeholder={placeholder}
            className="h-6 w-48 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
            onChange={(event) => onValueChange(event.target.value)}
            onBlur={onBlur}
          />
        )
      ) : (
        <button
          type="button"
          className={cn("max-w-56 truncate text-left text-sm", value ? "text-foreground" : "text-muted-foreground")}
          onClick={onEdit}
        >
          {value || placeholder}
        </button>
      )}
    </div>
  );
}
