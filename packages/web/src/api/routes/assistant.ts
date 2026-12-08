import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db } from "../database";
import { messages, recordings } from "../database/schema";
import { authed } from "../middleware/auth";
import { answer, audioToText } from "../services/assistant";
const bucket = () => {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY)
    throw new ORPCError("PRECONDITION_FAILED", { message: "Armazenamento de áudio indisponível." });
  return {
    Bucket: S3_BUCKET,
    s3: new S3Client({
      region: "auto",
      endpoint: S3_ENDPOINT,
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    }),
  };
};
const max = 15 * 1024 * 1024;
const id = z.string().uuid();
const audio = z.enum([
  "audio/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/ogg",
  "audio/aac",
  "audio/flac",
]);
const owner = (recordingId: string, userId: string) =>
  and(eq(recordings.id, recordingId), eq(recordings.userId, userId));
const history = (userId: string) =>
  db
    .select({ id: messages.id, role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.userId, userId))
    .orderBy(desc(messages.at), desc(messages.id))
    .limit(50);
export const assistant = {
  messages: authed.handler(async ({ context }) => (await history(context.user.id)).reverse()),
  chat: authed
    .input(z.object({ text: z.string().trim().min(1).max(5000) }))
    .handler(async ({ context, input }) => {
      const userId = context.user.id;
      const prev = (await history(userId)).slice(0, 12).reverse();
      const text = await answer(input.text, prev);
      if (!text) throw new ORPCError("BAD_GATEWAY", { message: "A IA não retornou uma resposta." });
      const time = Date.now();
      await db.insert(messages).values([
        { userId, role: "user", content: input.text, at: time },
        { userId, role: "assistant", content: text, at: time + 1 },
      ]);
      return { text };
    }),
  upload: authed
    .input(z.object({ mime: audio, size: z.number().int().min(1).max(max) }))
    .handler(async ({ context, input }) => {
      const { s3, Bucket } = bucket();
      const userId = context.user.id;
      const id = crypto.randomUUID();
      const Key = `private/audio/${userId}/${id}`;
      const url = await getSignedUrl(
        s3,
        new PutObjectCommand({ Bucket, Key, ContentType: input.mime, ContentLength: input.size }),
        { expiresIn: 180, signableHeaders: new Set(["content-type", "content-length"]) },
      );
      await db.insert(recordings).values({ id, userId, mime: input.mime, key: Key });
      return { id, url };
    }),
  transcribe: authed.input(id).handler(async ({ context, input }) => {
    const userId = context.user.id;
    const [row] = await db.select().from(recordings).where(owner(input, userId));
    if (!row) throw new ORPCError("NOT_FOUND");
    if (row.transcript !== null)
      return { id: input, transcript: row.transcript, summary: row.summary ?? "" };
    const { s3, Bucket } = bucket();
    const params = { Bucket, Key: row.key };
    const head = await s3.send(new HeadObjectCommand(params)).catch(() => null);
    if (!head?.ContentLength || head.ContentLength > max || head.ContentType !== row.mime)
      throw new ORPCError("BAD_REQUEST", { message: "Áudio ausente, inválido ou acima de 15 MB." });
    const result = await s3.send(new GetObjectCommand({ ...params, IfMatch: head.ETag }));
    const bytes = await result.Body?.transformToByteArray();
    if (!bytes?.length || bytes.length > max) throw new ORPCError("BAD_REQUEST");
    const output = await audioToText(
      bytes,
      row.mime === "audio/x-m4a" || row.mime === "audio/m4a" ? "audio/mp4" : row.mime,
    );
    await db.update(recordings).set(output).where(owner(input, userId));
    return { id: input, ...output };
  }),
  saveTranscript: authed
    .input(z.object({ id, transcript: z.string().max(18000) }))
    .handler(async ({ context, input }) => {
      const [row] = await db
        .update(recordings)
        .set({ transcript: input.transcript })
        .where(owner(input.id, context.user.id))
        .returning({ id: recordings.id });
      if (!row) throw new ORPCError("NOT_FOUND");
      return { ok: true };
    }),
};
