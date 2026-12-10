# Learning log

## Task 1 study: Forecast Desk

- Used useState with immutable functional updates for a small collection; refresh is per ID. The update helper is pure; AbortControllers are kept outside the persisted state. A reducer becomes attractive if more transitions or effects are added.
- Split search intent from search effect. Abort superseded work and guard promises against late completion, including providers that ignore cancellation. Track refresh requests per location instead of using one global spinner.
- Extracted storage because JSON parsing, initial hydration and handling write failures should not leak into UI components. A reload keeps cached weather and discards transient flags.
- Open-Meteo always returns Celsius here. Converting at the view boundary avoids storing ambiguous temperatures; units are part of saved identity.
- Tested user-visible outcomes: loading, errors, persistence, refresh isolation, removal, stale responses, boundary recovery. Tested normalization separately rather than asserting hooks or state internals.
