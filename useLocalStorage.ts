import { useEffect, useState } from "react";
export function useLocalStorage<T>(key: string, fallback: T, decode: (value: unknown) => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : decode(JSON.parse(raw));
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* the app still works in memory */
    }
  }, [key, value]);
  return [value, setValue] as const;
}
