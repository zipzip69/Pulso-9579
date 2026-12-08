import { and, eq, inArray } from "drizzle-orm";
import { db } from "../database";
import { connections, whatsappKeys } from "../database/schema";
import { seal, open } from "./vault";
import type { AuthenticationState, WASocket } from "@whiskeysockets/baileys";
import QRCode from "qrcode";
import pino from "pino";
type Link = {
  state: "connecting" | "qr" | "connected" | "disconnected" | "error";
  qr?: string;
  socket?: WASocket;
  started: number;
};
const global = globalThis as typeof globalThis & { pulsoWA?: Map<string, Link> };
const live = (global.pulsoWA ??= new Map());
const owner = (id: string) => eq(whatsappKeys.userId, id);
const conn = (id: string) => and(eq(connections.userId, id), eq(connections.provider, "whatsapp"));
export async function statusWhatsApp(id: string) {
  const row = live.get(id);
  const [stored] = await db.select({ label: connections.label }).from(connections).where(conn(id));
  return {
    state: row?.state ?? (stored ? "disconnected" : "idle"),
    qr: row?.qr ?? null,
    label: stored?.label ?? null,
  };
}
export async function beginWhatsApp(id: string, resume = false) {
  const old = live.get(id);
  if (
    old &&
    (old.state === "connected" ||
      (["connecting", "qr"].includes(old.state) && Date.now() - old.started < 180000))
  )
    return;
  const link: Link = { state: "connecting", started: Date.now() };
  live.set(id, link);
  old?.socket?.end(undefined);
  try {
    const {
      default: makeWASocket,
      DisconnectReason,
      initAuthCreds,
      BufferJSON,
      proto,
    } = await import("@whiskeysockets/baileys");
    const read = (name: string, value: string) =>
      JSON.parse(open(value, `${id}/wa/${name}`), BufferJSON.reviver);
    const write = async (name: string, value: unknown) => {
      if (live.get(id) !== link) return;
      const encrypted = seal(JSON.stringify(value, BufferJSON.replacer), `${id}/wa/${name}`);
      await db
        .insert(whatsappKeys)
        .values({ userId: id, name, value: encrypted })
        .onConflictDoUpdate({
          target: [whatsappKeys.userId, whatsappKeys.name],
          set: { value: encrypted },
        });
    };
    const [creds] = await db
      .select()
      .from(whatsappKeys)
      .where(and(owner(id), eq(whatsappKeys.name, "creds")));
    if (resume && !creds) {
      link.state = "disconnected";
      return;
    }
    const state: AuthenticationState = {
      creds: creds ? read("creds", creds.value) : initAuthCreds(),
      keys: {
        get: async (type, ids) => {
          const names = ids.map((x) => `${type}/${x}`);
          if (!names.length) return {};
          const rows = await db
            .select()
            .from(whatsappKeys)
            .where(and(owner(id), inArray(whatsappKeys.name, names)));
          return Object.fromEntries(
            rows.map((row) => {
              const v = read(row.name, row.value);
              return [
                row.name.slice(type.length + 1),
                type === "app-state-sync-key" ? proto.Message.AppStateSyncKeyData.fromObject(v) : v,
              ];
            }),
          );
        },
        set: async (data) => {
          if (live.get(id) !== link) return;
          for (const [type, items] of Object.entries(data))
            for (const [key, value] of Object.entries(items ?? {})) {
              const name = `${type}/${key}`;
              if (value === null)
                await db.delete(whatsappKeys).where(and(owner(id), eq(whatsappKeys.name, name)));
              else await write(name, value);
            }
        },
      },
    };
    const socket = makeWASocket({
      auth: state,
      logger: pino({ level: "silent" }),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      shouldSyncHistoryMessage: () => false,
    });
    link.socket = socket;
    socket.ev.on(
      "creds.update",
      () =>
        void write("creds", state.creds).catch(() => {
          link.state = "error";
          socket.end(undefined);
        }),
    );
    socket.ev.on("connection.update", async ({ qr, connection, lastDisconnect }) => {
      if (live.get(id) !== link) return;
      try {
        if (qr) {
          link.qr = await QRCode.toDataURL(qr, { width: 280, margin: 2 });
          if (link.state !== "connected") link.state = "qr";
          else link.qr = undefined;
        }
        if (connection === "open") {
          link.state = "connected";
          link.qr = undefined;
          const label = socket.user?.name || "WhatsApp";
          await db
            .insert(connections)
            .values({ userId: id, provider: "whatsapp", secret: "", label })
            .onConflictDoUpdate({
              target: [connections.userId, connections.provider],
              set: { label },
            });
        }
        if (connection === "close") {
          link.state = "disconnected";
          link.qr = undefined;
          const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
            ?.output?.statusCode;
          if (code === DisconnectReason.loggedOut) {
            await db.delete(whatsappKeys).where(owner(id));
            await db.delete(connections).where(conn(id));
          } else if (code === DisconnectReason.restartRequired) {
            setTimeout(() => {
              if (live.get(id) === link) void beginWhatsApp(id, true);
            }, 1200).unref();
          }
        }
      } catch {
        link.state = "error";
        link.qr = undefined;
      }
    });
  } catch {
    link.state = "error";
  }
}
export async function disconnectWhatsApp(id: string) {
  const link = live.get(id);
  live.delete(id);
  if (link?.socket) {
    try {
      if (link.state === "connected") await link.socket.logout();
      else link.socket.end(undefined);
    } catch {
      link.socket.end(undefined);
    }
  }
  await db.delete(whatsappKeys).where(owner(id));
  await db.delete(connections).where(conn(id));
}
export async function restoreWhatsApp() {
  const rows = await db
    .select({ id: connections.userId })
    .from(connections)
    .where(eq(connections.provider, "whatsapp"));
  for (const r of rows) {
    const l = live.get(r.id);
    if (!l || (["disconnected", "error"].includes(l.state) && Date.now() - l.started > 120000))
      void beginWhatsApp(r.id, true);
  }
}
export async function sendWhatsApp(id: string, recipient: string, body: string) {
  const link = live.get(id);
  if (link?.state !== "connected" || !link.socket) throw new Error("WhatsApp desconectado");
  const msg = await link.socket.sendMessage(
    `${recipient}@s.whatsapp.net`,
    { text: body },
    { useCachedGroupMetadata: false },
  );
  if (!msg?.key.id) throw new Error("Confirmação indisponível");
  return msg.key.id;
}
