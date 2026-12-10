import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { condition, formatTemp, normalizeSaved, type SavedLocation } from "./weather";

const KEY = "forecast-desk:saved:v1";
const saved = (id = "1:metric", name = "Warsaw"): SavedLocation => ({
  id,
  name,
  latitude: 52,
  longitude: 21,
  units: "metric",
  status: "success",
  weather: { tempC: 10, code: 0, fetchedAt: 1 },
});
const cities = [{ id: 1, name: "Warsaw", country: "Poland", latitude: 52, longitude: 21 }];
const current = (n = 10) => ({ current: { temperature_2m: n, weather_code: 0 } });
const ok = (payload: unknown) => new Response(JSON.stringify(payload));
const wire = vi.fn<(url: URL, init: { signal: AbortSignal }) => Promise<Response>>();
function seed(...items: SavedLocation[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
}
function sample() {
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
async function search(city = "Warsaw") {
  fireEvent.change(screen.getByRole("textbox", { name: "City" }), { target: { value: city } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
}
beforeEach(() => {
  localStorage.clear();
  wire.mockReset();
  vi.stubGlobal("fetch", wire);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("weather dashboard", () => {
  it("searches once, uses chosen units, saves without duplicating, and survives reload", async () => {
    wire.mockResolvedValueOnce(ok({ results: cities })).mockResolvedValueOnce(ok(current()));
    sample();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Units" }), "imperial");
    await search();
    await screen.findByText("50°F");
    expect(wire).toHaveBeenCalledTimes(2);
    expect(String(wire.mock.calls[0]?.[0])).toContain("name=Warsaw");
    expect(String(wire.mock.calls[1]?.[0])).toContain("temperature_unit=celsius");
    await user.click(screen.getByRole("button", { name: "Save location" }));
    expect((screen.getByRole("button", { name: "Saved" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    cleanup();
    sample();
    expect(screen.getByText("Imperial · 50°F · Clear sky")).toBeTruthy();
    expect(wire).toHaveBeenCalledTimes(2);
  });
  it("reports an empty result and then an HTTP error", async () => {
    wire.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(new Response(null, { status: 503 }));
    sample();
    await search("Missing");
    expect((await screen.findByRole("alert")).textContent).toMatch(/No matching city/);
    await search("Retry");
    await screen.findByText(/service is unavailable/);
  });
  it("aborts a superseded search and never renders the stale response", async () => {
    let resolve!: (value: Response) => void;
    wire
      .mockImplementationOnce(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      )
      .mockResolvedValueOnce(ok({ results: [{ ...cities[0], name: "Paris" }] }))
      .mockResolvedValueOnce(ok(current()));
    sample();
    await search();
    await waitFor(() => expect(wire).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toMatch(/Looking/);
    await search("Paris");
    await screen.findByRole("heading", { name: "Paris, Poland" });
    expect(wire.mock.calls[0]?.[1].signal.aborted).toBe(true);
    await act(async () => resolve(ok({ results: cities })));
    expect(screen.queryByRole("heading", { name: "Warsaw, Poland" })).toBeNull();
    expect(wire).toHaveBeenCalledTimes(3);
  });
  it("refreshes only the selected location; a failed refresh preserves its last reading", async () => {
    seed(saved(), saved("2:metric", "Paris"));
    wire.mockResolvedValueOnce(ok(current(15))).mockRejectedValueOnce(new TypeError("network"));
    sample();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Refresh Warsaw" }));
    await screen.findByText("Metric · 15°C · Clear sky");
    await user.click(screen.getByRole("button", { name: "Refresh Warsaw" }));
    await screen.findByText(/Could not reach/);
    expect(screen.getByText("Metric · 15°C · Clear sky")).toBeTruthy();
    const row = screen.getByRole("heading", { name: "Paris" }).closest("li")!;
    expect(within(row).getByText("Metric · 10°C · Clear sky")).toBeTruthy();
    expect(wire).toHaveBeenCalledTimes(2);
  });
  it("aborts a refresh on removal and keeps the remaining city", async () => {
    seed(saved(), saved("2:metric", "Paris"));
    let resolve!: (value: Response) => void;
    wire.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    sample();
    fireEvent.click(screen.getByRole("button", { name: "Refresh Warsaw" }));
    await screen.findByText(/Refreshing Warsaw/);
    await waitFor(() => expect(wire).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Remove Warsaw" }));
    expect(wire.mock.calls[0]?.[1].signal.aborted).toBe(true);
    await act(async () => resolve(ok(current(23))));
    expect(screen.queryByRole("heading", { name: "Warsaw" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Paris" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(KEY)!).map((x: SavedLocation) => x.name)).toEqual([
      "Paris",
    ]);
  });
  it("recovers the UI from an intentional render error", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    seed(saved());
    sample();
    fireEvent.click(screen.getByText("Diagnostics"));
    fireEvent.click(screen.getByText("Test error boundary"));
    expect(screen.getByRole("alert").textContent).toMatch(/Something went wrong/);
    expect(log).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("heading", { name: "Warsaw" })).toBeTruthy();
  });
  it("tolerates corrupted storage, and reports malformed API data", async () => {
    localStorage.setItem(KEY, "not-json");
    wire.mockResolvedValueOnce(ok({ results: [{ ...cities[0], latitude: null }] }));
    sample();
    expect(screen.getByText(/Save a search result/)).toBeTruthy();
    await search();
    await screen.findByText(/no usable coordinates/);
    wire.mockResolvedValueOnce(ok({ results: cities })).mockResolvedValueOnce(ok({ current: {} }));
    await search();
    await screen.findByText(/Current weather is not available/);
  });
});
describe("data contracts", () => {
  it("normalizes transient status and discards malformed storage entries", () => {
    expect(normalizeSaved(null)).toEqual([]);
    expect(normalizeSaved([null, {}, { ...saved(), status: "loading" }])).toEqual([saved()]);
    expect(normalizeSaved([{ ...saved(), weather: undefined }])[0]?.status).toBe("idle");
  });
  it("formats both units and maps provider codes", () => {
    expect(formatTemp(0, "metric")).toBe("0°C");
    expect(formatTemp(0, "imperial")).toBe("32°F");
    expect([0, 2, 45, 51, 61, 73, 81, 96].map(condition)).toEqual([
      "Clear sky",
      "Cloudy",
      "Fog",
      "Drizzle",
      "Rain",
      "Snow",
      "Rain",
      "Thunderstorm",
    ]);
  });
});
