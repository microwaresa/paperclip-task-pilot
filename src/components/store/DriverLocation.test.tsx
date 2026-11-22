import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ share: vi.fn(), stop: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/drivers.functions", () => ({
  shareDriverLocation: api.share,
  stopDriverLocation: api.stop,
  getDriverWorkspace: vi.fn(),
  saveDriverProfile: vi.fn(),
  setDriverAvailability: vi.fn(),
  updateDelivery: vi.fn(),
}));
import { LiveLocation } from "./DriverWorkspace";

describe("foreground driver GPS", () => {
  let success: PositionCallback;
  let failure: PositionErrorCallback;
  const clear = vi.fn();
  const watch = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
    success = ok;
    failure = fail;
    return 7;
  });
  const position = { coords: { latitude: 30, longitude: 31, accuracy: 8 } } as GeolocationPosition;
  beforeEach(() => {
    vi.clearAllMocks();
    api.share.mockResolvedValue({ ok: true });
    api.stop.mockResolvedValue({ ok: true });
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { watchPosition: watch, clearWatch: clear },
    });
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  });
  afterEach(() => vi.restoreAllMocks());
  it("requires explicit opt-in and stops watching when unavailable", async () => {
    const view = render(<LiveLocation enabled />);
    expect(watch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "بدء مشاركة الموقع" }));
    expect(watch).toHaveBeenCalledTimes(1);
    await act(async () => success(position));
    expect(api.share).toHaveBeenCalledWith({ data: { latitude: 30, longitude: 31, accuracy: 8 } });
    view.rerender(<LiveLocation enabled={false} />);
    await waitFor(() => expect(api.stop).toHaveBeenCalled());
    expect(clear).toHaveBeenCalledWith(7);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "بدء مشاركة الموقع" })).toBeDisabled(),
    );
  });
  it("throttles rapid fixes and stops on route unmount", async () => {
    const view = render(<LiveLocation enabled />);
    fireEvent.click(screen.getByRole("button", { name: "بدء مشاركة الموقع" }));
    await act(async () => success(position));
    await act(async () => success(position));
    expect(api.share).toHaveBeenCalledTimes(1);
    view.unmount();
    await waitFor(() => expect(api.stop).toHaveBeenCalled());
    expect(clear).toHaveBeenCalledWith(7);
    await act(async () => success(position));
    expect(api.share).toHaveBeenCalledTimes(1);
  });
  it("handles permission denial without claiming sharing is active", async () => {
    render(<LiveLocation enabled />);
    fireEvent.click(screen.getByRole("button", { name: "بدء مشاركة الموقع" }));
    await act(async () => failure({ code: 1 } as GeolocationPositionError));
    expect(screen.getByRole("status")).toHaveTextContent("لم تسمح");
    expect(clear).toHaveBeenCalledWith(7);
    expect(screen.getByRole("button", { name: "بدء مشاركة الموقع" })).toBeEnabled();
  });
});
