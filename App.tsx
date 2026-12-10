import { Component, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useLocalStorage } from "./useLocalStorage";
import {
  condition,
  findCity,
  formatTemp,
  getWeather,
  message,
  normalizeSaved,
  saveKey,
  updateSaved,
  type Place,
  type SavedLocation,
  type Units,
  type Weather,
} from "./weather";

type Query = { city: string; units: Units };
type Result = { place: Place; units: Units; weather: Weather };
type SearchState =
  | { status: "idle" | "loading" }
  | { status: "success"; result: Result }
  | { status: "error"; error: string };
const KEY = "forecast-desk:saved:v1";

function SearchBar({ onSearch }: { onSearch: (q: Query) => void }) {
  const [city, setCity] = useState("");
  const [units, setUnits] = useState<Units>("metric");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (city.trim()) onSearch({ city: city.trim(), units });
  }
  return (
    <form className="search" onSubmit={submit}>
      <label>
        City
        <input
          value={city}
          placeholder="e.g. Warsaw"
          onChange={(e) => setCity(e.target.value)}
          required
        />
      </label>
      <label>
        Units
        <select
          value={units}
          onChange={(e) => setUnits(e.target.value === "imperial" ? "imperial" : "metric")}
        >
          <option value="metric">Metric (°C)</option>
          <option value="imperial">Imperial (°F)</option>
        </select>
      </label>
      <button className="primary" type="submit">
        Search
      </button>
    </form>
  );
}
function WeatherCard({
  result,
  saved,
  onSave,
}: {
  result: Result;
  saved: boolean;
  onSave: () => void;
}) {
  return (
    <article className="result">
      <div>
        <p className="eyebrow">Current conditions</p>
        <h2>{result.place.name}</h2>
        <p>{condition(result.weather.code)}</p>
      </div>
      <div className="reading">{formatTemp(result.weather.tempC, result.units)}</div>
      <button onClick={onSave} disabled={saved}>
        {saved ? "Saved" : "Save location"}
      </button>
    </article>
  );
}
function SavedLocations({
  items,
  onRefresh,
  onRemove,
}: {
  items: SavedLocation[];
  onRefresh: (item: SavedLocation) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <section className="panel" aria-labelledby="saved-title">
      <h2 id="saved-title">Saved locations</h2>
      {!items.length ? (
        <p className="subtle">Save a search result to keep a city here.</p>
      ) : (
        <ul className="saved">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <h3>{item.name}</h3>
                <span className="subtle">
                  {item.units === "metric" ? "Metric" : "Imperial"}
                  {item.weather
                    ? ` · ${formatTemp(item.weather.tempC, item.units)} · ${condition(item.weather.code)}`
                    : ""}
                </span>
                {item.status === "loading" && <p role="status">Refreshing {item.name}…</p>}
                {item.status === "error" && <p role="alert">{item.error}</p>}
              </div>
              <div className="actions">
                <button
                  aria-label={`Refresh ${item.name}`}
                  disabled={item.status === "loading"}
                  onClick={() => onRefresh(item)}
                >
                  Refresh
                </button>
                <button aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.error("Forecast Desk recovered from an unexpected rendering error.", error);
  }
  render() {
    return this.state.failed ? (
      <section className="panel" role="alert">
        <h2>Something went wrong</h2>
        <p>Saved locations are still on this device.</p>
        <button onClick={() => this.setState({ failed: false })}>Try again</button>
      </section>
    ) : (
      this.props.children
    );
  }
}
function ErrorDemo({ active }: { active: boolean }) {
  if (active) throw new Error("Intentional render-error demonstration");
  return null;
}
function Dashboard() {
  const [query, setQuery] = useState<Query | null>(null);
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const [saved, setSaved] = useLocalStorage<SavedLocation[]>(KEY, [], normalizeSaved);
  const [demonstrate, setDemonstrate] = useState(false);
  const [pending, setPending] = useState<SavedLocation[]>([]);
  const refreshRequests = useRef(new Map<string, AbortController>());
  useEffect(() => {
    if (!query) return;
    const control = new AbortController();
    void Promise.resolve()
      .then(async () => {
        if (control.signal.aborted) return;
        const place = await findCity(query.city, control.signal);
        if (control.signal.aborted) return;
        const weather = await getWeather(place, control.signal);
        if (!control.signal.aborted)
          setSearch({ status: "success", result: { place, weather, units: query.units } });
      })
      .catch((err) => {
        if (!control.signal.aborted) setSearch({ status: "error", error: message(err) });
      });
    return () => control.abort();
  }, [query]);
  useEffect(() => {
    const inFlight = refreshRequests.current;
    for (const item of pending) {
      if (inFlight.has(item.id)) continue;
      const control = new AbortController();
      inFlight.set(item.id, control);
      void getWeather(item, control.signal)
        .then(
          (weather) => {
            if (!control.signal.aborted)
              setSaved((list) =>
                updateSaved(list, item.id, (x) => ({
                  ...x,
                  weather,
                  status: "success",
                  error: undefined,
                })),
              );
          },
          (error) => {
            if (!control.signal.aborted)
              setSaved((list) =>
                updateSaved(list, item.id, (x) => ({
                  ...x,
                  status: "error",
                  error: message(error),
                })),
              );
          },
        )
        .finally(() => {
          if (inFlight.get(item.id) !== control) return;
          inFlight.delete(item.id);
          setPending((list) => list.filter((x) => x.id !== item.id));
        });
    }
  }, [pending, setSaved]);
  useEffect(() => {
    const inFlight = refreshRequests.current;
    return () => {
      for (const control of inFlight.values()) control.abort();
      inFlight.clear();
    };
  }, []);
  function save(result: Result) {
    const id = saveKey(result.place, result.units);
    setSaved((list) =>
      list.some((x) => x.id === id)
        ? list
        : [
            ...list,
            {
              ...result.place,
              id,
              units: result.units,
              weather: result.weather,
              status: "success",
            },
          ],
    );
  }
  function refresh(item: SavedLocation) {
    setSaved((list) =>
      updateSaved(list, item.id, (x) => ({ ...x, status: "loading", error: undefined })),
    );
    setPending((list) => (list.some((x) => x.id === item.id) ? list : [...list, item]));
  }
  function remove(id: string) {
    refreshRequests.current.get(id)?.abort();
    refreshRequests.current.delete(id);
    setPending((list) => list.filter((x) => x.id !== id));
    setSaved((list) => list.filter((x) => x.id !== id));
  }
  return (
    <>
      <section className="panel" aria-label="Weather search">
        <SearchBar
          onSearch={(q) => {
            setSearch({ status: "loading" });
            setQuery(q);
          }}
        />
        {search.status === "idle" && (
          <p className="subtle">Search for a city to see its current weather.</p>
        )}
        {search.status === "loading" && <p role="status">Looking up the weather…</p>}
        {search.status === "error" && <p role="alert">{search.error}</p>}
        {search.status === "success" && (
          <WeatherCard
            result={search.result}
            saved={saved.some((x) => x.id === saveKey(search.result.place, search.result.units))}
            onSave={() => save(search.result)}
          />
        )}
      </section>
      <SavedLocations items={saved} onRefresh={refresh} onRemove={remove} />
      <details>
        <summary>Diagnostics</summary>
        <button onClick={() => setDemonstrate(true)}>Test error boundary</button>
      </details>
      <ErrorDemo active={demonstrate} />
    </>
  );
}
export default function App() {
  return (
    <main>
      <header>
        <p className="eyebrow">Live city weather</p>
        <h1>Forecast Desk</h1>
        <p>Check conditions and keep your places close.</p>
      </header>
      <ErrorBoundary>
        <Dashboard />
      </ErrorBoundary>
      <footer>
        Forecast data by <a href="https://open-meteo.com/">Open-Meteo</a>. Saved places stay in this
        browser.
      </footer>
    </main>
  );
}
