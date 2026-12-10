import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  InsufficientCreditsError,
  isCreditsEnforcementEnabled,
  withCreditReservation,
} from "@/lib/credits/service";

const { mockRpc, mockCreateAdminClient } = vi.hoisted(() => {
  const rpc = vi.fn();
  const create = vi.fn(() => ({
    rpc,
  }));
  return { mockRpc: rpc, mockCreateAdminClient: create };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mockCreateAdminClient,
}));

const ORIGINAL_ENV = { ...process.env };

describe("credits reservation service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    delete process.env.CREDITS_ENFORCEMENT_ENABLED;
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("runs unlimited with zero DB deductions when CREDITS_ENFORCEMENT_ENABLED is false or unset", async () => {
    expect(isCreditsEnforcementEnabled()).toBe(false);
    process.env.CREDITS_ENFORCEMENT_ENABLED = "false";
    expect(isCreditsEnforcementEnabled()).toBe(false);

    const out = await withCreditReservation({
      teacherId: "teacher-1",
      emailConfirmed: true,
      actionType: "quick_lesson",
      costTenths: 20,
      run: async () => "ok-unlimited",
    });

    expect(out).toBe("ok-unlimited");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("consumes credits when enforcement is enabled and refunds automatically if AI run fails", async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = "true";
    expect(isCreditsEnforcementEnabled()).toBe(true);

    mockRpc
      .mockResolvedValueOnce({
        data: { wallet_id: "wallet-1" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true, cycle_remaining: 100, topup_remaining: 0 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        error: null,
      });

    await expect(
      withCreditReservation({
        teacherId: "teacher-1",
        emailConfirmed: true,
        actionType: "quick_lesson",
        costTenths: 20,
        idempotencyKey: "req-fail-1",
        run: async () => {
          throw new Error("AI timeout");
        },
      })
    ).rejects.toThrow("AI timeout");

    expect(mockRpc).toHaveBeenNthCalledWith(1, "ensure_teacher_wallet", {
      p_teacher_id: "teacher-1",
      p_grant_welcome: true,
    });
    expect(mockRpc).toHaveBeenNthCalledWith(2, "consume_credits", {
      p_wallet_id: "wallet-1",
      p_actor_id: "teacher-1",
      p_amount_tenths: 20,
      p_action_type: "quick_lesson",
      p_idempotency_key: "req-fail-1",
      p_metadata: {},
    });
    expect(mockRpc).toHaveBeenNthCalledWith(3, "refund_credits", {
      p_wallet_id: "wallet-1",
      p_actor_id: "teacher-1",
      p_original_idempotency_key: "req-fail-1",
      p_reason: "AI timeout",
    });
  });

  it("throws InsufficientCreditsError (402) when wallet balance is not enough", async () => {
    process.env.CREDITS_ENFORCEMENT_ENABLED = "true";

    mockRpc
      .mockResolvedValueOnce({
        data: { wallet_id: "wallet-1" },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: false, error_code: "INSUFFICIENT_CREDITS" },
        error: null,
      });

    const runSpy = vi.fn();

    await expect(
      withCreditReservation({
        teacherId: "teacher-1",
        emailConfirmed: true,
        actionType: "roadmap",
        costTenths: 40,
        run: runSpy,
      })
    ).rejects.toBeInstanceOf(InsufficientCreditsError);

    expect(runSpy).not.toHaveBeenCalled();
  });
});
