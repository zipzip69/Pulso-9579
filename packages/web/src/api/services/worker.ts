import { and, eq, lte } from "drizzle-orm";
import { db } from "../database";
import { actions, audit } from "../database/schema";
import { sendWhatsApp, restoreWhatsApp } from "./whatsapp";
import { Temporal } from "@js-temporal/polyfill";
const state = globalThis as typeof globalThis & { pulsoWorker?: ReturnType<typeof setInterval> };
let busy = false;
export async function runQueue() {
  if (busy) return;
  busy = true;
  try {
    const now = Date.now();
    const stale = await db
      .select()
      .from(actions)
      .where(and(eq(actions.state, "sending"), lte(actions.updatedAt, now - 600000)))
      .limit(20);
    for (const row of stale)
      await db.transaction(async (tx) => {
        const [claimed] = await tx
          .update(actions)
          .set({ state: "review", updatedAt: now, version: row.version + 1 })
          .where(
            and(
              eq(actions.id, row.id),
              eq(actions.state, "sending"),
              eq(actions.version, row.version),
            ),
          )
          .returning();
        if (claimed)
          await tx.insert(audit).values({ actionId: row.id, userId: row.userId, state: "review" });
      });
    const due = await db
      .select()
      .from(actions)
      .where(and(eq(actions.state, "approved"), lte(actions.dueAt, now)))
      .limit(20);
    for (const row of due) {
      const [claimed] = await db
        .update(actions)
        .set({ state: "sending", updatedAt: now })
        .where(
          and(
            eq(actions.id, row.id),
            eq(actions.state, "approved"),
            eq(actions.version, row.version),
          ),
        )
        .returning();
      if (!claimed) continue;
      let next: "sent" | "review" | "done" | "approved" = "review";
      let externalId: string | null = null;
      let dueAt = row.dueAt;
      try {
        if (row.kind === "whatsapp") {
          externalId = await sendWhatsApp(row.userId, row.recipient!, row.body);
          next = "sent";
        } else if (row.recurrence === "none") {
          next = "done";
        } else {
          const original = Temporal.Instant.fromEpochMilliseconds(dueAt).toZonedDateTimeISO(
            row.timezone,
          );
          const current = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(
            row.timezone,
          );
          const days = Math.max(0, original.toPlainDate().until(current.toPlainDate()).days);
          const step = row.recurrence === "daily" ? 1 : 7;
          let future = original.add({ days: Math.floor(days / step) * step });
          if (future.epochMilliseconds <= now) future = future.add({ days: step });
          dueAt = future.epochMilliseconds;
          next = "approved";
        }
      } catch {
        next = "review";
      }
      await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(actions)
          .set({ state: next, dueAt, externalId, updatedAt: Date.now(), version: row.version + 1 })
          .where(
            and(
              eq(actions.id, row.id),
              eq(actions.state, "sending"),
              eq(actions.version, row.version),
            ),
          )
          .returning();
        if (updated)
          await tx
            .insert(audit)
            .values({
              actionId: row.id,
              userId: row.userId,
              state: next === "approved" ? "done" : next,
            });
      });
    }
  } finally {
    busy = false;
  }
}
export function startWorker() {
  if (state.pulsoWorker) return;
  const tick = () => {
    void restoreWhatsApp().catch(() => {});
    void runQueue().catch((err) => console.error("Pulso: fila indisponível", err?.code ?? "erro"));
  };
  state.pulsoWorker = setInterval(tick, 15000);
  state.pulsoWorker.unref();
  tick();
}
