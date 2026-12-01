import { describe, expect, it } from "vitest";
import { escapeCsvCell } from "@/lib/security/sanitize";
import {
  generateSessionToken,
  generateShareCode,
  hashToken,
  verifyTokenHash,
} from "@/lib/security/tokens";

describe("security tokens and sanitization", () => {
  it("generates unambiguous uppercase share codes", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateShareCode(8);
      expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
      codes.add(code);
    }
    expect(codes.size).toBe(50);
  });

  it("hashes and verifies session tokens with timingSafeEqual", () => {
    const token = generateSessionToken();
    const hash = hashToken(token);
    expect(verifyTokenHash(token, hash)).toBe(true);
    expect(verifyTokenHash(`${token}0`, hash)).toBe(false);
    expect(verifyTokenHash("wrong-token", hash)).toBe(false);
    expect(verifyTokenHash(null, hash)).toBe(false);
  });

  it("neutralizes spreadsheet formula injection in CSV export", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("Texto normal, com vírgula")).toBe(
      '"Texto normal, com vírgula"'
    );
  });
});
