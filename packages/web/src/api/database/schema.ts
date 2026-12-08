import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";
const uuid = () => crypto.randomUUID();
export const actions = sqliteTable(
  "actions",
  {
    id: text().primaryKey().$defaultFn(uuid),
    userId: text().notNull(),
    kind: text({ enum: ["reminder", "whatsapp"] }).notNull(),
    title: text().notNull(),
    body: text().notNull(),
    recipient: text(),
    dueAt: integer().notNull(),
    recurrence: text({ enum: ["none", "daily", "weekly"] }).notNull(),
    timezone: text().notNull(),
    state: text({
      enum: ["draft", "approved", "sending", "sent", "cancelled", "review", "done"],
    }).notNull(),
    version: integer().default(1).notNull(),
    createdAt: integer().notNull().$defaultFn(Date.now),
    updatedAt: integer().notNull().$defaultFn(Date.now),
    externalId: text(),
  },
  (t) => [index("action_due").on(t.state, t.dueAt), index("action_owner").on(t.userId, t.dueAt)],
);
export const audit = sqliteTable("action_audit", {
  id: text().primaryKey().$defaultFn(uuid),
  actionId: text().notNull(),
  userId: text().notNull(),
  state: text().notNull(),
  at: integer().notNull().$defaultFn(Date.now),
});
export const messages = sqliteTable(
  "messages",
  {
    id: text().primaryKey().$defaultFn(uuid),
    userId: text().notNull(),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    content: text().notNull(),
    at: integer().notNull().$defaultFn(Date.now),
  },
  (t) => [index("message_owner").on(t.userId, t.at)],
);
export const recordings = sqliteTable("recordings", {
  id: text().primaryKey(),
  userId: text().notNull(),
  mime: text().notNull(),
  key: text().notNull(),
  transcript: text(),
  summary: text(),
  at: integer().notNull().$defaultFn(Date.now),
});
export const connections = sqliteTable(
  "connections",
  {
    userId: text().notNull(),
    provider: text({ enum: ["calendar", "imap", "whatsapp"] }).notNull(),
    secret: text().notNull(),
    label: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.provider] })],
);
export const whatsappKeys = sqliteTable(
  "whatsapp_keys",
  { userId: text().notNull(), name: text().notNull(), value: text().notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.name] })],
);
export const oauthStates = sqliteTable("oauth_states", {
  id: text().primaryKey(),
  userId: text().notNull(),
  provider: text({ enum: ["calendar", "imap"] }).notNull(),
  verifier: text().notNull(),
  expires: integer().notNull(),
});

export * from "./auth-schema";
