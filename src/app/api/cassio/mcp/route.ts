import { NextResponse } from "next/server";
import { runCassioAction } from "@/lib/cassio-actions";
import { formatEstimateActivity, formatRecentUpdates, handleCassioMcp } from "@/lib/cassio-mcp";
import { CASSIO_SILENCE, cassioAudience, cassioConversation, parseZerosettleMessages, type CassioAudience } from "@/lib/cassio-guard";
import { createAnonClient } from "@/lib/supabase/anon";
import { sendCassioSeedLine, zerosettleGroupMessages, zerosettleMessages } from "@/lib/zerosettle-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textOf(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function speakerLine(sender: Record<string, unknown>) {
  const name = textOf(sender.name);
  if (!name) return "";
  const scope = textOf(sender.scope);
  const book =
    scope === "company"
      ? "They can see the company book."
      : scope === "team"
        ? "They can see their team's book."
        : scope === "bd"
          ? "They can see the leads they sourced. Leave dollar amounts out."
          : "They can see their own jobs.";
  return `Texting as ${name}. ${book}`;
}

export async function GET() {
  return NextResponse.json({ ok: true, name: "truss-cassio" });
}

export async function POST(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (token.length < 32) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const supabase = createAnonClient();
  const db = supabase as unknown as {
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>;
  };
  const contextResult = await db.rpc("cassio_mcp_context", { p_token: token });
  const context = asRecord(contextResult.data);
  const apiToken = typeof context?.apiToken === "string" ? context.apiToken : "";
  const lineId = typeof context?.lineId === "string" ? context.lineId : "";
  const seedChatId = typeof context?.seedChatId === "string" ? context.seedChatId : "";

  let audience: CassioAudience = "unknown";
  let latestText = "";
  let senderPhone = "";
  let sender: Record<string, unknown> | null = null;
  let senderBlock = "";
  if (context?.ok === true && apiToken) {
    try {
      const payload = await zerosettleMessages(apiToken, lineId);
      const messages = parseZerosettleMessages(payload);
      if (seedChatId) {
        const groupPayload = await zerosettleGroupMessages(apiToken, seedChatId);
        if (groupPayload) messages.push(...parseZerosettleMessages(groupPayload));
      }
      const conversation = cassioConversation({ messages, seedChatId });
      latestText = conversation.text;
      const handle = conversation.channel === "dm" || conversation.channel === "seeds" ? conversation.handle : "";
      if (handle) {
        const senderResult = await db.rpc("cassio_acting_member", { p_token: token, p_phone: handle });
        const found = asRecord(senderResult.data);
        if (found?.ok === true) {
          sender = found;
          senderPhone = handle;
        } else if (conversation.channel === "dm") {
          const error = textOf(found?.error);
          if (error === "That profile is locked." || error === "More than one profile uses that phone.") {
            senderBlock = error;
          }
        }
      }
      audience = cassioAudience({ messages, seedChatId, senderKnown: sender?.ok === true });
    } catch {
      audience = "unknown";
    }
  }
  const includeMoney = sender?.canMoney === true && audience === "owner_dm";

  const result = await handleCassioMcp(body, async (name, args) => {
    if (senderBlock) return senderBlock;
    const text = await runCassioAction({
      name,
      args,
      token,
      audience,
      latestText,
      seedChatId,
      senderPhone,
      includeMoney,
      rpc: async (fn, fnArgs) => {
        const { data, error } = await db.rpc(fn, fnArgs);
        if (error) {
          if (fn === "cassio_action_commit" || fn === "cassio_action_remember") {
            return { ok: false, error: "That was not saved. Do not ask for another yes." };
          }
          return { ok: false, error: "The book lookup is not available yet." };
        }
        return data;
      },
      sendSeed: async (line) => sendCassioSeedLine({ apiToken, chatId: seedChatId, lineId, text: line }),
      readBook: async (tool, toolArgs) => {
        if (tool === "estimate_activity") {
          const query = typeof toolArgs.query === "string" ? toolArgs.query : "";
          const { data, error } = await db.rpc("cassio_estimate_activity", {
            p_token: token,
            p_query: query,
            p_phone: senderPhone,
          });
          if (error) return "The book lookup is not available yet.";
          return formatEstimateActivity(data);
        }
        const { data, error } = await db.rpc("cassio_recent_updates", { p_token: token, p_phone: senderPhone });
        if (error) return "The book lookup is not available yet.";
        return formatRecentUpdates(data);
      },
    });
    if (!text || text === CASSIO_SILENCE || !sender) return text;
    const line = speakerLine(sender);
    return line ? `${line}\n${text}` : text;
  });

  if (result.body === null) return new NextResponse(null, { status: result.status });
  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "mcp-protocol-version": "2025-03-26" },
  });
}
