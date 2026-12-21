import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getEnv } from "@/lib/env";

export class CredentialEncryptionConfigError extends Error {
  constructor() {
    super("CREDENTIAL_ENCRYPTION_KEY is missing or must be canonical base64 encoding of exactly 32 random bytes.");
    this.name = "CredentialEncryptionConfigError";
  }
}

function key() {
  let encoded: string;
  try {
    encoded = getEnv("CREDENTIAL_ENCRYPTION_KEY");
  } catch {
    throw new CredentialEncryptionConfigError();
  }
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length !== 32 || decoded.toString("base64") !== encoded) {
    throw new CredentialEncryptionConfigError();
  }
  return decoded;
}

export function encryptSecret(plaintext: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptSecret(ciphertext: string, iv: string, tag: string) {
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
