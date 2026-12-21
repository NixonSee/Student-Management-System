import { createHash } from "node:crypto";

// Lightweight prototype protection. A distributed deployment needs a shared
// rate limiter and edge/IP protection; this per-process state resets on restart.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 5;
const MAX_KEYS = 5000;
const MAX_CONCURRENT = 2;
type Entry = { count: number; expires: number };
type LimitState = { attempts: Map<string, Entry>; inFlight: number };
const root = globalThis as typeof globalThis & { smsLoginLimit?: LimitState };
const state = root.smsLoginLimit ??= { attempts: new Map(), inFlight: 0 };

export function beginLogin(email: string): ((success: boolean) => void) | null {
  const now = Date.now();
  const key = createHash("sha256").update(email).digest("hex");
  for (const [id, entry] of state.attempts) if (entry.expires <= now) state.attempts.delete(id);
  const prior = state.attempts.get(key);
  if ((prior?.count ?? 0) >= MAX_FAILURES || state.inFlight >= MAX_CONCURRENT
    || (!prior && state.attempts.size >= MAX_KEYS)) return null;
  state.inFlight++;
  // Reserve the attempt before awaiting the database or expensive password hash.
  const entry = prior ?? { count: 0, expires: now + WINDOW_MS };
  entry.count++;
  state.attempts.set(key, entry);
  let done = false;
  return (success: boolean) => {
    if (done) return;
    done = true;
    state.inFlight--;
    if (success) state.attempts.delete(key);
  };
}
