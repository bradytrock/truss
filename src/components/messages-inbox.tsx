"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronsUpDown,
  FileText,
  MapPin,
  Paperclip,
  Pencil,
  Phone,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { PhoneInput } from "@/components/phone-input";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorBanner, LoadingScreen } from "@/components/page-chrome";
import { RecordErrorBoundary } from "@/components/record-error-boundary";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCrm } from "@/lib/crm-store";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  contactForPhone,
  contactsForTexting,
  conversationThreadKey,
  filterMessageThreads,
  jobForContact,
  messageThreads,
  messagesHref,
  phoneKey,
  resolveInboxThreadKey,
  type MessageThread,
} from "@/lib/job-messages";
import {
  addedThreadPeople,
  addableThreadPeople,
  implicitThreadCrew,
  openedAtFor,
  threadUnreadCount,
  viewerFromStaff,
  visibleInboxThreads,
} from "@/lib/message-threads";
import { formatInboxTime, formatPhone, formatTime, initials, localYmd, startOfWeek } from "@/lib/format";
import { firstName, formatPhoneInput, looksLikePhone } from "@/lib/phone";
import { mailHref } from "@/lib/job-emails";
import { jobRecordHref } from "@/lib/job-record";
import { confirmWorkColumnMove } from "@/lib/photo-checklist-client";
import { livePhotos } from "@/lib/photo-trash";
import { estimateTotals } from "@/lib/estimate-totals";
import { uploadViaApi } from "@/lib/storage/client-upload";
import { cn } from "@/lib/utils";
import { readNextStepFacts } from "@/lib/next-steps";
import { fallbackChatReplies, type WebsiteChatThread } from "@/lib/website-chat";
import { IMESSAGE_EFFECTS, IMESSAGE_TAPBACKS } from "@/lib/imessage";
import {
  appointmentLabel,
  buildInboxTimeline,
  firstHttpUrl,
  formatCallDuration,
  hostOf,
  inboxAddress,
  inboxMoney,
  inboxNextAction,
  inboxQueue,
  inboxRoleLabel,
  inboxSeen,
  inboxSlashQuery,
  inboxTextTemplates,
  inboxViewers,
  isAutomatedText,
  jobsForPeople,
  nextAppointment,
  onMyWayText,
  reviewRequestDraft,
  shortStaffName,
  textStatusLabel,
  textStatusTone,
  threadIsAutomated,
  threadIsMine,
  threadIsUnassigned,
  threadMatchesScope,
  threadOwnerId,
  type InboxCall,
  type InboxChannel,
  type InboxQueue,
  type InboxScope,
  type InboxTimelineEntry,
} from "@/lib/inbox-desk";
import { emptyJobInsurance } from "@/lib/insurance";
import type { Estimate, EstimateStatus, Job, Opportunity, TextMessage } from "@/lib/types";
import { confirmDialog } from "@/components/ui/confirm-dialog";
const CLOSED_KEY = "truss.inbox.closed";

function textOf(value: unknown) {
  return typeof value === "string" ? value : "";
}

function estimatesFor(
  estimates: Estimate[],
  jobId: string | null | undefined,
  opportunityId: string | null | undefined,
) {
  return estimates.filter(
    (estimate) =>
      estimate &&
      !estimate.archivedAt &&
      ((jobId && estimate.jobId === jobId) || (opportunityId && estimate.opportunityId === opportunityId)),
  );
}

type DeskMark = "Sold" | "Proposal" | "Inspection" | "Lead" | "Production" | "Done" | "";

function deskMark(input: {
  jobStatus?: string | null;
  stage?: string | null;
  signed: boolean;
  proposal: boolean;
}): DeskMark {
  if (input.jobStatus === "complete") return "Done";
  if (input.jobStatus === "in_progress" || input.jobStatus === "punch") return "Production";
  if (input.signed || input.stage === "awarded") return "Sold";
  if (
    input.proposal ||
    input.stage === "bid_submitted" ||
    input.stage === "interview" ||
    input.stage === "supplementing" ||
    input.stage === "estimating"
  ) {
    return "Proposal";
  }
  if (input.stage === "inspection") return "Inspection";
  if (input.jobStatus || input.stage) return "Lead";
  return "";
}

const MARK_CLASS: Record<Exclude<DeskMark, "">, string> = {
  Sold: "bg-[#e7f6ec] text-[#1c7a42]",
  Proposal: "bg-[#e7eefc] text-[#2f4fa8]",
  Inspection: "bg-[#e0f5f8] text-[#0e7490]",
  Lead: "bg-[#efefef] text-[#5e5e5e]",
  Production: "bg-[#f6efe4] text-[#8a5a24]",
  Done: "bg-[#ececec] text-[#3a3a3a]",
};

const HEADER_MARK: Record<Exclude<DeskMark, "">, string> = {
  Sold: "Job sold",
  Proposal: "Proposal out",
  Inspection: "Inspection",
  Lead: "New lead",
  Production: "In production",
  Done: "Job done",
};

const AVATAR_TONES = [
  "bg-[#f6e4dc] text-[#8a4b3a]",
  "bg-[#dce8f8] text-[#2f4f86]",
  "bg-[#e3f0e4] text-[#2f6b45]",
  "bg-[#efe6f6] text-[#5c3d86]",
  "bg-[#f8efd8] text-[#8a6a2f]",
];

function avatarTone(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash + char.charCodeAt(0)) % AVATAR_TONES.length;
  return AVATAR_TONES[hash] ?? AVATAR_TONES[0];
}

function looksLikeTestContact(name: string) {
  return /\btests?\b/i.test(name);
}

function threadDesk(
  estimates: Estimate[],
  job: { status?: string; street?: string; code?: string } | null | undefined,
  opportunity: { stage?: string; street?: string; code?: string } | null | undefined,
  jobId: string | null | undefined,
  opportunityId: string | null | undefined,
) {
  const related = estimatesFor(estimates, jobId, opportunityId);
  const signed = related.some((estimate) => estimate.status === "accepted");
  const proposal = related.some(
    (estimate) => estimate.status === "sent" || estimate.status === "viewed" || estimate.status === "accepted",
  );
  const mark = deskMark({
    jobStatus: job?.status,
    stage: opportunity?.stage,
    signed,
    proposal,
  });
  const place = (job?.street || opportunity?.street || "").trim();
  return { mark, signed, place };
}

function entryMatchesChannel(entry: InboxTimelineEntry, channel: InboxChannel) {
  if (channel === "all") return true;
  if (channel === "messages") return entry.kind === "text" || entry.kind === "email";
  if (channel === "texts") return entry.kind === "text";
  if (channel === "email") return entry.kind === "email";
  if (channel === "calls") return entry.kind === "call";
  if (channel === "activity") return entry.kind === "call" || entry.kind === "event";
  return entry.kind === "note";
}

function inboxWeekBucket(iso: string, now = new Date()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "earlier" as const;
  const start = startOfWeek(now);
  start.setHours(0, 0, 0, 0);
  return date.getTime() >= start.getTime() ? ("week" as const) : ("earlier" as const);
}

function inboxDayHeading(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (localYmd(date) === localYmd(new Date())) return "Today";
  return date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

type EstimateCard = {
  number: string;
  total: number;
  href: string;
  status: EstimateStatus;
  name: string;
};

function cardForText(text: string, cards: EstimateCard[]) {
  const match = text.match(/EST-\d+/i);
  if (!match) return undefined;
  const number = match[0].toLowerCase();
  return cards.find((card) => card.number.toLowerCase() === number);
}

function cassioChips(name: string, mark: DeskMark) {
  const who = firstName(name || "") || "there";
  if (mark === "Sold" || mark === "Production" || mark === "Done") {
    return [
      {
        label: `Thank ${who} + next steps`,
        body: `Hi ${who}, thanks for signing. I'll send the next steps and a time for the preconstruction walkthrough.`,
      },
      {
        label: "Book precon walkthrough",
        body: `Hi ${who}, I'd like to book the preconstruction walkthrough. What day works this week?`,
      },
      {
        label: "Request deposit",
        body: `Hi ${who}, the signed proposal is in. I'll send the deposit so we can order materials.`,
      },
    ];
  }
  if (mark === "Inspection") {
    return [
      {
        label: "Send the findings",
        body: `Hi ${who}, we finished the inspection. I'll send what we found and the next step.`,
      },
      {
        label: "Draft the proposal",
        body: `Hi ${who}, the inspection is done. I'm putting the proposal together now.`,
      },
      {
        label: "Ask a follow-up",
        body: `Hi ${who}, one question from the inspection before I write the proposal.`,
      },
    ];
  }
  if (mark === "Proposal") {
    return [
      {
        label: "Follow up on the proposal",
        body: `Hi ${who}, your proposal is ready whenever you are. Reply here with any questions.`,
      },
      {
        label: "Book a walkthrough",
        body: `Hi ${who}, want to walk the roof together before you decide?`,
      },
      {
        label: "Offer to explain the price",
        body: `Hi ${who}, happy to walk through the proposal line by line.`,
      },
    ];
  }
  return [
    {
      label: "Set up the visit",
      body: `Hi ${who}, this is the office. We can come take a look — what day works?`,
    },
    {
      label: "Confirm the address",
      body: `Hi ${who}, confirming the address before we head out.`,
    },
    {
      label: "Ask for photos",
      body: `Hi ${who}, a couple photos of the roof help us come prepared.`,
    },
  ];
}

type ListFilter = "all" | "unread" | "needs_reply" | "signed";

const LIST_FILTERS: { id: ListFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "needs_reply", label: "Needs reply" },
  { id: "signed", label: "Signed" },
];

const PIPELINE_STEPS = ["Lead", "Inspection", "Proposal", "Sold", "Production", "Done"] as const;

const EMPTY_CLOSED: Record<string, string> = {};
const closedListeners = new Set<() => void>();
let closedSnapshot = EMPTY_CLOSED;
let closedLoaded = false;

function readClosed(): Record<string, string> {
  if (typeof window === "undefined") return EMPTY_CLOSED;
  try {
    const raw = window.localStorage.getItem(CLOSED_KEY);
    if (!raw) return EMPTY_CLOSED;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return EMPTY_CLOSED;
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") next[key] = value;
    }
    return next;
  } catch {
    return EMPTY_CLOSED;
  }
}

function getClosedSnapshot() {
  if (!closedLoaded && typeof window !== "undefined") {
    closedSnapshot = readClosed();
    closedLoaded = true;
  }
  return closedSnapshot;
}

function subscribeClosed(listener: () => void) {
  closedListeners.add(listener);
  return () => closedListeners.delete(listener);
}

function rememberClosed(key: string, at: string) {
  closedSnapshot = { ...getClosedSnapshot(), [key]: at };
  try {
    window.localStorage.setItem(CLOSED_KEY, JSON.stringify(closedSnapshot));
  } catch {
    // Private mode can refuse the write. The click still clears it for this view.
  }
  for (const listener of closedListeners) listener();
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

type InboxListRow = {
  key: string;
  kind: "text" | "web";
  title: string;
  preview: string;
  at: string;
  queue: InboxQueue;
  unread: boolean;
  unreadCount: number;
  code: string;
  mark: DeskMark;
  place: string;
  signed: boolean;
  test: boolean;
  owner: string;
  unassigned: boolean;
};

const FILTERS: { id: InboxChannel; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "messages", label: "Messages" },
  { id: "notes", label: "Notes" },
  { id: "activity", label: "Activity" },
];


type ComposerMode = "text" | "email" | "note";

export function MessagesInbox() {
  const crm = useCrm();
  const router = useRouter();
  const params = useSearchParams();
  const book = crm.book;
  const contacts = Array.isArray(book?.contacts) ? book.contacts : [];
  const jobs = Array.isArray(book?.jobs) ? book.jobs : [];
  const opportunities = Array.isArray(book?.opportunities) ? book.opportunities : [];
  const messages = Array.isArray(book?.messages) ? book.messages : [];
  const profiles = Array.isArray(book?.companyProfiles) ? book.companyProfiles : [];
  const staff = Array.isArray(book?.staff) ? book.staff : [];
  const members = Array.isArray(book?.messageThreadMembers) ? book.messageThreadMembers : [];
  const opens = Array.isArray(book?.messageThreadOpens) ? book.messageThreadOpens : [];
  const clients = Array.isArray(book?.clients) ? book.clients : [];
  const emails = Array.isArray(book?.gmailMessages) ? book.gmailMessages : [];
  const activities = Array.isArray(book?.activities) ? book.activities : [];
  const allThreads = useMemo(() => {
    try {
      return messageThreads(messages, contacts, jobs, opportunities);
    } catch (error) {
      console.error(error);
      return [];
    }
  }, [messages, contacts, jobs, opportunities]);
  const viewer = useMemo(() => {
    if (!crm.effectiveStaff) return null;
    try {
      return viewerFromStaff(
        crm.effectiveStaff,
        profiles,
        crm.impersonatedStaff ? undefined : { profileId: crm.user.id, profileRole: crm.user.role },
      );
    } catch (error) {
      console.error(error);
      return null;
    }
  }, [profiles, crm.effectiveStaff, crm.impersonatedStaff, crm.user.id, crm.user.role]);
  const threads = useMemo(() => {
    if (!viewer) return allThreads;
    try {
      return visibleInboxThreads(allThreads, viewer, { staff, profiles, members, jobs, opportunities });
    } catch (error) {
      console.error(error);
      return allThreads;
    }
  }, [allThreads, jobs, members, opportunities, profiles, staff, viewer]);
  const textable = useMemo(() => {
    try {
      return contactsForTexting(crm.contacts);
    } catch (error) {
      console.error(error);
      return [];
    }
  }, [crm.contacts]);

  const wantedJob = params?.get("job") ?? null;
  const wantedContact = params?.get("contact") ?? null;
  const wantedThread = params?.get("thread") ?? null;
  const composeParam = params?.get("compose") === "1";
  const viewerStaffId = crm.effectiveStaff?.id || crm.user.staffId || "";
  const viewerName = crm.effectiveStaff?.name || crm.user.name || "";

  const queryContact = useMemo(() => {
    if (wantedContact) return contacts.find((row) => row?.id === wantedContact);
    if (wantedJob) {
      const job = jobs.find((row) => row?.id === wantedJob);
      return job ? contacts.find((row) => row?.id === job.primaryContactId) : undefined;
    }
    return undefined;
  }, [wantedContact, wantedJob, contacts, jobs]);

  const queryJob = useMemo(
    () => (wantedJob ? jobs.find((row) => row?.id === wantedJob) : undefined),
    [wantedJob, jobs],
  );

  const queryThread = useMemo(() => {
    try {
      const resolved = resolveInboxThreadKey(wantedThread, contacts);
      if (resolved) return threads.find((thread) => thread.key === resolved);
      if (queryContact) {
        const key = conversationThreadKey({ contactId: queryContact.id, phone: queryContact.phone });
        return threads.find(
          (thread) =>
            thread.key === key ||
            thread.contactId === queryContact.id ||
            (Array.isArray(thread.contactIds) && thread.contactIds.includes(queryContact.id)) ||
            phoneKey(thread.phone) === phoneKey(queryContact.phone),
        );
      }
      return undefined;
    } catch (error) {
      console.error(error);
      return undefined;
    }
  }, [wantedThread, queryContact, threads, contacts]);

  const [query, setQuery] = useState("");
  const [draftPhone, setDraftPhone] = useState(() =>
    queryContact?.phone ? formatPhoneInput(queryContact.phone) : "",
  );
  const [draftContactId, setDraftContactId] = useState(() => queryContact?.id ?? "");
  const contactSeed = queryContact?.id ?? "";
  const [seenContact, setSeenContact] = useState(contactSeed);
  if (contactSeed !== seenContact) {
    setSeenContact(contactSeed);
    if (queryContact?.phone && !draftPhone) {
      setDraftPhone(formatPhoneInput(queryContact.phone));
      setDraftContactId(queryContact.id);
    }
  }
  const [body, setBody] = useState("");
  const [effect, setEffect] = useState("");
  const [replyTo, setReplyTo] = useState<{ handle: string; preview: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [webChats, setWebChats] = useState<WebsiteChatThread[]>([]);
  const [webBody, setWebBody] = useState("");
  const [webSending, setWebSending] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [scopeChoice, setScopeChoice] = useState<InboxScope>("mine");
  const [scopeTouched, setScopeTouched] = useState(false);
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [showTests, setShowTests] = useState(false);
  const [automatedOnly, setAutomatedOnly] = useState(false);
  const closed = useSyncExternalStore(subscribeClosed, getClosedSnapshot, () => EMPTY_CLOSED);
  const [calls, setCalls] = useState<InboxCall[]>([]);
  const [channel, setChannel] = useState<InboxChannel>("all");
  const [composer, setComposer] = useState<ComposerMode>("text");
  const [delivery, setDelivery] = useState<"text" | "email">("text");
  const [slash, setSlash] = useState<{ query: string; start: number } | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [jobFocus, setJobFocus] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Sync lock — `sending` state alone cannot stop a second Enter before React re-renders. */
  const sendingLock = useRef(false);
  const webSendingLock = useRef(false);

  const showCompose = composeParam || (!wantedThread && Boolean(queryContact) && !queryThread);
  const webChatId = wantedThread?.startsWith("web:") ? wantedThread.slice(4) : "";
  const explicitSelection = Boolean(wantedThread || wantedContact || wantedJob);
  const fallbackThread = useMemo(() => {
    const mineThread = threads.find((thread) => threadIsMine(thread, { staffId: viewerStaffId, name: viewerName }));
    return mineThread ?? threads[0] ?? null;
  }, [threads, viewerName, viewerStaffId]);
  const selectedWeb = webChats.find((chat) => chat.id === webChatId) ?? null;
  const selected = webChatId || showCompose
    ? null
    : queryThread ??
      (wantedThread ? threads.find((row) => row.key === wantedThread) : undefined) ??
      (explicitSelection ? null : fallbackThread);

  const visibleThreads = useMemo(() => filterMessageThreads(threads, query), [query, threads]);
  const composeContact =
    (draftContactId ? contacts.find((row) => row?.id === draftContactId) : undefined) ??
    contactForPhone(contacts, draftPhone);
  const sendTo = selected?.phone || draftPhone;
  let attachedJobId = "";
  if (composeContact) {
    try {
      attachedJobId = jobForContact(jobs, opportunities, composeContact.id)?.id ?? "";
    } catch (error) {
      console.error(error);
    }
  }
  const jobHint = queryJob?.id ?? selected?.jobId ?? attachedJobId;
  const contactHint = queryContact?.id ?? selected?.contactId ?? composeContact?.id ?? "";
  const conversationOpen = showCompose || Boolean(selected) || Boolean(webChatId);
  const threadSeed = selected?.key ?? (webChatId ? `web:${webChatId}` : "");
  const [seenThread, setSeenThread] = useState(threadSeed);
  if (threadSeed !== seenThread) {
    setSeenThread(threadSeed);
    setReplyTo(null);
    setEffect("");
    setJobFocus(null);
    setChannel("all");
    setComposer("text");
    setDelivery("text");
    setSlash(null);
    setTemplatesOpen(false);
    setMentionOpen(false);
    setDetailsOpen(false);
  }

  const mineAvailable = useMemo(
    () => threads.some((thread) => threadIsMine(thread, { staffId: viewerStaffId, name: viewerName })),
    [threads, viewerName, viewerStaffId],
  );
  const scope: InboxScope =
    !scopeTouched && scopeChoice === "mine" && threads.length > 0 && !mineAvailable ? "all" : scopeChoice;

  const focusJobId = jobFocus && jobFocus !== "all" ? jobFocus : null;
  const contactIds = selected?.contactIds?.length
    ? selected.contactIds
    : selected?.contactId
      ? [selected.contactId]
      : composeContact?.id
        ? [composeContact.id]
        : [];
  const relatedJobs = jobsForPeople(jobs, opportunities, contactIds);
  const panelJob =
    jobs.find((job) => job.id === (focusJobId || selected?.jobId || selectedWeb?.jobId || "")) ??
    relatedJobs[0] ??
    null;
  const panelOpportunity =
    (panelJob?.opportunityId ? opportunities.find((row) => row.id === panelJob.opportunityId) : undefined) ??
    selected?.opportunity;
  const activeContact = selected?.contact ?? composeContact;
  const activeClient = activeContact?.clientId
    ? clients.find((client) => client.id === activeContact.clientId)
    : undefined;

  useEffect(() => {
    let cancelled = false;
    function load() {
      void fetch("/api/chat/office")
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { chats?: WebsiteChatThread[] } | null) => {
          if (!cancelled) setWebChats(chatThreads(data?.chats));
        })
        .catch(() => undefined);
    }
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/calls/sessions")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { sessions?: InboxCall[] } | null) => {
        if (cancelled || !Array.isArray(data?.sessions)) return;
        setCalls(
          data.sessions.filter((call) => call && typeof call.id === "string" && typeof call.startedAt === "string"),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleWebChats = useMemo(() => {
    const rows = chatThreads(webChats);
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (chat) =>
        textOf(chat.label).toLowerCase().includes(needle) || textOf(chat.preview).toLowerCase().includes(needle),
    );
  }, [query, webChats]);

  const estimates = Array.isArray(book?.estimates) ? book.estimates : [];

  const rows = useMemo(() => {
    const textRows: InboxListRow[] = visibleThreads.map((thread) => {
      const ownerId = threadOwnerId(thread);
      const owner = staff.find((member) => member.id === ownerId);
      const unreadCount = threadUnreadCount(thread, openedAtFor(opens, crm.user.id, thread.key));
      const desk = threadDesk(estimates, thread.job, thread.opportunity, thread.jobId, thread.opportunityId);
      const title = textOf(thread.title) || "Unknown number";
      return {
        key: thread.key,
        kind: "text" as const,
        title,
        preview: textOf(thread.preview),
        at: thread.lastAt,
        queue: inboxQueue(thread, closed[thread.key]),
        unread: unreadCount > 0,
        unreadCount,
        code: textOf(thread.job?.code) || textOf(thread.opportunity?.code),
        mark: desk.mark,
        place: desk.place,
        signed: desk.signed,
        test: looksLikeTestContact(title),
        owner:
          shortStaffName(owner?.name) ||
          shortStaffName(thread.job?.salesRep) ||
          shortStaffName(thread.opportunity?.estimator),
        unassigned: threadIsUnassigned(thread),
      };
    });
    const webRows: InboxListRow[] = visibleWebChats.map((chat) => {
      const last = [...(chat.messages ?? [])].sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "")).at(-1);
      const queue = inboxQueue({ messages: chat.messages }, closed[`web:${chat.id}`]);
      const job = chat.jobId ? jobs.find((row) => row.id === chat.jobId) : undefined;
      const opportunity = job?.opportunityId ? opportunities.find((row) => row.id === job.opportunityId) : undefined;
      const desk = threadDesk(estimates, job, opportunity, job?.id, opportunity?.id);
      const title = textOf(chat.label) || "Website chat";
      return {
        key: `web:${chat.id}`,
        kind: "web" as const,
        title,
        preview: textOf(chat.preview) || "New website chat",
        at: chat.updatedAt || last?.createdAt || "",
        queue,
        unread: queue === "needs_reply",
        unreadCount: queue === "needs_reply" ? 1 : 0,
        code: textOf(job?.code),
        mark: desk.mark || "Lead",
        place: desk.place,
        signed: desk.signed,
        test: looksLikeTestContact(title),
        owner: "",
        unassigned: true,
      };
    });
    return [...textRows, ...webRows];
  }, [closed, crm.user.id, estimates, jobs, opens, opportunities, staff, visibleThreads, visibleWebChats]);

  const decorated = useMemo(() => {
    const viewerPick = { staffId: viewerStaffId, name: viewerName };
    return visibleThreads.map((thread) => ({
      thread,
      mine: threadIsMine(thread, viewerPick),
      unread: threadUnreadCount(thread, openedAtFor(opens, crm.user.id, thread.key)) > 0,
      unassigned: threadIsUnassigned(thread),
      automated: threadIsAutomated(thread.messages),
    }));
  }, [crm.user.id, opens, viewerName, viewerStaffId, visibleThreads]);

  const scopedRows = useMemo(() => {
    const flags = new Map(decorated.map((row) => [row.thread.key, row]));
    const scopeForMatch: InboxScope = scope === "unread" ? "all" : scope;
    return rows.filter((row) => {
      if (row.test && !showTests) return false;
      if (row.kind === "web") {
        return threadMatchesScope({
          scope: scopeForMatch,
          mine: false,
          unread: row.unread,
          unassigned: true,
          automatedOnly,
          automated: false,
        });
      }
      const flag = flags.get(row.key);
      if (!flag) return false;
      return threadMatchesScope({
        scope: scopeForMatch,
        mine: flag.mine,
        unread: flag.unread,
        unassigned: flag.unassigned,
        automatedOnly,
        automated: flag.automated,
      });
    });
  }, [automatedOnly, decorated, rows, scope, showTests]);

  const hiddenTestCount = useMemo(() => {
    if (showTests) return 0;
    const flags = new Map(decorated.map((row) => [row.thread.key, row]));
    const scopeForMatch: InboxScope = scope === "unread" ? "all" : scope;
    return rows.filter((row) => {
      if (!row.test) return false;
      if (row.kind === "web") {
        return threadMatchesScope({
          scope: scopeForMatch,
          mine: false,
          unread: row.unread,
          unassigned: true,
          automatedOnly,
          automated: false,
        });
      }
      const flag = flags.get(row.key);
      if (!flag) return false;
      return threadMatchesScope({
        scope: scopeForMatch,
        mine: flag.mine,
        unread: flag.unread,
        unassigned: flag.unassigned,
        automatedOnly,
        automated: flag.automated,
      });
    }).length;
  }, [automatedOnly, decorated, rows, scope, showTests]);

  const listRows = useMemo(() => {
    return scopedRows.filter((row) => {
      if (listFilter === "unread") return row.unread;
      if (listFilter === "needs_reply") return row.queue === "needs_reply";
      if (listFilter === "signed") return row.signed;
      return true;
    });
  }, [listFilter, scopedRows]);

  const ordered = useMemo(() => {
    const all = [...listRows].sort((a, b) => b.at.localeCompare(a.at) || a.title.localeCompare(b.title));
    const week = all.filter((row) => inboxWeekBucket(row.at) === "week");
    const earlier = all.filter((row) => inboxWeekBucket(row.at) !== "week");
    return { all, week, earlier };
  }, [listRows]);

  const unreadTotal = scopedRows.filter((row) => row.unread).length;
  const needsReplyTotal = scopedRows.filter((row) => row.queue === "needs_reply").length;

  const fullTimeline = selected
    ? buildInboxTimeline({
        messages: selected.messages,
        emails,
        calls,
        activities,
        contactIds,
        phone: selected.phone,
        focusJobId,
        primaryJobId: selected.jobId,
        jobIds: relatedJobs.map((job) => job.id),
        opportunityIds: [
          ...new Set(
            [selected.opportunityId, panelOpportunity?.id, ...relatedJobs.map((job) => job.opportunityId)].filter(
              (id): id is string => Boolean(id),
            ),
          ),
        ],
        clientIds: activeContact?.clientId ? [activeContact.clientId] : [],
        channel: "all",
        signatureEvents: Array.isArray(book?.estimateSignatureEvents) ? book.estimateSignatureEvents : [],
        estimates,
        payments: Array.isArray(book?.payments) ? book.payments : [],
        invoices: Array.isArray(book?.invoices) ? book.invoices : [],
      })
    : [];
  const timeline = fullTimeline.filter((entry) => entryMatchesChannel(entry, channel));
  const messageCount = fullTimeline.filter((entry) => entry.kind === "text" || entry.kind === "email").length;
  const noteCount = fullTimeline.filter((entry) => entry.kind === "note").length;
  const activityCount = fullTimeline.filter((entry) => entry.kind === "call" || entry.kind === "event").length;
  const estimateCards: EstimateCard[] = (() => {
    const lines = Array.isArray(book?.estimateLines) ? book.estimateLines : [];
    const jobIds = new Set(relatedJobs.map((job) => job.id));
    if (panelJob) jobIds.add(panelJob.id);
    const opportunityIds = new Set(
      [panelOpportunity?.id, selected?.opportunityId, ...relatedJobs.map((job) => job.opportunityId)].filter(
        (id): id is string => Boolean(id),
      ),
    );
    return estimates
      .filter(
        (estimate) =>
          estimate &&
          !estimate.archivedAt &&
          ((estimate.jobId && jobIds.has(estimate.jobId)) ||
            (estimate.opportunityId && opportunityIds.has(estimate.opportunityId))),
      )
      .map((estimate) => {
        let total = 0;
        try {
          total = estimateTotals(
            estimate,
            lines.filter((line) => line.estimateId === estimate.id),
          ).total;
        } catch {
          total = 0;
        }
        return {
          number: estimate.number,
          total,
          href: `/estimates/${estimate.id}`,
          status: estimate.status,
          name: estimate.name || "",
        };
      });
  })();
  const headerDesk = deskMark({
    jobStatus: panelJob?.status,
    stage: panelOpportunity?.stage,
    signed: estimateCards.some((card) => card.status === "accepted"),
    proposal: estimateCards.some(
      (card) => card.status === "sent" || card.status === "viewed" || card.status === "accepted",
    ),
  });
  const suggestionsForDesk = cassioChips(textOf(selected?.title || activeContact?.name), headerDesk || "Lead");

  const openThread = useCallback(
    (key: string) => {
      const thread = threads.find((item) => item.key === key) ?? allThreads.find((item) => item.key === key);
      void crm.markThreadOpened(key);
      router.replace(messagesHref({ thread: key, contact: thread?.contactId, job: thread?.jobId }), { scroll: false });
    },
    [allThreads, crm, router, threads],
  );

  const openRow = useCallback(
    (row: InboxListRow) => {
      if (row.kind === "web") {
        setWebBody("");
        setSuggestions([]);
        router.replace(messagesHref({ thread: row.key }), { scroll: false });
        return;
      }
      openThread(row.key);
    },
    [openThread, router],
  );

  const markDone = useCallback(
    (key: string) => {
      if (!key) return;
      rememberClosed(key, new Date().toISOString());
      if (!key.startsWith("web:")) void crm.markThreadOpened(key);
    },
    [crm],
  );

  const activeKey = webChatId ? `web:${webChatId}` : showCompose ? "" : selected?.key ?? "";
  const doneKey = selected?.key || (webChatId ? `web:${webChatId}` : "");

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target) || peopleOpen) return;
      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k" && key !== "r" && key !== "e" && key !== "n") return;
      event.preventDefault();
      if (key === "n") {
        if (!webChatId) {
          setComposer((mode) => (mode === "note" ? delivery : "note"));
          window.setTimeout(() => composerRef.current?.focus(), 0);
        }
        return;
      }
      if (key === "r") {
        setComposer("text");
        setDelivery("text");
        window.setTimeout(() => composerRef.current?.focus(), 0);
        return;
      }
      if (key === "e") {
        markDone(doneKey);
        return;
      }
      const list = ordered.all;
      if (list.length === 0) return;
      const index = list.findIndex((row) => row.key === activeKey);
      const delta = key === "j" ? 1 : -1;
      const nextIndex =
        index === -1 ? (delta > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, index + delta));
      const next = list[nextIndex];
      if (next) openRow(next);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeKey, delivery, doneKey, markDone, openRow, ordered.all, peopleOpen, webChatId]);

  const openCompose = useCallback(() => {
    setDraftPhone(formatPhoneInput(queryContact?.phone ?? ""));
    setDraftContactId(queryContact?.id ?? "");
    setBody("");
    router.replace(messagesHref({ compose: true, contact: queryContact?.id, job: queryJob?.id }), { scroll: false });
  }, [queryContact?.id, queryContact?.phone, queryJob?.id, router]);

  const send = useCallback(async () => {
    const text = body.trim();
    if (!looksLikePhone(sendTo) || !text || sendingLock.current) return;
    sendingLock.current = true;
    setSending(true);
    setBody("");
    setEffect("");
    const pendingReply = replyTo;
    setReplyTo(null);
    try {
      const ok = await crm.sendTextMessage({
        to: sendTo,
        content: text,
        effect,
        replyToHandle: pendingReply?.handle,
        jobId: jobHint || undefined,
        contactId: contactHint || undefined,
        name: selected?.contact?.name || composeContact?.name || queryContact?.name,
      });
      if (ok) {
        setSlash(null);
        const key = conversationThreadKey({
          contactId: contactHint || composeContact?.id,
          phone: sendTo,
        });
        if (key) router.replace(messagesHref({ thread: key }), { scroll: false });
      } else {
        setBody(text);
        setEffect(effect);
        setReplyTo(pendingReply);
      }
    } catch {
      setBody(text);
      setEffect(effect);
      setReplyTo(pendingReply);
    } finally {
      sendingLock.current = false;
      setSending(false);
    }
  }, [
    body,
    effect,
    replyTo,
    sendTo,
    crm,
    jobHint,
    contactHint,
    selected?.contact?.name,
    composeContact?.id,
    composeContact?.name,
    queryContact?.name,
    router,
  ]);

  const saveNote = useCallback(async () => {
    const text = body.trim();
    if (!text || sendingLock.current) return;
    const target = panelJob
      ? { entityType: "job" as const, entityId: panelJob.id }
      : selected?.opportunityId
        ? { entityType: "opportunity" as const, entityId: selected.opportunityId }
        : activeContact?.clientId
          ? { entityType: "client" as const, entityId: activeContact.clientId }
          : null;
    if (!target) return;
    sendingLock.current = true;
    setSending(true);
    setBody("");
    try {
      await crm.addActivity({ ...target, type: "note", body: text });
      setSlash(null);
    } catch {
      setBody(text);
    } finally {
      sendingLock.current = false;
      setSending(false);
    }
  }, [activeContact?.clientId, body, crm, panelJob, selected?.opportunityId]);

  const requestReview = useCallback(() => {
    setComposer("text");
    setDelivery("text");
    setBody(reviewRequestDraft(selected?.title || activeContact?.name));
    setDetailsOpen(false);
    window.setTimeout(() => composerRef.current?.focus(), 0);
  }, [activeContact?.name, selected?.title]);

  async function replyToWebsite() {
    const text = webBody.trim();
    if (!selectedWeb || !text || webSendingLock.current) return;
    webSendingLock.current = true;
    setWebSending(true);
    setWebBody("");
    try {
      const response = await fetch("/api/chat/office", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: selectedWeb.id, body: text }),
      });
      const data = (await response.json()) as { ok?: boolean };
      if (data.ok) {
        setSuggestions([]);
        const sent = {
          id: `local-${Date.now()}`,
          direction: "outbound" as const,
          body: text,
          createdAt: new Date().toISOString(),
        };
        setWebChats((current) =>
          current.map((chat) =>
            chat.id === selectedWeb.id
              ? {
                  ...chat,
                  preview: text,
                  messages: [...(Array.isArray(chat.messages) ? chat.messages : []), sent],
                  updatedAt: sent.createdAt,
                }
              : chat,
          ),
        );
      } else {
        setWebBody(text);
      }
    } catch {
      setWebBody(text);
    } finally {
      webSendingLock.current = false;
      setWebSending(false);
    }
  }

  async function suggestReply() {
    if (!selectedWeb) return;
    setSuggesting(true);
    try {
      const response = await fetch("/api/chat/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: selectedWeb.messages }),
      });
      const data = (await response.json()) as { replies?: string[] };
      setSuggestions(data.replies?.length ? data.replies : fallbackChatReplies());
    } catch {
      setSuggestions(fallbackChatReplies());
    } finally {
      setSuggesting(false);
    }
  }

  const react = useCallback(
    async (message: TextMessage, emoji: string) => {
      if (!message.handle || !looksLikePhone(sendTo) || sendingLock.current) return;
      sendingLock.current = true;
      setSending(true);
      try {
        await crm.reactToText({
          to: sendTo,
          handle: message.handle,
          emoji,
          preview: message.body,
          jobId: jobHint || undefined,
          contactId: contactHint || undefined,
          name: selected?.contact?.name || composeContact?.name || queryContact?.name,
        });
      } finally {
        sendingLock.current = false;
        setSending(false);
      }
    },
    [sendTo, crm, jobHint, contactHint, selected?.contact?.name, composeContact?.name, queryContact?.name],
  );

  const unsend = useCallback(
    async (message: TextMessage) => {
      if (!message.handle || !looksLikePhone(sendTo) || sendingLock.current) return;
      if (!(await confirmDialog("Unsend this text? It leaves the phone when Apple still allows it."))) return;
      sendingLock.current = true;
      setSending(true);
      try {
        await crm.unsendText({ to: sendTo, handle: message.handle });
      } finally {
        sendingLock.current = false;
        setSending(false);
      }
    },
    [sendTo, crm],
  );

  useEffect(() => {
    if (selected?.key) void crm.markThreadOpened(selected.key);
    // `crm` is a new object whenever the book changes. Depending on it rewrote
    // this read receipt on every render, and that write storm pinned the database.
  }, [crm.markThreadOpened, selected?.key]);

  const pickerPeople = useMemo(() => {
    const needle = pickerQuery.trim().toLowerCase();
    const digits = pickerQuery.replace(/\D/g, "");
    return textable.filter((contact) => {
      if (!needle) return true;
      if ((contact.name || "").toLowerCase().includes(needle)) return true;
      if ((contact.title || "").toLowerCase().includes(needle)) return true;
      if (digits.length >= 3 && phoneKey(contact.phone).includes(digits)) return true;
      return false;
    });
  }, [pickerQuery, textable]);

  function chooseScope(next: InboxScope) {
    setScopeTouched(true);
    setScopeChoice(next);
  }

  const ownerId = selected ? threadOwnerId(selected) : activeContact?.ownerStaffId || "";
  const ownerStaff = staff.find((member) => member.id === ownerId);
  const ownerLabel = shortStaffName(ownerStaff?.name) || (selected && !threadIsUnassigned(selected) ? "Owner" : "Unassigned");
  const roleLabel = inboxRoleLabel({
    title: activeContact?.title,
    clientType: activeClient?.type,
    market: panelJob?.market || panelOpportunity?.market,
  });
  const noteTarget = Boolean(panelJob || selected?.opportunityId || activeContact?.clientId);
  const mailboxHref = mailHref({
    contact: contactHint,
    job: panelJob?.id ?? jobHint,
    email: activeContact?.email,
    compose: Boolean(activeContact?.email),
  });
  const threadPeople = (() => {
    if (!selected) return [];
    const crew = implicitThreadCrew(selected, staff, profiles, jobs, opportunities);
    const added = addedThreadPeople(selected.key, profiles, members).map((row) => row.profile);
    const byId = new Map<string, { id: string; name: string }>();
    for (const person of [...crew, ...added]) {
      const name = textOf(person?.name).trim();
      if (!person?.id || !name) continue;
      byId.set(person.id, { id: person.id, name });
    }
    return [...byId.values()];
  })();
  const viewerDirectory = profiles
    .filter((person) => person?.id && textOf(person.name).trim())
    .map((person) => ({ id: person.id, name: person.name }));
  const viewing = inboxViewers({
    opens,
    people: viewerDirectory.length > 0 ? viewerDirectory : threadPeople,
    threadKey: selected?.key ?? "",
    selfProfileId: crm.user.id,
  });
  const seen = inboxSeen({
    opens,
    people: threadPeople,
    threadKey: selected?.key ?? "",
  });
  const viewerLabel = viewing[0] ? shortStaffName(viewing[0].name) : "";
  const sendingAs = shortStaffName(crm.effectiveStaff?.name || crm.user.name) || "you";
  const recipientName = textOf(selected?.title || activeContact?.name).trim();
  const greetingName = recipientName ? firstName(recipientName) : "";
  const textTemplates = inboxTextTemplates(recipientName);
  const slashTemplates = slash
    ? textTemplates.filter((item) => item.label.toLowerCase().includes(slash.query.toLowerCase()))
    : [];
  const mentionPeople = staff
    .filter((member) => member.name?.trim())
    .sort((a, b) => a.name.localeCompare(b.name));

  function writeBody(next: string, cursor: number) {
    setBody(next);
    setSlash(composer === "note" || delivery === "email" ? null : inboxSlashQuery(next, cursor));
    window.setTimeout(() => {
      const node = composerRef.current;
      node?.focus();
      node?.setSelectionRange(cursor, cursor);
    }, 0);
  }

  function insertAtCursor(snippet: string) {
    const node = composerRef.current;
    const start = node?.selectionStart ?? body.length;
    const end = node?.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    writeBody(next, start + snippet.length);
  }

  function applyTemplate(templateBody: string) {
    if (slash) {
      const node = composerRef.current;
      const cursor = node?.selectionStart ?? body.length;
      const next = `${body.slice(0, slash.start)}${templateBody}${body.slice(cursor)}`;
      writeBody(next, slash.start + templateBody.length);
    } else {
      const gap = body && !/\s$/.test(body) ? "\n" : "";
      insertAtCursor(`${gap}${templateBody}`);
    }
    setTemplatesOpen(false);
    setSlash(null);
  }

  async function attachFile(file: File) {
    if (file.size > 25 * 1024 * 1024) {
      toast.error(`${file.name} is over 25 MB.`);
      return;
    }
    setAttaching(true);
    try {
      const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
      const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
      const path = panelJob ? `${panelJob.id}/${crypto.randomUUID()}.${ext}` : `${crypto.randomUUID()}.${ext}`;
      const uploaded = await uploadViaApi(panelJob ? "job-files" : "company-files", file, path, file.name);
      setBody((current) => {
        const gap = current && !/\s$/.test(current) ? "\n" : "";
        return `${current}${gap}${uploaded.publicUrl}`;
      });
      setSlash(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach that file.");
    } finally {
      setAttaching(false);
    }
  }

  if (!crm.hydrated) return <LoadingScreen />;

  const jobContext = (
    <JobContext
      job={panelJob}
      opportunity={panelOpportunity}
      contactName={activeContact?.name || selected?.title}
      onReview={requestReview}
      canReview={looksLikePhone(sendTo) && !selectedWeb}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {crm.hydrateError ? (
        <div className="border-b px-4 py-3">
          <ErrorBanner message={crm.hydrateError} onRetry={() => void crm.reload()} />
        </div>
      ) : null}
      {crm.messagesError ? (
        <div className="border-b px-4 py-3">
          <ErrorBanner message={crm.messagesError} onRetry={() => void crm.reload()} />
        </div>
      ) : null}
      <div className="grid h-full min-h-0 flex-1 lg:grid-cols-[minmax(17.5rem,21rem)_minmax(0,1fr)] xl:grid-cols-[minmax(17.5rem,21rem)_minmax(0,1fr)_22rem]">
        <aside
          className={cn(
            "flex min-h-0 flex-col overflow-hidden border-b bg-background lg:border-r lg:border-b-0",
            conversationOpen && "hidden lg:flex",
          )}
        >
          <div className="px-3 pt-3 pb-2">
            <div className="flex items-center gap-2">
              <h1 className="font-heading text-[1.65rem] leading-none font-medium tracking-tight">Inbox</h1>
              <button
                type="button"
                aria-pressed={scope === "mine"}
                onClick={() => chooseScope(scope === "mine" ? "all" : "mine")}
                className={cn(
                  "ml-auto rounded-full border px-2.5 py-1 text-xs font-medium",
                  scope === "mine"
                    ? "border-neutral-200 bg-background text-foreground shadow-sm"
                    : "border-transparent text-muted-foreground hover:bg-muted",
                )}
              >
                Mine
              </button>
              <Popover open={filterOpen} onOpenChange={setFilterOpen}>
                <PopoverTrigger
                  className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="More inbox filters"
                >
                  <SlidersHorizontal className="size-3.5" />
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Search conversations"
                      aria-label="Search conversations"
                      className="h-8 pl-8"
                    />
                  </div>
                  <button
                    type="button"
                    aria-pressed={scope === "unassigned"}
                    className={cn(
                      "mt-1 flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm",
                      scope === "unassigned" ? "bg-muted" : "hover:bg-muted",
                    )}
                    onClick={() => chooseScope(scope === "unassigned" ? "all" : "unassigned")}
                  >
                    Unassigned
                    {scope === "unassigned" ? <Check className="size-3.5" /> : null}
                  </button>
                  <button
                    type="button"
                    aria-pressed={automatedOnly}
                    className={cn(
                      "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm",
                      automatedOnly ? "bg-muted" : "hover:bg-muted",
                    )}
                    onClick={() => setAutomatedOnly((value) => !value)}
                  >
                    Automated only
                    {automatedOnly ? <Check className="size-3.5" /> : null}
                  </button>
                  <Link
                    href={mailHref()}
                    className="mt-1 flex rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Open mailbox
                  </Link>
                </PopoverContent>
              </Popover>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="New message"
                onClick={openCompose}
              >
                <Pencil />
              </Button>
            </div>
            <div className="mt-3 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Inbox filters">
              {LIST_FILTERS.map((item) => {
                const count = item.id === "unread" ? unreadTotal : item.id === "needs_reply" ? needsReplyTotal : 0;
                const showCount = item.id === "unread" && count > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={listFilter === item.id}
                    onClick={() => setListFilter(item.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-medium",
                      listFilter === item.id
                        ? "bg-neutral-950 text-white"
                        : "text-foreground hover:bg-muted",
                    )}
                  >
                    {item.label}
                    {showCount ? <span className="ml-1 tabular-nums opacity-80">· {count}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {ordered.all.length === 0 ? (
              <p className="px-4 py-8 text-sm text-muted-foreground">
                {threads.length === 0 && visibleWebChats.length === 0
                  ? crm.messagesError
                    ? "Texts could not load."
                    : crm.messagesReady
                      ? "No conversations yet. Text a homeowner — replies land here and on the job."
                      : "Loading texts…"
                    : scope === "mine"
                    ? "Nothing assigned to you. Turn off Mine to see the rest of the inbox."
                    : "No conversations match."}
              </p>
            ) : (
              <RecordErrorBoundary
                fallbackTitle="The thread list could not open"
                fallbackDescription="The conversation is still on the right."
              >
                {ordered.week.length > 0 ? (
                  <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                    This week
                  </p>
                ) : null}
                {ordered.week.map((row) => (
                  <ThreadRow key={row.key} row={row} active={row.key === activeKey} onOpen={openRow} />
                ))}
                {ordered.earlier.length > 0 ? (
                  <p className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                    Earlier
                  </p>
                ) : null}
                {ordered.earlier.map((row) => (
                  <ThreadRow key={row.key} row={row} active={row.key === activeKey} onOpen={openRow} />
                ))}
              </RecordErrorBoundary>
            )}
          </div>
          <div className="border-t px-3 py-2 text-xs text-muted-foreground">
            {hiddenTestCount > 0 ? (
              <p>
                {hiddenTestCount} test {hiddenTestCount === 1 ? "contact" : "contacts"} hidden ·{" "}
                <button type="button" className="font-medium text-primary" onClick={() => setShowTests(true)}>
                  Show
                </button>
              </p>
            ) : showTests ? (
              <p>
                Test contacts are in the list ·{" "}
                <button type="button" className="font-medium text-primary" onClick={() => setShowTests(false)}>
                  Hide
                </button>
              </p>
            ) : null}
            <p className={hiddenTestCount > 0 || showTests ? "mt-0.5" : undefined}>J/K move · R reply · N note</p>
          </div>
        </aside>

        <section
          className={cn(
            "flex min-h-0 flex-col overflow-hidden bg-background",
            !conversationOpen && "hidden lg:flex",
          )}
        >
          <header className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b px-3 py-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="Back to threads"
              onClick={() => router.replace("/messages", { scroll: false })}
            >
              <ChevronLeft />
            </Button>
            {selectedWeb ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{textOf(selectedWeb.label) || "Website chat"}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {selectedWeb.channel === "text"
                    ? "Website chat · asked to continue by text"
                    : "Website chat · replies stay in this box"}
                </p>
              </div>
            ) : webChatId ? (
              <div className="min-w-0">
                <p className="text-sm font-semibold">Website chat</p>
                <p className="text-xs text-muted-foreground">Loading this conversation.</p>
              </div>
            ) : showCompose ? (
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">New message</p>
                <p className="truncate text-xs text-muted-foreground">
                  {composeContact
                    ? `${composeContact.name} · ${formatPhone(composeContact.phone)}`
                    : "Pick someone in the book, or type a mobile number"}
                </p>
              </div>
            ) : selected ? (
              <>
                <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-2.5">
                  <Avatar className="size-10">
                    <AvatarFallback className={cn("text-xs font-semibold", avatarTone(textOf(selected.title)))}>
                      {initials(textOf(selected.title)) || "#"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="truncate text-[15px] font-semibold">{textOf(selected.title) || "Unknown number"}</p>
                      {headerDesk ? (
                        <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium", MARK_CLASS[headerDesk])}>
                          {HEADER_MARK[headerDesk]}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {[
                        roleLabel,
                        selected.phone ? formatPhone(selected.phone) : "",
                        inboxAddress(panelJob, panelOpportunity).street !== "No address yet"
                          ? inboxAddress(panelJob, panelOpportunity).street
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {viewerLabel ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ece7f8] py-1 pr-2.5 pl-1 text-xs text-[#5c4d86]">
                      <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#ddd4f3] text-[10px] font-semibold">
                        {initials(viewing[0]?.name) || "·"}
                      </span>
                      {viewerLabel} is viewing
                    </span>
                  ) : null}
                  {selected.phone ? (
                    <Button nativeButton={false} variant="outline" size="sm" render={<a href={`tel:${selected.phone}`} />}>
                      <Phone data-icon="inline-start" />
                      Call
                    </Button>
                  ) : null}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button type="button" variant="outline" size="sm" disabled={!activeContact} />}
                    >
                      Owner: {ownerLabel}
                      <ChevronDown data-icon="inline-end" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-72 min-w-44 overflow-y-auto">
                      {staff
                        .filter((member) => member.name?.trim())
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((member) => (
                          <DropdownMenuItem
                            key={member.id}
                            onClick={() => {
                              if (!activeContact) return;
                              void crm.updateContact(activeContact.id, { ownerStaffId: member.id });
                            }}
                          >
                            {member.name}
                          </DropdownMenuItem>
                        ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setPeopleOpen(true)}>People on this conversation</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-neutral-950 text-white hover:bg-neutral-800"
                    onClick={() => markDone(selected.key)}
                  >
                    Mark done
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="xl:hidden"
                    onClick={() => setDetailsOpen(true)}
                  >
                    Job
                  </Button>
                </div>
              </>
            ) : (
              <div className="min-w-0">
                <p className="text-sm font-semibold">Inbox</p>
                <p className="text-xs text-muted-foreground">Pick a conversation or start a new text.</p>
              </div>
            )}
          </header>

          {selected && !selectedWeb && relatedJobs.length > 1 ? (
            <div className="flex gap-1.5 overflow-x-auto border-b px-3 py-2">
              <Pill active={focusJobId == null} onClick={() => setJobFocus("all")}>
                All jobs
              </Pill>
              {relatedJobs.map((job) => (
                <Pill key={job.id} active={focusJobId === job.id} onClick={() => setJobFocus(job.id)}>
                  <span className="max-w-[16rem] truncate">
                    {job.code ? `${job.code} · ` : ""}
                    {job.street || job.name || "Job"}
                  </span>
                </Pill>
              ))}
            </div>
          ) : null}
          {selected && !selectedWeb ? (
            <div className="flex gap-5 overflow-x-auto border-b px-4" role="tablist" aria-label="Conversation channel">
              {FILTERS.map((item) => {
                const count =
                  item.id === "messages" ? messageCount : item.id === "notes" ? noteCount : item.id === "activity" ? activityCount : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={channel === item.id}
                    onClick={() => setChannel(item.id)}
                    className={cn(
                      "-mb-px border-b-2 py-2.5 text-sm",
                      channel === item.id
                        ? "border-neutral-950 font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                    {count > 0 ? <span className="ml-1 tabular-nums text-muted-foreground">· {count}</span> : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#f7f6f4]">
            {selectedWeb ? (
              <RecordErrorBoundary
                fallbackTitle="This conversation could not open"
                fallbackDescription="The other threads are still in the list."
              >
                <WebsiteConversation key={selectedWeb.id} messages={selectedWeb.messages} />
              </RecordErrorBoundary>
            ) : webChatId ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">Loading this website chat.</p>
            ) : showCompose || !selected ? (
              threads.length === 0 && !showCompose ? (
                crm.messagesError ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Texts could not load.</p>
                ) : crm.messagesReady ? (
                  <div className="px-4 py-4">
                    <EmptyState
                      title="No texts yet"
                      description="Send a message to a homeowner. Incoming replies land here and on the job record as communication."
                      action={
                        <Button type="button" onClick={openCompose}>
                          Write a text
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Loading texts…</p>
                )
              ) : (
                <p className="px-4 py-4 text-sm text-muted-foreground">
                  Replies attach to the matching job automatically and show up on that job’s activity.
                </p>
              )
            ) : (
              <RecordErrorBoundary
                fallbackTitle="This conversation could not open"
                fallbackDescription="The other threads are still in the list."
              >
                <DeskTimeline
                  entries={timeline}
                  channel={channel}
                  contactName={textOf(selected.title)}
                  cards={estimateCards}
                  seen={seen.seen}
                  unseen={seen.unseen}
                  onReact={(message, emoji) => void react(message, emoji)}
                  onReply={(message) =>
                    setReplyTo({
                      handle: message.handle,
                      preview: (message.body || "").replace(/\s+/g, " ").slice(0, 80),
                    })
                  }
                  onUnsend={(message) => void unsend(message)}
                />
              </RecordErrorBoundary>
            )}
          </div>

          {selectedWeb ? (
            <form
              className="space-y-2 border-t bg-background p-3"
              onSubmit={(event) => {
                event.preventDefault();
                void replyToWebsite();
              }}
            >
              {suggestions.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      className="max-w-full rounded-full border bg-background px-3 py-1 text-left text-xs hover:bg-muted"
                      onClick={() => setWebBody(reply)}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex gap-2">
                <Textarea
                  ref={composerRef}
                  value={webBody}
                  onChange={(event) => setWebBody(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void replyToWebsite();
                    }
                  }}
                  placeholder="Reply in the website chat…"
                  rows={2}
                  className="min-h-[44px] resize-none"
                />
                <div className="flex shrink-0 flex-col gap-2 self-end">
                  <Button type="button" variant="outline" disabled={suggesting} onClick={() => void suggestReply()}>
                    {suggesting ? "Thinking…" : "Suggest"}
                  </Button>
                  <Button type="submit" disabled={webSending || !webBody.trim()}>
                    {webSending ? "Sending…" : "Send"}
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <form
              className="bg-[#f6f5f3] px-3 pt-2 pb-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (composer === "note") void saveNote();
                else if (delivery === "text") void send();
              }}
            >
              {selected && !selectedWeb && composer !== "note" && delivery !== "email" ? (
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs text-muted-foreground">Cassio suggests</span>
                  {suggestionsForDesk.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      className="rounded-full border bg-background px-2.5 py-1 text-xs hover:bg-muted"
                      onClick={() => {
                        setComposer("text");
                        setDelivery("text");
                        setBody(chip.body);
                        setSlash(null);
                        window.setTimeout(() => composerRef.current?.focus(), 0);
                      }}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {showCompose || !selected ? (
                <div className="mb-2 space-y-2">
                  <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                    <PopoverTrigger
                      className={cn(buttonVariants({ variant: "outline" }), "h-8 w-full justify-between font-normal")}
                    >
                      <span className={cn("truncate", !composeContact && "text-muted-foreground")}>
                        {composeContact ? textOf(composeContact.name) || "Contact" : "Choose a contact"}
                      </span>
                      <ChevronsUpDown className="opacity-50" />
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[var(--anchor-width)] p-0" side="bottom">
                      <Command shouldFilter={false}>
                        <CommandInput placeholder="Search the book" value={pickerQuery} onValueChange={setPickerQuery} />
                        <CommandList>
                          <CommandEmpty>No one with a mobile number matches.</CommandEmpty>
                          <CommandGroup>
                            {pickerPeople.map((contact) => (
                              <CommandItem
                                key={contact.id}
                                value={`${contact.id} ${contact.name} ${contact.phone}`}
                                onSelect={() => {
                                  setDraftContactId(contact.id);
                                  setDraftPhone(formatPhoneInput(contact.phone));
                                  setPickerOpen(false);
                                  setPickerQuery("");
                                }}
                              >
                                <span className="min-w-0 truncate">{contact.name}</span>
                                <span className="ml-auto text-xs text-muted-foreground">{formatPhone(contact.phone)}</span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <PhoneInput
                    value={draftPhone}
                    onValueChange={(value) => {
                      setDraftPhone(value);
                      const match = contactForPhone(contacts, value);
                      setDraftContactId(match?.id ?? "");
                    }}
                    placeholder="Mobile number"
                  />
                </div>
              ) : null}
              <div className="rounded-xl border bg-background shadow-sm">
                <div className="flex items-center gap-1 px-2.5 pt-2">
                  {(
                    [
                      { id: "text", label: "Text" },
                      { id: "email", label: "Email" },
                      { id: "note", label: "Internal note" },
                    ] as const
                  ).map((item) => {
                    const active =
                      item.id === "note"
                        ? composer === "note"
                        : composer !== "note" && delivery === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (item.id === "note") {
                            setComposer("note");
                            setSlash(null);
                          } else {
                            setDelivery(item.id);
                            setComposer(item.id);
                            if (item.id === "email") setSlash(null);
                          }
                          composerRef.current?.focus();
                        }}
                        className={cn(
                          "rounded-md px-2 py-1 text-xs font-medium",
                          active ? "bg-neutral-950 text-white" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                  <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">
                    {composer === "note"
                      ? "Only the office"
                      : delivery === "email"
                        ? activeContact?.email || "No email on file"
                        : looksLikePhone(sendTo)
                          ? `to ${formatPhone(sendTo)}`
                          : "No mobile number"}
                  </span>
                </div>
                {replyTo && composer !== "note" && delivery === "text" ? (
                  <div className="mx-2.5 mt-2 flex items-center justify-between gap-2 rounded-md bg-muted px-2 py-1 text-xs">
                    <span className="min-w-0 truncate">Reply to “{replyTo.preview || "message"}”</span>
                    <button type="button" className="shrink-0 text-muted-foreground" onClick={() => setReplyTo(null)}>
                      Cancel
                    </button>
                  </div>
                ) : null}
                {delivery === "email" && composer !== "note" ? (
                  <p className="px-2.5 pt-2 text-xs text-muted-foreground">Replies to mail go out from the mailbox.</p>
                ) : null}
                {slash ? (
                  <div className="mx-2.5 mt-2 overflow-hidden rounded-md border">
                    {slashTemplates.length ? (
                      slashTemplates.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="block w-full px-2 py-1.5 text-left text-xs hover:bg-muted"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => applyTemplate(item.body)}
                        >
                          {item.label}
                        </button>
                      ))
                    ) : (
                      <p className="px-2 py-1.5 text-xs text-muted-foreground">No templates</p>
                    )}
                  </div>
                ) : null}
                <Textarea
                  ref={composerRef}
                  value={body}
                  onChange={(event) => {
                    const next = event.target.value;
                    const cursor = event.target.selectionStart ?? next.length;
                    setBody(next);
                    setSlash(composer === "note" || delivery === "email" ? null : inboxSlashQuery(next, cursor));
                  }}
                  onKeyDown={(event) => {
                    if (slash && event.key === "Escape") {
                      event.preventDefault();
                      setSlash(null);
                      return;
                    }
                    if (slash && event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (slashTemplates[0]) applyTemplate(slashTemplates[0].body);
                      return;
                    }
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (composer === "note") void saveNote();
                      else if (delivery === "text") void send();
                    }
                  }}
                  placeholder={
                    composer === "note"
                      ? greetingName
                        ? `Note about ${greetingName}... the customer will not see this`
                        : "Internal note... the customer will not see this"
                      : delivery === "email"
                        ? "Mail goes out from the mailbox"
                        : greetingName
                          ? `Write a text to ${greetingName}... type / for templates`
                          : "Write a text... type / for templates"
                  }
                  rows={2}
                  disabled={delivery === "email" && composer !== "note"}
                  className="min-h-16 resize-none border-0 bg-transparent px-2.5 shadow-none focus-visible:ring-0 disabled:opacity-60"
                />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 pb-2">
                  <button
                    type="button"
                    disabled={attaching}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <Paperclip className="size-3.5" />
                    Attach
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) void attachFile(file);
                    }}
                  />
                  <Popover open={templatesOpen} onOpenChange={setTemplatesOpen}>
                    <PopoverTrigger className="inline-flex items-center gap-1.5 text-xs text-muted-foreground outline-none hover:text-foreground">
                      <FileText className="size-3.5" />
                      Templates
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-56 p-1">
                      {textTemplates.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="block w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => applyTemplate(item.body)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </PopoverContent>
                  </Popover>
                  <Popover open={mentionOpen} onOpenChange={setMentionOpen}>
                    <PopoverTrigger className="inline-flex items-center gap-1.5 text-xs text-muted-foreground outline-none hover:text-foreground">
                      <AtSign className="size-3.5" />
                      Mention
                    </PopoverTrigger>
                    <PopoverContent align="start" className="max-h-64 w-56 overflow-y-auto p-1">
                      {mentionPeople.length ? (
                        mentionPeople.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            className="block w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                              insertAtCursor(`@${shortStaffName(member.name)} `);
                              setMentionOpen(false);
                            }}
                          >
                            {shortStaffName(member.name)}
                          </button>
                        ))
                      ) : (
                        <p className="px-2 py-1.5 text-xs text-muted-foreground">No teammates yet</p>
                      )}
                    </PopoverContent>
                  </Popover>
                  {composer !== "note" && delivery === "text" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger className="inline-flex items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground">
                        {effect ? IMESSAGE_EFFECTS.find((item) => item.id === effect)?.label || "Effect" : "Effect"}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
                        <DropdownMenuLabel>iMessage effect</DropdownMenuLabel>
                        <DropdownMenuItem onClick={() => setEffect("")}>
                          None
                          {effect ? null : <Check className="ml-auto size-3.5" />}
                        </DropdownMenuItem>
                        {IMESSAGE_EFFECTS.map((item) => (
                          <DropdownMenuItem key={item.id} onClick={() => setEffect(item.id)}>
                            {item.label}
                            {effect === item.id ? <Check className="ml-auto size-3.5" /> : null}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                  <span className="ml-auto flex items-center gap-2">
                    {composer !== "note" && delivery === "email" ? (
                      <Button
                        nativeButton={false}
                        size="sm"
                        className="bg-primary text-primary-foreground hover:bg-primary/90"
                        render={<Link href={mailboxHref} />}
                      >
                        Open mail
                      </Button>
                    ) : (
                      <Button
                        type="submit"
                        size="sm"
                        title={
                          composer === "note" && !noteTarget
                            ? "Open a job before saving a note"
                            : `Sending as ${sendingAs}`
                        }
                        className="bg-primary px-4 text-primary-foreground hover:bg-primary/90"
                        disabled={
                          sending ||
                          attaching ||
                          (composer === "note" ? !body.trim() || !noteTarget : !body.trim() || !looksLikePhone(sendTo))
                        }
                      >
                        {attaching
                          ? "Attaching…"
                          : sending
                            ? composer === "note"
                              ? "Saving…"
                              : "Sending…"
                            : composer === "note"
                              ? "Save"
                              : "Send"}
                      </Button>
                    )}
                  </span>
                </div>
              </div>
            </form>
          )}
        </section>

        <aside className="hidden min-h-0 flex-col overflow-y-auto border-l bg-background xl:flex">
          {jobContext}
        </aside>
      </div>

      <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
        <SheetContent side="right" className="w-full gap-0 sm:max-w-sm">
          <SheetHeader className="border-b">
            <SheetTitle>{panelJob?.code || panelOpportunity?.code || "Job"}</SheetTitle>
            <SheetDescription>Details for this conversation.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">{jobContext}</div>
        </SheetContent>
      </Sheet>

      {selected && peopleOpen ? (
        <RecordErrorBoundary fallbackTitle="People could not open" fallbackDescription="This conversation is still here.">
          <ThreadPeopleSheet
            open={peopleOpen}
            onOpenChange={(open) => {
              setPeopleOpen(open);
              if (!open) setPeopleQuery("");
            }}
            thread={selected}
            query={peopleQuery}
            onQueryChange={setPeopleQuery}
          />
        </RecordErrorBoundary>
      ) : null}
    </div>
  );
}

function Pill({
  active,
  children,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-xs font-medium",
        active
          ? "border-neutral-950 bg-neutral-950 text-white"
          : "border-border bg-background text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

function ThreadRow({
  row,
  active,
  onOpen,
}: {
  row: InboxListRow;
  active: boolean;
  onOpen: (row: InboxListRow) => void;
}) {
  const place = row.place || row.code;
  return (
    <button
      type="button"
      onClick={() => onOpen(row)}
      className={cn(
        "flex w-full items-start gap-2.5 border-l-[3px] px-3 py-2.5 text-left",
        active ? "border-primary bg-[#fff4f4]" : "border-transparent hover:bg-muted/40",
      )}
    >
      <Avatar className="mt-0.5 size-9">
        <AvatarFallback className={cn("text-xs font-semibold", avatarTone(row.title))}>
          {initials(row.title) || "#"}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 truncate text-sm", row.unread ? "font-semibold" : "font-medium")}>{row.title}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{formatInboxTime(row.at)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="line-clamp-1 min-w-0 flex-1 text-xs text-muted-foreground">{row.preview || "No message yet"}</span>
          {row.unread ? <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
        </span>
        {row.mark || place ? (
          <span className="mt-1 flex items-center gap-1.5 text-xs">
            {row.mark ? (
              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium", MARK_CLASS[row.mark])}>
                {row.mark}
              </span>
            ) : null}
            {place ? <span className="truncate text-muted-foreground">{place}</span> : null}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function ConversationScroll({ scrollKey, children }: { scrollKey: string; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [scrollKey]);
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {children}
    </div>
  );
}

function DeskTimeline({
  entries,
  channel,
  contactName,
  cards,
  seen,
  unseen,
  onReact,
  onReply,
  onUnsend,
}: {
  entries: InboxTimelineEntry[];
  channel: InboxChannel;
  contactName: string;
  cards: EstimateCard[];
  seen: Array<{ id: string; name: string }>;
  unseen: Array<{ id: string; name: string }>;
  onReact: (message: TextMessage, emoji: string) => void;
  onReply: (message: TextMessage) => void;
  onUnsend: (message: TextMessage) => void;
}) {
  const last = entries[entries.length - 1];
  const empty =
    channel === "all"
      ? "Nothing in this conversation yet."
      : channel === "messages"
        ? "No messages in this conversation yet."
        : channel === "notes"
          ? "No internal notes yet."
          : channel === "activity"
            ? "No activity on this conversation yet."
            : `Nothing in ${channel} yet.`;
  if (entries.length === 0) {
    return <p className="px-4 py-8 text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <ConversationScroll scrollKey={`${entries.length}:${last?.id ?? ""}:${seen.length}`}>
      <div className="space-y-3 px-4 py-4">
        {entries.map((entry, index) => {
          const prior = entries[index - 1];
          const day = inboxDayHeading(entry.at);
          const showDay = Boolean(day) && (!prior || inboxDayHeading(prior.at) !== day);
          return (
            <div key={entry.id}>
              {showDay ? <p className="py-3 text-center text-xs text-muted-foreground">{day}</p> : null}
              <TimelineEntry
                entry={entry}
                contactName={contactName}
                cards={cards}
                onReact={onReact}
                onReply={onReply}
                onUnsend={onUnsend}
              />
            </div>
          );
        })}
        {seen.length > 0 ? <SeenBy seen={seen} unseen={unseen} /> : null}
      </div>
    </ConversationScroll>
  );
}

function SeenBy({
  seen,
  unseen,
}: {
  seen: Array<{ id: string; name: string }>;
  unseen: Array<{ id: string; name: string }>;
}) {
  const names = seen
    .slice(0, 3)
    .map((person) => shortStaffName(person.name))
    .filter(Boolean);
  const missing = unseen.slice(0, 3).map((person) => shortStaffName(person.name)).filter(Boolean);
  if (names.length === 0) return null;
  return (
    <p
      className="pt-1 text-right text-xs text-muted-foreground"
      title={missing.length > 0 ? `Not yet: ${missing.join(", ")}` : undefined}
    >
      Seen by {names.join(", ")}
    </p>
  );
}

function TimelineEntry({
  entry,
  contactName,
  cards,
  onReact,
  onReply,
  onUnsend,
}: {
  entry: InboxTimelineEntry;
  contactName: string;
  cards: EstimateCard[];
  onReact: (message: TextMessage, emoji: string) => void;
  onReply: (message: TextMessage) => void;
  onUnsend: (message: TextMessage) => void;
}) {
  if (entry.kind === "call") {
    const duration = formatCallDuration(entry.durationSeconds);
    const label =
      entry.status === "logged"
        ? "Call logged"
        : entry.status === "missed"
          ? "Missed call"
          : entry.direction === "outbound"
            ? "Outbound call"
            : "Inbound call";
    return <QuietRow label={[label, duration].filter(Boolean).join(" · ")} at={entry.at} />;
  }
  if (entry.kind === "event") {
    const card = cardForText(entry.label, cards);
    if (/signed proposal/i.test(entry.label)) {
      return (
        <div className="flex items-start gap-3 rounded-xl border border-[#cfe8d6] bg-[#e7f6ec] px-3 py-3">
          <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#1f7a45] text-white">
            <Check className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[#174b2e]">
              {entry.label}
              {card && card.total > 0 ? ` · ${inboxMoney(card.total)}` : ""}
            </p>
            {card?.status === "accepted" ? (
              <p className="text-xs text-[#3d6b4a]">Job moved to Sold automatically</p>
            ) : null}
          </div>
          {entry.at ? <span className="shrink-0 text-xs text-[#3d6b4a]">{formatTime(entry.at)}</span> : null}
        </div>
      );
    }
    return <QuietRow label={entry.label} at={entry.at} />;
  }
  if (entry.kind === "note") {
    return (
      <div className="rounded-lg border border-[#eadc9a] bg-[#f8f1d8] px-3 py-2.5 text-sm">
        <p className="text-xs text-[#8a7340]">
          {shortStaffName(entry.author) || "Office"} · Internal note · {formatTime(entry.at)} · not visible to customer
        </p>
        <NoteBody body={entry.body} />
      </div>
    );
  }
  if (entry.kind === "email") {
    const outbound = entry.message.direction !== "inbound";
    const who = shortStaffName(entry.message.fromName) || (outbound ? "Office" : contactName || "Homeowner");
    const card = cardForText(`${entry.message.subject} ${entry.message.snippet} ${entry.message.bodyText}`, cards);
    return (
      <div className="mx-auto max-w-md rounded-xl border bg-background px-4 py-3 shadow-sm">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Email</p>
        <p className="mt-1 text-sm font-semibold">{entry.message.subject || "Email"}</p>
        {card ? (
          <div className="mt-3 flex items-center gap-3 rounded-lg border px-3 py-2">
            <FileText className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">Proposal {card.number}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[card.total > 0 ? inboxMoney(card.total) : "", card.name].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Link href={card.href} className="shrink-0 text-sm font-medium text-primary">
              Open
            </Link>
          </div>
        ) : (
          <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">{entry.message.snippet || entry.message.bodyText}</p>
        )}
        <p className="mt-2 text-right text-xs text-muted-foreground">
          {[who, formatTime(entry.at), outbound ? "Delivered" : ""].filter(Boolean).join(" · ")}
        </p>
      </div>
    );
  }
  return (
    <TextBubble
      message={entry.message}
      contactName={contactName}
      cards={cards}
      onReact={onReact}
      onReply={onReply}
      onUnsend={onUnsend}
    />
  );
}

function QuietRow({ label, at }: { label: string; at?: string }) {
  return (
    <div className="flex items-start gap-3 py-0.5 text-sm text-neutral-700">
      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-neutral-400" />
      <p className="min-w-0 flex-1">{label}</p>
      {at ? <span className="shrink-0 text-xs text-muted-foreground">{formatTime(at)}</span> : null}
    </div>
  );
}

function TextBubble({
  message,
  contactName,
  cards,
  onReact,
  onReply,
  onUnsend,
}: {
  message: TextMessage;
  contactName: string;
  cards: EstimateCard[];
  onReact: (message: TextMessage, emoji: string) => void;
  onReply: (message: TextMessage) => void;
  onUnsend: (message: TextMessage) => void;
}) {
  const outbound = message.direction === "outbound";
  const automated = isAutomatedText(message);
  const link = firstHttpUrl(message.body);
  const showTracker = Boolean(link) && (onMyWayText(message) || /arrival|track/i.test(`${message.body} ${message.detail}`));
  const proposalCard = cardForText(message.body, cards);
  const showProposal = Boolean(link) && !showTracker && (/proposal|estimate|\bsign\b/i.test(message.body) || Boolean(proposalCard));
  const body =
    showTracker || showProposal ? message.body.replace(link, "").replace(/\s{2,}/g, " ").trim() : message.body;
  const tone = textStatusTone(message.status);
  return (
    <div className={cn("group max-w-[36rem]", outbound ? "ml-auto" : "mr-auto")}>
      {outbound && automated ? (
        <p className="mb-1 text-right">
          <span className="rounded-full bg-[#ece8f6] px-1.5 py-0.5 text-xs text-[#5c4d86]">Automation</span>
        </p>
      ) : null}
      <div
        className={cn(
          "rounded-2xl px-3.5 py-2.5 text-sm",
          outbound ? "bg-primary text-primary-foreground" : "border bg-background shadow-sm",
        )}
      >
        {message.mediaUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={message.mediaUrl} alt="" className="mb-2 max-h-56 w-full rounded-md object-cover" />
        ) : null}
        {addonNote(message) ? (
          <p className={cn("mb-1 text-[11px] font-medium tracking-wide uppercase", outbound ? "text-white/70" : "text-muted-foreground")}>
            {addonNote(message)}
          </p>
        ) : null}
        {body ? <MessageBody body={body} unsent={message.status === "unsent"} light={outbound} /> : null}
        {showProposal && link ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-center justify-between gap-3 rounded-md bg-white/15 px-3 py-2 text-white"
          >
            <span className="font-medium">Review & sign{proposalCard?.number ? ` ${proposalCard.number}` : ""}</span>
            <span className="shrink-0 text-xs text-white/80">{hostOf(link)}</span>
          </a>
        ) : null}
        {showTracker ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-start gap-2 rounded-xl bg-background px-3 py-2 text-foreground shadow-sm"
          >
            <MapPin className="mt-0.5 size-4 text-primary" />
            <span>
              <span className="block text-sm font-medium">Live arrival tracker</span>
              <span className="block text-xs text-muted-foreground">{hostOf(link)}</span>
            </span>
          </a>
        ) : null}
        {message.handle && message.status !== "unsent" && message.kind !== "reaction" ? (
          <div className="mt-1 flex flex-wrap items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
            {IMESSAGE_TAPBACKS.map((tap) => (
              <button
                key={tap.emoji}
                type="button"
                aria-label={tap.label}
                title={tap.label}
                className="rounded-full px-1 text-sm leading-none hover:bg-black/5"
                onClick={() => onReact(message, tap.emoji)}
              >
                {tap.emoji}
              </button>
            ))}
            <button
              type="button"
              className={cn(
                "rounded px-1 text-[11px] tracking-wide uppercase",
                outbound ? "text-white/80" : "text-muted-foreground",
              )}
              onClick={() => onReply(message)}
            >
              Reply
            </button>
            {outbound ? (
              <button type="button" className="rounded px-1 text-[11px] tracking-wide text-white/80 uppercase" onClick={() => onUnsend(message)}>
                Unsend
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-1 text-xs",
          outbound ? "text-right" : "text-left",
          tone === "bad" ? "text-destructive" : tone === "ok" && outbound ? "text-emerald-600" : "text-muted-foreground",
        )}
      >
        {[
          outbound ? (automated ? "Automation" : shortStaffName(message.createdBy) || "Office") : contactName || "Homeowner",
          "Text",
          formatTime(message.createdAt),
          outbound ? textStatusLabel(message.status, message.direction) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}

function WebsiteConversation({ messages }: { messages: WebsiteChatThread["messages"] }) {
  const rows = Array.isArray(messages) ? messages.filter((message) => message && typeof message === "object") : [];
  const last = rows[rows.length - 1];
  if (rows.length === 0) {
    return (
      <p className="px-4 py-4 text-sm text-muted-foreground">
        Waiting for the visitor. Replies you send here appear in their chat box.
      </p>
    );
  }
  return (
    <ConversationScroll scrollKey={`${rows.length}:${last?.id ?? ""}`}>
      <div className="space-y-3 px-4 py-4">
        {rows.map((message, index) => {
          const prior = rows[index - 1];
          const day = inboxDayHeading(message.createdAt);
          const showDay = Boolean(day) && (!prior || inboxDayHeading(prior.createdAt) !== day);
          const outbound = message.direction === "outbound";
          return (
            <div key={message.id || index}>
              {showDay ? <p className="py-2 text-center text-xs text-muted-foreground">{day}</p> : null}
              <div className={cn("max-w-[36rem] rounded-2xl px-3 py-2.5 text-sm", outbound ? "ml-auto bg-primary text-primary-foreground" : "mr-auto border bg-background shadow-sm")}>
                <p className="whitespace-pre-wrap">{messageText(message.body)}</p>
                <p className={cn("mt-1 text-xs", outbound ? "text-primary-foreground/75" : "text-muted-foreground")}>
                  {outbound ? "Reply" : "Visitor"} · {formatTime(message.createdAt)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </ConversationScroll>
  );
}

function JobContext({
  job,
  opportunity,
  contactName,
  onReview,
  canReview,
}: {
  job: Job | null;
  opportunity: Opportunity | undefined;
  contactName?: string;
  onReview: () => void;
  canReview: boolean;
}) {
  const crm = useCrm();
  const book = crm.book;
  const estimates = Array.isArray(book?.estimates) ? book.estimates : [];
  const lines = Array.isArray(book?.estimateLines) ? book.estimateLines : [];
  const events = Array.isArray(book?.events) ? book.events : [];
  const photos = Array.isArray(book?.photos) ? book.photos : [];
  const insurance = Array.isArray(book?.jobInsurance) ? book.jobInsurance : [];
  const staff = Array.isArray(book?.staff) ? book.staff : [];
  const address = inboxAddress(job, opportunity);
  const claim = job ? insurance.find((row) => row.jobId === job.id) : undefined;
  const jobEstimates = estimates
    .filter(
      (estimate) =>
        estimate &&
        !estimate.archivedAt &&
        ((job && estimate.jobId === job.id) || (opportunity && estimate.opportunityId === opportunity.id)),
    )
    .sort((a, b) => (b.sentAt || b.createdAt || "").localeCompare(a.sentAt || a.createdAt || ""));
  const sent = jobEstimates.find(
    (estimate) => estimate.status === "sent" || estimate.status === "viewed" || estimate.status === "accepted",
  );
  const upcoming = nextAppointment(events, job?.id);
  const jobPhotos = photos.filter((photo) => job && photo.jobId === job.id && !photo.deletedAt && photo.imageUrl);
  const recentPhotos = jobPhotos
    .slice()
    .sort((a, b) => (b.takenAt || "").localeCompare(a.takenAt || ""))
    .slice(0, 3);
  const rep = job?.salesRep || opportunity?.estimator || "";
  const estimateValue = (() => {
    if (sent) {
      try {
        const total = estimateTotals(
          sent,
          lines.filter((line) => line.estimateId === sent.id),
        ).total;
        if (total > 0) return total;
      } catch {
        return job?.contractValue ?? 0;
      }
    }
    return job?.contractValue ?? 0;
  })();
  const invoices = Array.isArray(book?.invoices) ? book.invoices : [];
  const payments = Array.isArray(book?.payments) ? book.payments : [];
  const invoiceIds = new Set(invoices.filter((invoice) => job && invoice.jobId === job.id).map((invoice) => invoice.id));
  const paid = payments.reduce((sum, payment) => {
    if (!payment || payment.postingStatus === "rejected") return sum;
    const onJob = Boolean(job && (payment.jobId === job.id || (payment.invoiceId && invoiceIds.has(payment.invoiceId))));
    if (!onJob || !Number.isFinite(payment.amount)) return sum;
    return sum + payment.amount;
  }, 0);
  const missingCount = [
    claim?.claimNumber?.trim() ? "" : "claim",
    claim?.carrier?.trim() ? "" : "carrier",
    claim?.adjusterName?.trim() ? "" : "adjuster",
    upcoming ? "" : "appointment",
  ].filter(Boolean).length;
  const givenName = (contactName || "").trim().split(/\s+/)[0] || "";
  const next = inboxNextAction({
    job,
    opportunity,
    facts: readNextStepFacts({
      job,
      opportunity: opportunity ?? null,
      estimates,
      events,
      messages: book?.messages ?? [],
      activities: book?.activities ?? [],
      claimStatus: claim?.status ?? null,
      photoCount: jobPhotos.length,
      firstName: givenName,
      address: address.street,
    }),
  });
  const [moving, setMoving] = useState(false);
  const [claimField, setClaimField] = useState<"claimNumber" | "carrier" | "adjusterName" | null>(null);
  const [claimDraft, setClaimDraft] = useState("");
  const [savingClaim, setSavingClaim] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const recordHref = job ? jobRecordHref(job.id) : opportunity ? `/opportunities/${opportunity.id}` : "/jobs";
  const ownerPerson = staff.find((member) => member.id === (job?.ownerStaffId || opportunity?.ownerStaffId));
  const ownerName = shortStaffName(ownerPerson?.name) || shortStaffName(rep) || "Unassigned";
  const contract = (job?.contractValue || 0) > 0 ? job?.contractValue || 0 : estimateValue;
  const balance = contract - paid;
  const railMark = deskMark({
    jobStatus: job?.status,
    stage: opportunity?.stage,
    signed: sent?.status === "accepted" || opportunity?.stage === "awarded",
    proposal: Boolean(sent),
  });
  const stepIndex =
    railMark === "Done"
      ? 5
      : railMark === "Production"
        ? 4
        : railMark === "Sold"
          ? 3
          : railMark === "Proposal"
            ? 2
            : railMark === "Inspection"
              ? 1
              : 0;
  const proposalLabel = sent
    ? `${sent.number}${sent.status === "accepted" ? " · Signed" : sent.status === "viewed" ? " · Viewed" : sent.status === "sent" ? " · Sent" : ""}`
    : "";

  async function saveClaimField() {
    if (!job || !claimField) return;
    setSavingClaim(true);
    try {
      const saved = await crm.saveJobInsurance({
        ...(claim ?? emptyJobInsurance(job.id)),
        [claimField]: claimDraft.trim(),
      });
      if (saved) {
        setClaimField(null);
        setClaimDraft("");
      }
    } finally {
      setSavingClaim(false);
    }
  }

  async function uploadPhotos(files: File[]) {
    if (!job || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        await crm.addJobPhoto({
          jobId: job.id,
          caption: file.name.replace(/\.[^.]+$/, ""),
          category: "progress",
          takenAt: new Date().toISOString(),
          file,
        });
      }
    } finally {
      setUploadingPhoto(false);
    }
  }

  function beginClaim(field: "claimNumber" | "carrier" | "adjusterName", current: string) {
    setClaimField(field);
    setClaimDraft(current);
  }

  if (!job && !opportunity) {
    return (
      <div className="px-4 py-6 text-sm text-muted-foreground">
        No job is attached to this conversation yet. Replies still land on the contact when a number matches.
      </div>
    );
  }

  return (
    <div className="px-4 py-4">
      <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
        {job ? "Job" : "Lead"} {job?.code || opportunity?.code || ""}
      </p>
      <h2 className="mt-1 font-heading text-[1.65rem] leading-tight font-medium tracking-tight">{address.street}</h2>
      {address.line2 ? <p className="mt-0.5 text-sm text-muted-foreground">{address.line2}</p> : null}
      <div className="mt-4">
        <div className="grid grid-cols-6 text-center text-[11px]">
          {PIPELINE_STEPS.map((label, index) => (
            <span
              key={label}
              className={cn(
                index === stepIndex ? "font-semibold text-foreground" : index < stepIndex ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {label}
            </span>
          ))}
        </div>
        <div className="relative mt-2 h-1 rounded-full bg-neutral-200">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-neutral-900"
            style={{ width: `${(stepIndex / (PIPELINE_STEPS.length - 1)) * 100}%` }}
          />
          <span
            className="absolute top-1/2 size-2.5 rounded-full bg-neutral-900"
            style={{
              left: `${(stepIndex / (PIPELINE_STEPS.length - 1)) * 100}%`,
              transform: `translate(${stepIndex === 0 ? "0" : stepIndex === PIPELINE_STEPS.length - 1 ? "-100%" : "-50%"}, -50%)`,
            }}
          />
        </div>
        {next?.action ? (
          next.column || next.stageMove ? (
            <button
              type="button"
              className="mt-2 text-xs font-medium text-primary disabled:opacity-60"
              disabled={moving}
              onClick={() => {
                if (next.column && job) {
                  const column = next.column;
                  setMoving(true);
                  void (async () => {
                    const proceed = await confirmWorkColumnMove({
                      jobId: job.id,
                      column,
                      companyId: crm.user.companyId,
                      trades: job.trades,
                      livePhotoIds: new Set(livePhotos(crm.photos, job.id).map((photo) => photo.id)),
                    });
                    if (!proceed) return;
                    await crm.moveWork(job.id, column);
                  })().finally(() => setMoving(false));
                  return;
                }
                if (next.stageMove && opportunity) {
                  const stage = next.stageMove;
                  setMoving(true);
                  void crm.moveOpportunity(opportunity.id, stage).finally(() => setMoving(false));
                }
              }}
            >
              {moving ? "Moving…" : next.action}
            </button>
          ) : (
            <Link href={recordHref} className="mt-2 inline-block text-xs font-medium text-primary">
              {next.action}
            </Link>
          )
        ) : null}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-lg border px-2 py-2">
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Contract</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">{inboxMoney(contract)}</p>
        </div>
        <div className="rounded-lg border px-2 py-2">
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Paid</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums">{inboxMoney(paid)}</p>
        </div>
        <div className={cn("rounded-lg px-2 py-2", balance > 0 ? "bg-[#fde8ea]" : "border")}>
          <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Balance</p>
          <p className={cn("mt-0.5 text-sm font-semibold tabular-nums", balance > 0 && "text-primary")}>{inboxMoney(balance)}</p>
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between">
        <p className="text-sm font-semibold">Job details</p>
        {missingCount > 0 ? (
          <span className="rounded-full bg-[#f8e7c0] px-2 py-0.5 text-[11px] font-medium text-[#8a6230]">
            {missingCount} missing
          </span>
        ) : null}
      </div>
      <div className="mt-1">
        <DeskDetail label="Owner">{ownerName}</DeskDetail>
        <DeskDetail label="Proposal">
          {sent ? (
            <Link href={`/estimates/${sent.id}`} className="hover:underline">
              {proposalLabel}
            </Link>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </DeskDetail>
        <ClaimDetail
          label="Claim #"
          value={claim?.claimNumber || ""}
          editing={claimField === "claimNumber"}
          draft={claimDraft}
          saving={savingClaim}
          onEdit={() => beginClaim("claimNumber", claim?.claimNumber || "")}
          onDraft={setClaimDraft}
          onSave={() => void saveClaimField()}
          onCancel={() => setClaimField(null)}
        />
        <ClaimDetail
          label="Carrier"
          value={claim?.carrier || ""}
          editing={claimField === "carrier"}
          draft={claimDraft}
          saving={savingClaim}
          onEdit={() => beginClaim("carrier", claim?.carrier || "")}
          onDraft={setClaimDraft}
          onSave={() => void saveClaimField()}
          onCancel={() => setClaimField(null)}
        />
        <ClaimDetail
          label="Adjuster / rep"
          value={claim?.adjusterName || ""}
          editing={claimField === "adjusterName"}
          draft={claimDraft}
          saving={savingClaim}
          onEdit={() => beginClaim("adjusterName", claim?.adjusterName || "")}
          onDraft={setClaimDraft}
          onSave={() => void saveClaimField()}
          onCancel={() => setClaimField(null)}
        />
        <DeskDetail label="Appointment">
          {upcoming ? (
            <span>{appointmentLabel(upcoming)}</span>
          ) : (
            <Link href="/calendar" className="font-medium text-primary">
              + Schedule
            </Link>
          )}
        </DeskDetail>
      </div>
      <div className="mt-5 flex items-center justify-between">
        <p className="text-sm font-semibold">Photos</p>
        {job ? (
          <Link href={jobRecordHref(job.id, { tab: "photos" })} className="text-xs text-muted-foreground hover:text-foreground">
            View all
          </Link>
        ) : null}
      </div>
      {recentPhotos.length > 0 ? (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {recentPhotos.map((photo) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={photo.id}
              src={photo.imageUrl}
              alt={photo.caption || ""}
              className="aspect-square w-full rounded-md bg-muted object-cover"
            />
          ))}
        </div>
      ) : null}
      {job ? (
        <button
          type="button"
          disabled={uploadingPhoto}
          onClick={() => photoRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void uploadPhotos([...event.dataTransfer.files]);
          }}
          className="mt-2 flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-3 py-8 text-center text-sm text-muted-foreground hover:bg-muted/40 disabled:opacity-60"
        >
          {uploadingPhoto ? "Uploading…" : "Drop photos or tap to upload"}
        </button>
      ) : null}
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void uploadPhotos(files);
        }}
      />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" disabled={!canReview} onClick={onReview}>
          Request review
        </Button>
        <Button nativeButton={false} variant="outline" render={<Link href={recordHref} />}>
          {job ? "Open job" : "Open lead"}
        </Button>
      </div>
      {contactName ? <p className="sr-only">Conversation with {contactName}</p> : null}
    </div>
  );
}

function DeskDetail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <div className="min-w-0 truncate text-right">{children}</div>
    </div>
  );
}

function ClaimDetail({
  label,
  value,
  editing,
  draft,
  saving,
  onEdit,
  onDraft,
  onSave,
  onCancel,
}: {
  label: string;
  value: string;
  editing: boolean;
  draft: string;
  saving: boolean;
  onEdit: () => void;
  onDraft: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <DeskDetail label={label}>
      {editing ? (
        <span className="inline-flex items-center gap-1">
          <Input
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onSave();
              }
              if (event.key === "Escape") onCancel();
            }}
            className="h-7 w-28"
            autoFocus
          />
          <button type="button" className="text-xs font-medium text-primary" disabled={saving} onClick={onSave}>
            {saving ? "…" : "Save"}
          </button>
        </span>
      ) : value ? (
        <button type="button" className="truncate hover:underline" onClick={onEdit}>
          {value}
        </button>
      ) : (
        <button type="button" className="font-medium text-primary" onClick={onEdit}>
          + Add
        </button>
      )}
    </DeskDetail>
  );
}


function MessageBody({ body, unsent, light }: { body: string; unsent?: boolean; light?: boolean }) {
  const parts = body.split(/(https?:\/\/[^\s<>"')\]]+)/g);
  return (
    <p className={cn("whitespace-pre-wrap", unsent && "italic opacity-70")}>
      {parts.map((part, index) =>
        part.startsWith("http") ? (
          <a
            key={index}
            href={part}
            target="_blank"
            rel="noreferrer"
            className={cn("break-all underline", light ? "text-white" : "text-primary")}
          >
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </p>
  );
}

function NoteBody({ body }: { body: string }) {
  const parts = body.split(/(@[A-Za-z][\w'.-]*(?:\s[A-Z]\.)?)/g);
  return (
    <p className="mt-1 whitespace-pre-wrap text-sm">
      {parts.map((part, index) =>
        part.startsWith("@") ? (
          <span key={index} className="font-medium text-[#9a6244]">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </p>
  );
}

function messageText(body: unknown) {
  return typeof body === "string" ? body : "";
}

function chatThreads(value: unknown): WebsiteChatThread[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (chat): chat is WebsiteChatThread =>
      Boolean(chat) && typeof chat === "object" && typeof (chat as WebsiteChatThread).id === "string",
  );
}

function addonNote(message: TextMessage) {
  const detail = messageText(message.detail);
  if (!detail) return "";
  if (message.kind === "effect" || message.kind === "reply" || message.kind === "poll" || message.kind === "edit") {
    return detail;
  }
  if (message.kind === "rename" || message.kind === "membership") return detail;
  return "";
}

function ThreadPeopleSheet({
  open,
  onOpenChange,
  thread,
  query,
  onQueryChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  thread: MessageThread;
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const crm = useCrm();
  const book = crm.book;
  const crew = useMemo(
    () => implicitThreadCrew(thread, book.staff, book.companyProfiles, book.jobs, book.opportunities),
    [book.companyProfiles, book.jobs, book.opportunities, book.staff, thread],
  );
  const added = useMemo(
    () => addedThreadPeople(thread.key, book.companyProfiles, book.messageThreadMembers),
    [book.companyProfiles, book.messageThreadMembers, thread.key],
  );
  const addable = useMemo(() => {
    const people = addableThreadPeople(
      thread,
      book.staff,
      book.companyProfiles,
      book.messageThreadMembers,
      book.jobs,
      book.opportunities,
    );
    const needle = query.trim().toLowerCase();
    if (!needle) return people;
    return people.filter((person) => {
      if ((person.name || "").toLowerCase().includes(needle)) return true;
      return (person.title || "").toLowerCase().includes(needle);
    });
  }, [book.companyProfiles, book.jobs, book.messageThreadMembers, book.opportunities, book.staff, query, thread]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0">
        <SheetHeader className="border-b">
          <SheetTitle>People</SheetTitle>
          <SheetDescription>Crew on this job stay here. Anyone you add can see this conversation.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          <section>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">On this job</p>
            {crew.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No one is attached to this job yet.</p>
            ) : (
              <ul className="mt-2 divide-y">
                {crew.map((person) => (
                  <li key={person.id} className="flex items-center gap-3 py-2">
                    <Avatar size="sm">
                      <AvatarFallback className="bg-primary/10 text-primary">{initials(person.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{person.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{person.title || "On this job"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Added</p>
            {added.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No one has been added to this thread.</p>
            ) : (
              <ul className="mt-2 divide-y">
                {added.map(({ member, profile }) => (
                  <li key={member.id} className="flex items-center gap-3 py-2">
                    <Avatar size="sm">
                      <AvatarFallback className="bg-primary/10 text-primary">{initials(profile.name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{profile.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{profile.title || "Added"}</span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${profile.name}`}
                      onClick={() => void crm.removeThreadMember(thread.key, profile.id)}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Add people</p>
            <div className="relative mt-2">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Search the company"
                className="pl-8"
              />
            </div>
            {addable.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Everyone who can be added is already here.</p>
            ) : (
              <ul className="mt-2 divide-y">
                {addable.map((person) => (
                  <li key={person.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 py-2 text-left hover:bg-muted/50"
                      onClick={() => void crm.addThreadMember(thread.key, person.id)}
                    >
                      <Avatar size="sm">
                        <AvatarFallback className="bg-primary/10 text-primary">{initials(person.name)}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{person.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {person.title || "Add to conversation"}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

