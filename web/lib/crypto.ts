import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

let derived: { secret: string; key: Buffer } | null = null;

function getKey(): Buffer {
  const secret = process.env.MEGABRAIN_ENCRYPTION_KEY;
  if (!secret) throw new Error("MEGABRAIN_ENCRYPTION_KEY não está definido");
  // O scrypt é lento de propósito: derivar uma vez por instância, não uma vez por pedido.
  if (derived?.secret !== secret) derived = { secret, key: scryptSync(secret, "megabrain-api-keys", 32) };
  return derived.key;
}

/** Encripta um segredo antes de o guardar na base de dados (AES-256-GCM). */
export function encryptSecret(plainText: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf-8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((buf) => buf.toString("base64")).join(".");
}

/** Devolve null se o valor não puder ser decifrado (ex. a chave de encriptação mudou). */
export function decryptSecret(payload: string): string | null {
  const key = getKey();
  try {
    const [iv, tag, data] = payload.split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf-8");
  } catch {
    return null;
  }
}
