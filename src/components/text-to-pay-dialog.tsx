"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, formatMoney, formatPhone } from "@/lib/format";
import {
  textPayPaymentForLink,
  textToPayMessage,
  textToPayPaidLabel,
  textToPaySendBlocked,
  textToPayStatusLink,
  type TextPayLinkRecord,
  type TextPayPerson,
} from "@/lib/text-to-pay";
import type { Payment } from "@/lib/types";

type PrepareResponse = {
  ok?: boolean;
  error?: string;
  reused?: boolean;
  link?: TextPayLinkRecord;
};

type SendResponse = {
  ok?: boolean;
  error?: string;
  results?: {
    to: string;
    name: string;
    contactId: string | null;
    ok: boolean;
    mocked?: boolean;
    handle?: string;
    error?: string;
  }[];
};

export function InvoiceTextPayStatus({
  invoiceId,
  payments,
  refreshKey,
}: {
  invoiceId: string;
  payments: Payment[];
  refreshKey: number;
}) {
  const [links, setLinks] = useState<TextPayLinkRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/invoices/${invoiceId}/text-to-pay`)
      .then((response) => response.json())
      .then((body: { links?: TextPayLinkRecord[] }) => {
        if (!cancelled) setLinks(Array.isArray(body.links) ? body.links : []);
      })
      .catch(() => {
        if (!cancelled) setLinks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [invoiceId, refreshKey]);

  const link = textToPayStatusLink(links);
  if (!link) return null;
  const payment = textPayPaymentForLink(link, payments);
  const standing = textToPayPaidLabel({ paidAt: link.paidAt, payment });
  const latest = [...link.sends].sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];

  return (
    <section className="rounded-md border bg-card px-4 py-3 text-sm">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Text to pay</p>
      {latest ? (
        <p className="mt-1">
          Texted {formatDate(latest.sentAt)}
          {latest.sentBy ? ` by ${latest.sentBy}` : ""}
        </p>
      ) : (
        <p className="mt-1">Payment link paid</p>
      )}
      {link.sends.length > 0 ? (
        <ul className="mt-1 text-muted-foreground">
          {link.sends.map((send) => (
            <li key={send.id}>
              {send.name || "Homeowner"} · {formatPhone(send.phone)}
              {send.sentAt !== latest?.sentAt ? ` · ${formatDate(send.sentAt)}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 font-medium">
        {standing === "paid"
          ? `Paid ${formatDate(payment?.paidAt || link.paidAt)}`
          : standing === "pending"
            ? "Card received · pending in accounting"
            : "Awaiting payment"}
      </p>
    </section>
  );
}

export function TextToPayDialog({
  open,
  onOpenChange,
  invoiceId,
  invoiceNumber,
  companyName,
  recipients,
  onTexted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string;
  invoiceNumber: string;
  companyName: string;
  recipients: TextPayPerson[];
  onTexted: (sent: {
    to: string;
    content: string;
    name: string;
    contactId?: string;
    handle?: string;
  }) => void | Promise<void>;
}) {
  const [phase, setPhase] = useState<"loading" | "compose" | "error">("loading");
  const [error, setError] = useState("");
  const [link, setLink] = useState<TextPayLinkRecord | null>(null);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [loadKey, setLoadKey] = useState<string | null>(null);
  const [draft, setDraft] = useState({ companyName, invoiceNumber, recipients });
  const openKey = open ? invoiceId : null;
  if (openKey !== loadKey) {
    setLoadKey(openKey);
    setSending(false);
    if (openKey) {
      setDraft({ companyName, invoiceNumber, recipients });
      setPhase("loading");
      setError("");
      setLink(null);
      setMessage("");
      setSelected(Object.fromEntries(recipients.map((person) => [person.id, true])));
    }
  }

  useEffect(() => {
    if (!open || !loadKey) return;
    let cancelled = false;
    const named = draft.recipients.filter((person) => person.name.trim());
    const customer = named.length === 1 ? named[0].name : "";
    void fetch(`/api/invoices/${invoiceId}/text-to-pay`, { method: "POST" })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as PrepareResponse | null;
        if (cancelled) return;
        if (!response.ok || !body?.link?.url) {
          setError(body?.error || "Could not create the payment link.");
          setPhase("error");
          return;
        }
        setLink(body.link);
        setMessage(
          textToPayMessage({
            company: draft.companyName,
            customer,
            number: draft.invoiceNumber,
            amount: body.link.amount,
            url: body.link.url,
          }),
        );
        setPhase("compose");
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not create the payment link.");
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open, loadKey, invoiceId, draft]);

  async function sendTexts() {
    if (!link || sendingRef.current) return;
    sendingRef.current = true;
    const chosen = recipients.filter((person) => selected[person.id]);
    const blocked = textToPaySendBlocked({
      content: message,
      url: link.url,
      recipients: chosen.map((person) => ({ phone: person.phone })),
    });
    if (blocked) {
      sendingRef.current = false;
      toast.error(blocked);
      return;
    }
    setSending(true);
    try {
      const response = await fetch(`/api/invoices/${invoiceId}/text-to-pay/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirm: true,
          linkId: link.id,
          content: message,
          recipients: chosen.map((person) => ({
            to: person.phone,
            name: person.name,
            contactId: person.id,
          })),
        }),
      });
      const body = (await response.json().catch(() => null)) as SendResponse | null;
      const results = body?.results ?? [];
      const delivered = results.filter((result) => result.ok);
      for (const result of delivered) {
        try {
          await onTexted({
            to: result.to,
            content: message.trim(),
            name: result.name,
            contactId: result.contactId || undefined,
            handle: result.handle,
          });
        } catch {
          // The text already went out. The invoice still records who it was sent to.
        }
      }
      if (!response.ok || delivered.length === 0) {
        toast.error(body?.error || "Could not send that text.");
        return;
      }
      const failed = results.filter((result) => !result.ok);
      if (results.some((result) => result.mocked)) {
        toast.message(
          "Photon is not connected for this company. The text is logged on the job. Add this office's Photon project under Settings → Photon.",
        );
      } else if (failed.length > 0) {
        toast.message(`Texted ${delivered.length}. ${failed[0]?.error || "One number did not go through."}`);
      } else {
        toast.success(delivered.length === 1 ? "Text sent." : `Texted ${delivered.length} homeowners.`);
      }
      onOpenChange(false);
    } catch {
      toast.error("Could not send that text.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const chosenCount = recipients.filter((person) => selected[person.id]).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="size-4" />
            Text to pay
          </DialogTitle>
          <DialogDescription>
            Preview the text for {invoiceNumber}. Nothing is sent until you click Send.
          </DialogDescription>
        </DialogHeader>

        {phase === "loading" ? (
          <p className="text-sm text-muted-foreground">Creating the payment link…</p>
        ) : null}

        {phase === "error" ? <p className="text-sm text-destructive">{error}</p> : null}

        {phase === "compose" && link ? (
          <div className="space-y-4">
            <p className="text-sm">
              Stripe will charge <span className="font-medium tabular-nums">{formatMoney(link.amount)}</span>
              {link.expiresAt ? ` · link good until ${formatDate(link.expiresAt)}` : ""}.
            </p>
            <div className="space-y-2">
              <Label>Send to</Label>
              <ul className="space-y-2">
                {recipients.map((person) => (
                  <li key={person.id} className="flex items-start gap-2">
                    <Checkbox
                      checked={selected[person.id] === true}
                      onCheckedChange={(value) =>
                        setSelected((current) => ({ ...current, [person.id]: value === true }))
                      }
                      aria-label={`Text ${person.name}`}
                    />
                    <span className="text-sm">
                      <span className="font-medium">{person.name}</span>
                      <span className="text-muted-foreground"> · {formatPhone(person.phone)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <Label htmlFor="text-to-pay-message">Message</Label>
              <Textarea
                id="text-to-pay-message"
                rows={5}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          {phase === "compose" ? (
            <Button type="button" onClick={() => void sendTexts()} disabled={sending || chosenCount === 0}>
              {sending ? "Sending…" : chosenCount > 1 ? `Send to ${chosenCount}` : "Send"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
