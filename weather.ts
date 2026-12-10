export type Units = "metric" | "imperial";
export type Weather = { tempC: number; code: number; fetchedAt: number };
export type Place = { id: string; name: string; latitude: number; longitude: number };
export type SavedLocation = Place & {
  units: Units;
  weather?: Weather;
  status: "idle" | "loading" | "success" | "error";
  error?: string;
};
type Geo = {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
};
const asNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const fetchJson = async <T>(url: URL, signal: AbortSignal): Promise<T> => {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("The weather service is unavailable. Try again shortly.");
  return (await response.json()) as T;
};
export async function findCity(query: string, signal: AbortSignal): Promise<Place> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name: query, count: "1", language: "en" }).toString();
  const result = await fetchJson<{ results?: Geo[] }>(url, signal);
  const city = result.results?.[0];
  if (!city) throw new Error("No matching city. Try a nearby city or a different spelling.");
  if (!asNumber(city.latitude) || !asNumber(city.longitude))
    throw new Error("The city has no usable coordinates.");
  return {
    id: String(city.id),
    name: [city.name, city.admin1, city.country].filter(Boolean).join(", "),
    latitude: city.latitude,
    longitude: city.longitude,
  };
}
export async function getWeather(place: Place, signal: AbortSignal): Promise<Weather> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: "temperature_2m,weather_code",
    temperature_unit: "celsius",
  }).toString();
  const { current } = await fetchJson<{
    current?: { temperature_2m?: number; weather_code?: number };
  }>(url, signal);
  if (!asNumber(current?.temperature_2m) || !asNumber(current?.weather_code))
    throw new Error("Current weather is not available for this city.");
  return { tempC: current.temperature_2m, code: current.weather_code, fetchedAt: Date.now() };
}
export const message = (error: unknown) =>
  error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : "Could not reach the weather service. Check your connection and try again.";
export const formatTemp = (tempC: number, units: Units) =>
  units === "metric" ? `${Math.round(tempC)}°C` : `${Math.round(tempC * 1.8 + 32)}°F`;
export function condition(code: number) {
  if (code === 0) return "Clear sky";
  if (code <= 3) return "Cloudy";
  if (code <= 48) return "Fog";
  if (code <= 57) return "Drizzle";
  if (code <= 67 || [80, 81, 82].includes(code)) return "Rain";
  if (code <= 77 || code <= 86) return "Snow";
  return "Thunderstorm";
}
export const saveKey = (place: Place, units: Units) => `${place.id}:${units}`;
export function updateSaved(
  list: SavedLocation[],
  id: string,
  change: (item: SavedLocation) => SavedLocation,
) {
  return list.map((item) => (item.id === id ? change(item) : item));
}
export function normalizeSaved(value: unknown): SavedLocation[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw: unknown) => {
    if (!raw || typeof raw !== "object") return [];
    const x = raw as Partial<SavedLocation>;
    if (
      typeof x.id !== "string" ||
      typeof x.name !== "string" ||
      !asNumber(x.latitude) ||
      !asNumber(x.longitude) ||
      (x.units !== "metric" && x.units !== "imperial")
    )
      return [];
    const weather = x.weather;
    const valid =
      weather && asNumber(weather.tempC) && asNumber(weather.code) && asNumber(weather.fetchedAt);
    return [
      {
        id: x.id,
        name: x.name,
        latitude: x.latitude,
        longitude: x.longitude,
        units: x.units,
        weather: valid ? weather : undefined,
        status: valid ? "success" : "idle",
      },
    ];
  });
}
