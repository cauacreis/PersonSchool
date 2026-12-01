import crypto from "crypto";

// Alphabet omitting visually ambiguous characters: 0, O, 1, I, L
const SHARE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function generateShareCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let code = "";
  for (let i = 0; i < length; i++) {
    code += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return code;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function verifyTokenHash(
  providedToken: string | null | undefined,
  storedHash: string | null | undefined
): boolean {
  if (!providedToken || !storedHash) return false;
  try {
    const computedHex = hashToken(providedToken);
    const a = Buffer.from(computedHex, "hex");
    const b = Buffer.from(storedHash, "hex");
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
