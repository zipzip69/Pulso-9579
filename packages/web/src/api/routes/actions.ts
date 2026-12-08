import { and, eq, asc } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import { actions as actionsTable, audit } from "../database/schema";
import { authed } from "../middleware/auth";
const timezone = z
  .string()
  .max(100)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("pt-BR", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  });
const fields = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().max(3000),
  recipient: z
    .string()
    .regex(/^[1-9]\d{7,14}$/)
    .optional(),
  kind: z.enum(["reminder", "whatsapp"]),
  dueAt: z.number().int().safe(),
  recurrence: z.enum(["none", "daily", "weekly"]).default("none"),
  timezone,
});
const validate = (input: z.infer<typeof fields>) => {
  if (
    input.dueAt <= Date.now() ||
    (input.kind === "whatsapp" && (!input.recipient || !input.body || input.recurrence !== "none"))
  )
    throw new ORPCError("BAD_REQUEST", {
      message: "Confira a data, a mensagem e o número com DDI.",
    });
};
const condition = (id: string, userId: string, version: number) =>
  and(eq(actionsTable.id, id), eq(actionsTable.userId, userId), eq(actionsTable.version, version));
export const actions = {
  list: authed.handler(({ context }) =>
    db
      .select()
      .from(actionsTable)
      .where(eq(actionsTable.userId, context.user.id))
      .orderBy(asc(actionsTable.dueAt))
      .limit(200),
  ),
  create: authed.input(fields).handler(async ({ input, context }) => {
    validate(input);
    return db.transaction(async (tx) => {
      const [row] = await tx
        .insert(actionsTable)
        .values({
          ...input,
          userId: context.user.id,
          state: input.kind === "whatsapp" ? "draft" : "approved",
        })
        .returning();
      await tx.insert(audit).values({ actionId: row.id, userId: row.userId, state: row.state });
      return row;
    });
  }),
  edit: authed
    .input(fields.extend({ id: z.string().uuid(), version: z.number().int() }))
    .handler(async ({ input, context }) => {
      validate(input);
      const { id, version, ...data } = input;
      return db.transaction(async (tx) => {
        const owner = condition(id, context.user.id, version);
        const [prev] = await tx.select().from(actionsTable).where(owner);
        if (!prev || !["draft", "approved"].includes(prev.state)) throw new ORPCError("CONFLICT");
        const [row] = await tx
          .update(actionsTable)
          .set({
            ...data,
            state: data.kind === "whatsapp" ? "draft" : "approved",
            version: version + 1,
            updatedAt: Date.now(),
          })
          .where(and(owner, eq(actionsTable.state, prev.state)))
          .returning();
        if (!row) throw new ORPCError("CONFLICT");
        await tx.insert(audit).values({ actionId: row.id, userId: row.userId, state: row.state });
        return row;
      });
    }),
  change: authed
    .input(
      z.object({
        id: z.string().uuid(),
        version: z.number().int(),
        action: z.enum(["approve", "cancel"]),
      }),
    )
    .handler(({ input, context }) =>
      db.transaction(async (tx) => {
        const { id, version, action } = input;
        const owner = condition(id, context.user.id, version);
        const [prev] = await tx.select().from(actionsTable).where(owner);
        if (
          !prev ||
          !(action === "approve"
            ? prev.state === "draft" && prev.kind === "whatsapp" && prev.dueAt > Date.now()
            : ["approved", "draft"].includes(prev.state))
        )
          throw new ORPCError("CONFLICT", { message: "A ação mudou ou o horário já passou." });
        const [row] = await tx
          .update(actionsTable)
          .set({
            state: action === "approve" ? "approved" : "cancelled",
            version: version + 1,
            updatedAt: Date.now(),
          })
          .where(and(owner, eq(actionsTable.state, prev.state)))
          .returning();
        if (!row) throw new ORPCError("CONFLICT");
        await tx.insert(audit).values({ actionId: id, userId: row.userId, state: row.state });
        return row;
      }),
    ),
  history: authed.handler(({ context }) =>
    db
      .select()
      .from(audit)
      .where(eq(audit.userId, context.user.id))
      .orderBy(asc(audit.at))
      .limit(200),
  ),
};
