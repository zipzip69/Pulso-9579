import { createCipheriv, createDecipheriv, randomBytes, hkdfSync } from "node:crypto";
function key() {
  const root = process.env.BETTER_AUTH_SECRET;
  if (!root) throw new Error("Chave de sessão ausente");
  return Buffer.from(hkdfSync("sha256", root, "pulso", "conectores.v1", 32));
}
export function seal(value: string, scope: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  c.setAAD(Buffer.from(scope));
  const encrypted = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), encrypted]).toString("base64url");
}
export function open(value: string, scope: string) {
  const raw = Buffer.from(value, "base64url");
  const c = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  c.setAAD(Buffer.from(scope));
  c.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([c.update(raw.subarray(28)), c.final()]).toString("utf8");
}
