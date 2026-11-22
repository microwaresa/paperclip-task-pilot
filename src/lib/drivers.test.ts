import { describe, expect, it } from "vitest";
import {
  cashSummary,
  deliveryActions,
  gpsInput,
  isActiveDelivery,
  profileInput,
  transitionInput,
  type Delivery,
} from "./drivers";

const id = "11111111-1111-4111-8111-111111111111";
describe("delivery workflow", () => {
  it("rejects skipped steps, terminal changes and stale status jumps", () => {
    for (const [from, to] of [
      ["assigned", "delivered"],
      ["accepted", "out_for_delivery"],
      ["delivered", "failed"],
      ["returned", "accepted"],
    ]) {
      expect(transitionInput.safeParse({ id, expected_status: from, status: to }).success).toBe(
        false,
      );
    }
    expect(deliveryActions("failed")).toEqual(["out_for_delivery", "returned"]);
  });
  it("requires a failure reason and only allows recording cash at delivery", () => {
    expect(
      transitionInput.safeParse({
        id,
        expected_status: "out_for_delivery",
        status: "failed",
        failure_reason: " ",
      }).success,
    ).toBe(false);
    expect(
      transitionInput.safeParse({
        id,
        expected_status: "out_for_delivery",
        status: "failed",
        failure_reason: "العميل غير موجود",
      }).success,
    ).toBe(true);
    expect(
      transitionInput.safeParse({
        id,
        expected_status: "accepted",
        status: "picked_up",
        cash_collected: 100,
      }).success,
    ).toBe(false);
    expect(
      transitionInput.safeParse({
        id,
        expected_status: "out_for_delivery",
        status: "delivered",
        cash_collected: -1,
      }).success,
    ).toBe(false);
  });
  it("retains failed deliveries as active until redelivered or returned", () => {
    expect(isActiveDelivery({ status: "failed" })).toBe(true);
    expect(isActiveDelivery({ status: "returned" })).toBe(false);
    expect(isActiveDelivery({ status: "delivered" })).toBe(false);
  });
  it("excludes undelivered cash and settled receipts from outstanding cash", () => {
    const rows = [
      { status: "delivered", cash_collected: 200, cash_settled: false },
      { status: "delivered", cash_collected: 100, cash_settled: true },
      { status: "failed", cash_collected: 900, cash_settled: false },
    ] as Delivery[];
    expect(cashSummary(rows)).toEqual({ collected: 300, outstanding: 200 });
  });
});
describe("driver inputs", () => {
  it("validates driver contact details without accepting an approval field", () => {
    const profile = {
      full_name: "أحمد محمد",
      phone: "01012345678",
      city: "القاهرة",
      vehicle: "motorcycle",
      status: "approved",
    };
    expect(profileInput.parse(profile)).not.toHaveProperty("status");
    expect(profileInput.safeParse({ ...profile, phone: "123" }).success).toBe(false);
  });
  it("rejects invalid GPS coordinates and accuracy", () => {
    expect(
      gpsInput.safeParse({ latitude: 30.0444, longitude: 31.2357, accuracy: 10 }).success,
    ).toBe(true);
    for (const values of [
      { latitude: 91, longitude: 0, accuracy: 1 },
      { latitude: 0, longitude: -181, accuracy: 1 },
      { latitude: 0, longitude: 0, accuracy: -1 },
      { latitude: Infinity, longitude: 0, accuracy: 1 },
    ]) {
      expect(gpsInput.safeParse(values).success).toBe(false);
    }
  });
});
