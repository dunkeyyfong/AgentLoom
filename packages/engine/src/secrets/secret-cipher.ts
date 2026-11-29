import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AgentLoomError } from "@agentloom/schema";

/** AES-256-GCM (security.md §1): 32-byte key, 12-byte random IV, 16-byte tag. */
export const MASTER_KEY_BYTES = 32;

export interface SealedSecret {
  ciphertext: Buffer;
  iv: Buffer;
  tag: Buffer;
}

function checkKey(key: Uint8Array): void {
  if (key.length !== MASTER_KEY_BYTES) {
    throw new AgentLoomError({
      code: "CONFIG_INVALID",
      message: `The master key must be ${MASTER_KEY_BYTES} bytes`,
      details: { setting: "AGENTLOOM_MASTER_KEY" },
    });
  }
}

/** The credential id is bound as additional data, so a ciphertext cannot be moved to another row. */
const aad = (id: string) => Buffer.from(`agentloom:credential:${id}`, "utf8");

export function sealSecret(key: Uint8Array, id: string, plaintext: string): SealedSecret {
  checkKey(key);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(id));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext, iv, tag: cipher.getAuthTag() };
}

/** Throws `CONFIG_INVALID` when the key is wrong or the row was changed (the tag does not match). */
export function openSecret(key: Uint8Array, id: string, sealed: SealedSecret): string {
  checkKey(key);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.iv);
    decipher.setAAD(aad(id));
    decipher.setAuthTag(sealed.tag);
    return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString("utf8");
  } catch (cause) {
    throw new AgentLoomError({
      code: "CONFIG_INVALID",
      message: "A saved secret cannot be decrypted: the master key changed or the data was altered",
      hint: "Use the master key the secrets were saved with (AGENTLOOM_MASTER_KEY or the OS keychain), or save the secret again.",
      details: { setting: "AGENTLOOM_MASTER_KEY" },
      cause,
    });
  }
}
