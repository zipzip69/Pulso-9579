import { randomBytes, createHash } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import { connections, oauthStates } from "../database/schema";
import { open, seal } from "./vault";
type Provider = "calendar" | "imap";
type Credential =
  | { type: "google"; refresh: string; email?: string }
  | { type: "imap"; host: string; user: string; password: string };
const missing = () =>
  new ORPCError("PRECONDITION_FAILED", {
    message: "Conector não configurado. Configure as credenciais no servidor.",
  });
const predicate = (id: string, provider: Provider) =>
  and(eq(connections.userId, id), eq(connections.provider, provider));
const scope = (id: string, provider: Provider) => `${id}/${provider}`;
const settings = () => {
  const client = process.env.GOOGLE_CONNECT_CLIENT_ID;
  const secret = process.env.GOOGLE_CONNECT_CLIENT_SECRET;
  const redirect = process.env.GOOGLE_CONNECT_REDIRECT_URI;
  if (!client || !secret || !redirect) throw missing();
  return { client_id: client, client_secret: secret, redirect_uri: redirect };
};
export const googleReady = () =>
  Boolean(
    process.env.GOOGLE_CONNECT_CLIENT_ID &&
    process.env.GOOGLE_CONNECT_CLIENT_SECRET &&
    process.env.GOOGLE_CONNECT_REDIRECT_URI,
  );
export const imapHosts = (): string[] =>
  (process.env.IMAP_ALLOWED_HOSTS ?? "")
    .toLowerCase()
    .split(",")
    .map((s: string) => s.trim())
    .filter((s: string) => /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s));
async function store(id: string, provider: Provider, cred: Credential, label: string) {
  const secret = seal(JSON.stringify(cred), scope(id, provider));
  await db
    .insert(connections)
    .values({ userId: id, provider, secret, label })
    .onConflictDoUpdate({
      target: [connections.userId, connections.provider],
      set: { secret, label },
    });
}
async function get(id: string, provider: Provider) {
  const [row] = await db.select().from(connections).where(predicate(id, provider));
  if (!row)
    throw new ORPCError("PRECONDITION_FAILED", {
      message: "Conecte sua conta antes de continuar.",
    });
  return JSON.parse(open(row.secret, scope(id, provider))) as Credential;
}
async function tokens(form: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ ...settings(), ...form }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new ORPCError("BAD_GATEWAY", {
      message: "O Google recusou a autorização. Reconecte a conta.",
    });
  return (await response.json()) as { access_token: string; refresh_token?: string };
}
export async function googleStart(id: string, provider: Provider) {
  const cfg = settings();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  await db.delete(oauthStates).where(lt(oauthStates.expires, Date.now()));
  await db
    .insert(oauthStates)
    .values({ id: state, userId: id, provider, verifier, expires: Date.now() + 600000 });
  const params = new URLSearchParams({
    client_id: cfg.client_id,
    redirect_uri: cfg.redirect_uri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    scope:
      provider === "calendar"
        ? "https://www.googleapis.com/auth/calendar.events.readonly"
        : "https://mail.google.com/ https://www.googleapis.com/auth/userinfo.email",
  });
  return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` };
}
export async function googleFinish(state: string, code: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !code || code.length > 3000)
    throw new Error("Invalid callback");
  const [row] = await db.delete(oauthStates).where(eq(oauthStates.id, state)).returning();
  if (!row || row.expires < Date.now()) throw new Error("Expired callback");
  const token = await tokens({
    code,
    code_verifier: row.verifier,
    grant_type: "authorization_code",
  });
  if (!token.refresh_token) throw new Error("Missing refresh token");
  let email: string | undefined;
  if (row.provider === "imap") {
    const r = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error("Missing identity");
    email = ((await r.json()) as { email?: string }).email;
    if (!email) throw new Error("Missing identity");
  }
  await store(
    row.userId,
    row.provider,
    { type: "google", refresh: token.refresh_token, email },
    email ?? "Google Calendar",
  );
}
async function access(cred: Extract<Credential, { type: "google" }>) {
  return (await tokens({ grant_type: "refresh_token", refresh_token: cred.refresh })).access_token;
}
export async function unlink(id: string, provider: Provider) {
  const [row] = await db.delete(connections).where(predicate(id, provider)).returning();
  if (!row) return;
  const cred = JSON.parse(open(row.secret, scope(id, provider))) as Credential;
  // A Google grant may cover both connectors. Remove the local grant for only this connector; users can revoke the app in their Google account.
  return { ok: true, google: cred.type === "google" };
}
export async function calendarList(id: string) {
  const c = await get(id, "calendar");
  if (c.type !== "google") return [];
  const token = await access(c);
  const q = new URLSearchParams({
    timeMin: new Date().toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "20",
    fields: "items(id,summary,start,end,htmlLink)",
  });
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok)
    throw new ORPCError("BAD_GATEWAY", {
      message: "Não foi possível consultar o Google Calendar.",
    });
  const data = (await r.json()) as {
    items?: { id: string; summary?: string; start?: { date?: string; dateTime?: string } }[];
  };
  return (data.items ?? []).map((e) => ({
    id: e.id,
    title: e.summary ?? "Evento sem título",
    start: e.start?.dateTime ?? e.start?.date ?? null,
  }));
}
async function imap<T>(cred: Credential, read: (client: ImapFlow) => Promise<T>) {
  let host: string;
  let auth: { user: string; pass?: string; accessToken?: string };
  if (cred.type === "google") {
    if (!cred.email) throw missing();
    host = "imap.gmail.com";
    auth = { user: cred.email, accessToken: await access(cred) };
  } else {
    host = cred.host;
    if (!imapHosts().includes(host)) throw missing();
    auth = { user: cred.user, pass: cred.password };
  }
  const client = new ImapFlow({
    host,
    port: 993,
    secure: true,
    auth,
    logger: false,
    connectionTimeout: 10000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      return await read(client);
    } finally {
      lock.release();
    }
  } catch {
    throw new ORPCError("BAD_GATEWAY", {
      message: "Não foi possível ler a caixa IMAP. Confira a conexão e as permissões.",
    });
  } finally {
    client.close();
  }
}
export async function connectImap(
  id: string,
  input: { host: string; user: string; password: string },
) {
  const c: Credential = {
    type: "imap",
    host: input.host.toLowerCase(),
    user: input.user,
    password: input.password,
  };
  if (!imapHosts().includes(c.host))
    throw new ORPCError("BAD_REQUEST", { message: "Servidor IMAP não autorizado neste ambiente." });
  await imap(c, async () => true);
  await store(id, "imap", c, c.user);
}
export async function inbox(id: string) {
  return imap(await get(id, "imap"), async (client) => {
    const box = client.mailbox;
    if (!box || !box.exists) return [];
    const result = [];
    for await (const msg of client.fetch(`${Math.max(1, box.exists - 19)}:*`, { envelope: true })) {
      result.push({
        uid: msg.uid,
        validity: String(box.uidValidity),
        subject: msg.envelope?.subject ?? "Sem assunto",
        from:
          msg.envelope?.from?.[0]?.name ??
          msg.envelope?.from?.[0]?.address ??
          "Remetente desconhecido",
        date:
          msg.envelope?.date instanceof Date
            ? msg.envelope.date.toISOString()
            : (msg.envelope?.date ?? ""),
      });
    }
    return result.reverse();
  });
}
export async function readMail(id: string, uid: number, validity: string) {
  return imap(await get(id, "imap"), async (client) => {
    if (!client.mailbox || String(client.mailbox.uidValidity) !== validity)
      throw new Error("Mailbox changed");
    const msg = await client.fetchOne(
      String(uid),
      { source: { start: 0, maxLength: 250000 } },
      { uid: true },
    );
    if (!msg || !msg.source) throw new Error("Email missing");
    const parsed = await simpleParser(msg.source, { skipHtmlToText: false });
    return { subject: parsed.subject ?? "Sem assunto", text: (parsed.text ?? "").slice(0, 14000) };
  });
}
