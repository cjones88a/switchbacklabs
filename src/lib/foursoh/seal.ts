import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { normalizeEnvValue } from "../trainingGate";

function keyFromSecret(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function sealJson(value: unknown, secret: string | undefined, minLength = 1): string {
  const raw = normalizeEnvValue(secret);
  if (raw.length < minLength) throw new Error("missing_secret");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromSecret(raw), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), body.toString("base64url"), tag.toString("base64url")].join(".");
}

export function openJson(token: string | undefined, secret: string | undefined, minLength = 1): unknown | null {
  const raw = normalizeEnvValue(secret);
  if (!token || raw.length < minLength) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const iv = Buffer.from(parts[1], "base64url");
    const body = Buffer.from(parts[2], "base64url");
    const tag = Buffer.from(parts[3], "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyFromSecret(raw), iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}
