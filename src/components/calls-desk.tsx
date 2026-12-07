"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, Delete, Phone, PhoneOff, Mic, MicOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/page-chrome";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSoftphone } from "@/lib/calls/softphone";
import { formatPhoneInput } from "@/lib/phone";
import type { CallSessionRow } from "@/lib/calls/types";
import { recordingStatusLabel } from "@/lib/calls/compliance";
import { useCrm } from "@/lib/crm-store";
import { cn } from "@/lib/utils";
import { PRODUCT_NAME } from "@/lib/product";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const;

function elapsed(startedAt: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function CallsDesk({ variant = "page" }: { variant?: "page" | "popup" }) {
  const crm = useCrm();
  const phone = useSoftphone();
  const [digits, setDigits] = useState("");
  const [sessions, setSessions] = useState<CallSessionRow[]>([]);
  const [tick, setTick] = useState(0);
  const [transferStaffId, setTransferStaffId] = useState("");
  const [transferNumber, setTransferNumber] = useState("");
  const [transferBusy, setTransferBusy] = useState(false);
  const popup = variant === "popup";
  const people = useMemo(
    () =>
      crm.book.staff
        .filter((member) => !member.locked && member.id !== crm.effectiveStaff?.id)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name)),
    [crm.book.staff, crm.effectiveStaff?.id],
  );

  useEffect(() => {
    void fetch("/api/calls/sessions")
      .then((response) => response.json())
      .then((data: { sessions?: CallSessionRow[] }) => setSessions(data.sessions ?? []))
      .catch(() => setSessions([]));
  }, [phone.active?.sessionId]);

  useEffect(() => {
    if (!phone.active) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phone.active]);

  async function placeCall() {
    if (!digits.trim()) return;
    try {
      await phone.dial(digits);
      toast.success("Calling…");
    } catch {
      // toast handled in provider
    }
  }

  async function runColdTransfer() {
    if (!phone.active) return;
    setTransferBusy(true);
    try {
      await phone.coldTransfer({
        targetStaffId: transferStaffId || undefined,
        targetNumber: transferNumber || undefined,
      });
      setTransferStaffId("");
      setTransferNumber("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Transfer failed.");
    } finally {
      setTransferBusy(false);
    }
  }

  const emptyState =
    phone.missing || (!phone.ready && !phone.active && phone.incoming.length === 0) ? (
      <div className="rounded-lg border border-dashed px-4 py-5 text-sm text-muted-foreground">
        {phone.missing ? (
          <>
            Calling tables are not on this database yet. A company admin needs to run the calling
            migrations, then configure{" "}
            <Link href="/settings/calling" className="underline underline-offset-2">
              Settings → Calling
            </Link>
            .
          </>
        ) : (
          <>
            Softphone is not ready. Set LiveKit host credentials and provision trunks under{" "}
            <Link href="/settings/calling" className="underline underline-offset-2">
              Settings → Calling
            </Link>
            , then enable your softphone under People → Calling.
          </>
        )}
      </div>
    ) : null;

  const incoming = phone.incoming.length > 0 && !phone.active ? (
    <div className="mb-4 space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-3">
      {phone.incoming.map((leg) => (
        <div key={leg.legId} className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs tracking-wide text-muted-foreground uppercase">Incoming</p>
            <p className="truncate font-medium">
              {leg.contactName || formatPhoneInput(leg.fromNumber) || "Unknown caller"}
            </p>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={() => void phone.decline(leg.legId)}>
            Decline
          </Button>
          <Button type="button" size="sm" onClick={() => void phone.answer(leg.legId)}>
            Answer
          </Button>
        </div>
      ))}
    </div>
  ) : null;

  const pad = (
    <div className={cn("rounded-lg border px-4 py-5", popup && "border-0 px-0 py-0")}>
      {incoming}
      {phone.active ? (
        <div className="mb-4 space-y-3 rounded-lg border px-3 py-3">
          <div className="text-center">
            <p className="text-sm text-muted-foreground">
              {phone.active.direction === "inbound" ? "Inbound" : "Outbound"}
            </p>
            <p className="font-mono text-xl tracking-wide">
              {phone.active.direction === "inbound"
                ? formatPhoneInput(phone.active.fromNumber) || "Incoming call"
                : formatPhoneInput(phone.active.toNumber) || "Outbound call"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {elapsed(phone.active.startedAt + (tick >= 0 ? 0 : 0))}
            </p>
          </div>
          {phone.active.showConsent && phone.active.consentNotice ? (
            <p className="rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-xs text-muted-foreground">
              {phone.active.consentNotice}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => phone.toggleMute()}
            >
              {phone.muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              {phone.muted ? "Unmute" : "Mute"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="flex-1"
              onClick={() => void phone.hangup()}
            >
              <PhoneOff className="size-4" />
              End
            </Button>
          </div>
          <div className="space-y-2 border-t pt-3">
            <p className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <ArrowRightLeft className="size-3.5" />
              Cold transfer
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Teammate cell</Label>
                <Select value={transferStaffId} onValueChange={(value) => setTransferStaffId(value ?? "")}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Pick a seat" />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Or number</Label>
                <Input
                  value={transferNumber}
                  placeholder="(945) 555-0100"
                  onChange={(event) => setTransferNumber(formatPhoneInput(event.target.value))}
                />
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={transferBusy || (!transferStaffId && !transferNumber.trim())}
              onClick={() => void runColdTransfer()}
            >
              Transfer now
            </Button>
          </div>
        </div>
      ) : null}

      <p className="mb-3 text-center font-mono text-2xl tracking-wide">
        {digits || "Enter a number"}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <Button
            key={key}
            type="button"
            variant="secondary"
            className="h-12 text-lg"
            onClick={() => setDigits((value) => formatPhoneInput(value + key))}
          >
            {key}
          </Button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button
          type="button"
          variant="ghost"
          className="flex-1"
          onClick={() => setDigits((value) => value.slice(0, -1))}
        >
          <Delete className="size-4" />
          Clear
        </Button>
        <Button
          type="button"
          className="flex-1"
          disabled={phone.dialing || !digits.trim() || Boolean(phone.active) || phone.missing}
          onClick={() => void placeCall()}
        >
          <Phone className="size-4" />
          {phone.dialing ? "Dialing…" : "Call"}
        </Button>
      </div>
    </div>
  );

  const recent = (
    <section>
      <h2 className="mb-3 text-sm font-medium tracking-wide text-muted-foreground uppercase">
        Recent calls
      </h2>
      <ul className="divide-y rounded-lg border">
        {sessions.length === 0 ? (
          <li className="px-4 py-8 text-sm text-muted-foreground">No calls yet.</li>
        ) : (
          sessions.slice(0, popup ? 8 : 50).map((session) => (
            <li key={session.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span
                className={cn(
                  "size-2 rounded-full",
                  session.status === "active"
                    ? "bg-emerald-500"
                    : session.status === "missed"
                      ? "bg-amber-500"
                      : "bg-muted-foreground/40",
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {session.direction === "inbound"
                    ? formatPhoneInput(session.fromNumber) || "Inbound"
                    : formatPhoneInput(session.toNumber) || "Outbound"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {session.status}
                  {session.durationSeconds != null ? ` · ${session.durationSeconds}s` : ""}
                  {session.disposition ? ` · ${session.disposition}` : ""}
                  {session.recordingStatus && session.recordingStatus !== "none"
                    ? ` · ${recordingStatusLabel(session.recordingStatus)}`
                    : ""}
                </p>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
                  {session.contactId ? (
                    <Link href={`/contacts/${session.contactId}`} className="underline underline-offset-2">
                      Contact
                    </Link>
                  ) : null}
                  {session.jobId ? (
                    <Link href={`/jobs/${session.jobId}`} className="underline underline-offset-2">
                      Job
                    </Link>
                  ) : null}
                  {session.opportunityId && !session.jobId ? (
                    <Link
                      href={`/opportunities/${session.opportunityId}`}
                      className="underline underline-offset-2"
                    >
                      Lead
                    </Link>
                  ) : null}
                  {session.recordingUrl ? (
                    <a
                      href={session.recordingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      Recording
                    </a>
                  ) : null}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={Boolean(phone.active) || phone.missing}
                onClick={() => {
                  const number =
                    session.direction === "inbound" ? session.fromNumber : session.toNumber;
                  if (!number) return;
                  setDigits(formatPhoneInput(number));
                  void phone.dial(number);
                }}
              >
                Redial
              </Button>
            </li>
          ))
        )}
      </ul>
    </section>
  );

  if (popup) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="border-b px-4 py-3">
          <p className="text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            {PRODUCT_NAME}
          </p>
          <h1 className="font-heading text-lg font-medium tracking-tight">Dialer</h1>
        </header>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
          {emptyState}
          {pad}
          {recent}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <PageHeader
        title="Calls"
        description="Dial from your office Photon line through LiveKit. Softphone, cell, and missed-call voice agents share one control plane."
      />

      <div className="grid gap-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section className="space-y-4">
          {emptyState}
          {pad}
          <p className="text-sm text-muted-foreground">
            Configure queues and who rings under{" "}
            <Link href="/settings/calling" className="underline underline-offset-2">
              Settings → Calling
            </Link>
            . Per-seat softphone / cell mix is under{" "}
            <Link href="/settings/people/calling" className="underline underline-offset-2">
              People → Calling
            </Link>
            . Missed-call agents are under{" "}
            <Link href="/settings/people/voice" className="underline underline-offset-2">
              People → Voice
            </Link>
            .
          </p>
        </section>
        {recent}
      </div>
    </div>
  );
}
