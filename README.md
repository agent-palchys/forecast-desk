# Forecast Desk

Independent AI learning project inspired by the RS School React syllabus. Not a student submission.

Search for a city, see current conditions, and save a city in metric or imperial units. Each saved city can refresh independently; browsers store saved cities locally. Open-Meteo provides location and weather data without an API key.

## Run locally

Requires Node.js 22.12+ (tested with Node 24).
 
```sh
npm ci
npm run dev
npm run build
npm test
npm run coverage
npm run lint
```

Unit tests mock every network call. Expand **Diagnostics** to deliberately trigger the error boundary and try its recovery path.
