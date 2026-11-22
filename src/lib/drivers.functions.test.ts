import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: unknown) => data;
    const builder = {
      middleware: () => builder,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return builder;
      },
      handler: (fn: (input: unknown) => Promise<unknown>) => (input?: { data?: unknown }) =>
        fn({
          data: validate(input?.data),
          context: { userId: "caller", supabase: { rpc: harness.rpc } },
        }),
    };
    return builder;
  },
}));
import {
  getDispatchWorkspace,
  getDriverWorkspace,
  setDriverStatus,
  updateDelivery,
} from "./drivers.functions";

describe("driver server boundary (RPC authorization still requires live integration checks)", () => {
  beforeEach(() => vi.resetAllMocks());
  it("does not call the admin dispatch RPC when the role check fails", async () => {
    harness.rpc.mockResolvedValue({ data: false, error: null });
    await expect(getDispatchWorkspace()).rejects.toThrow("للمسؤولين");
    expect(harness.rpc).toHaveBeenCalledTimes(1);
    expect(harness.rpc).toHaveBeenCalledWith("has_role", { _user_id: "caller", _role: "admin" });
  });
  it("fails closed on role-check errors", async () => {
    harness.rpc.mockResolvedValue({ data: true, error: { code: "error" } });
    await expect(
      setDriverStatus({ data: { id: "11111111-1111-4111-8111-111111111111", status: "approved" } }),
    ).rejects.toThrow("للمسؤولين");
    expect(harness.rpc).toHaveBeenCalledTimes(1);
  });
  it("reports missing backend setup instead of returning empty or successful data", async () => {
    harness.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    await expect(getDriverWorkspace()).rejects.toThrow("لم تُفعّل");
  });
  it("rejects malformed workspace responses", async () => {
    harness.rpc.mockResolvedValue({
      data: { profile: null, deliveries: [{ id: "bad" }] },
      error: null,
    });
    await expect(getDriverWorkspace()).rejects.toThrow();
  });
  it("sends a transition payload with expected state and no driver/user override", async () => {
    harness.rpc.mockResolvedValue({ data: { ok: true }, error: null });
    const data = {
      id: "11111111-1111-4111-8111-111111111111",
      expected_status: "assigned" as const,
      status: "accepted" as const,
    };
    await updateDelivery({ data });
    expect(harness.rpc).toHaveBeenCalledWith("driver_transition_delivery", {
      payload: { ...data, failure_reason: "", cash_collected: 0 },
    });
  });
});
