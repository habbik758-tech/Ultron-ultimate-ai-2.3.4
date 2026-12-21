/**
 * Silent, server-synchronized monotonic clock for exact real-time date & time.
 * Uses NTP-style midpoint RTT estimation against `/api/time` and anchors ticks
 * to `performance.now()` so local device clock drift never causes 2-3s error.
 * Intentionally headless — exposes zero UI.
 */

const SYNC_INTERVAL_MS = 5 * 60_000;
const STALE_THRESHOLD_MS = 60_000;

let epochAnchor = Date.now();
let perfAnchor = typeof performance !== 'undefined' ? performance.now() : 0;
let lastSyncPerf = -Infinity;
let lastBestRttMs = Infinity;
let hasSyncedOnce = false;
let inflightSync: Promise<number> | null = null;
const syncListeners = new Set<() => void>();

/** Subscribe to server clock sync events. Returns an unsubscribe function. */
export function onLiveClockSync(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

/** Current exact timestamp in ms using the monotonic anchor synced to `/api/time`. */
export function getExactNowMs(): number {
  if (typeof performance === 'undefined') {
    return Date.now();
  }
  return Math.round(epochAnchor + (performance.now() - perfAnchor));
}

/** Current exact Date object synced to `/api/time`. */
export function getExactNow(): Date {
  return new Date(getExactNowMs());
}

/** Safely resolves the user's IANA local timezone (e.g. "Asia/Kolkata"). */
export function getClientTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && typeof tz === 'string' ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Whether at least one server clock sync has succeeded. */
export function isClockSynced(): boolean {
  return hasSyncedOnce;
}

/** Whether the last sync is fresh enough for exact-second replies. */
export function isClockFresh(maxAgeMs = STALE_THRESHOLD_MS): boolean {
  if (!hasSyncedOnce || typeof performance === 'undefined') return false;
  return performance.now() - lastSyncPerf <= maxAgeMs;
}

async function sampleServerTimeOnce(): Promise<{ serverEpochAtNow: number; rttMs: number } | null> {
  if (typeof fetch === 'undefined' || typeof performance === 'undefined') return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const t0 = performance.now();
    const res = await fetch('/api/time', {
      method: 'GET',
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    });
    const t1 = performance.now();
    if (!res.ok) return null;
    const data = (await res.json()) as { epochMs?: number };
    if (typeof data.epochMs !== 'number' || !Number.isFinite(data.epochMs)) return null;
    const rttMs = Math.max(0, t1 - t0);
    // Server timestamp corresponds to the midpoint of the round trip
    const serverEpochAtNow = data.epochMs + rttMs / 2;
    return { serverEpochAtNow, rttMs };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Synchronize the local monotonic anchor with `/api/time`.
 * Takes up to 2 samples and keeps the lowest-RTT reading to eliminate jitter.
 */
export async function syncLiveClock(samples = 2): Promise<number> {
  if (inflightSync) return inflightSync;
  inflightSync = (async () => {
    let best: { serverEpochAtNow: number; rttMs: number; perfAt: number } | null = null;
    const count = Math.max(1, Math.min(3, samples));

    for (let i = 0; i < count; i++) {
      const result = await sampleServerTimeOnce();
      if (result) {
        const perfAt = typeof performance !== 'undefined' ? performance.now() : 0;
        if (!best || result.rttMs < best.rttMs) {
          best = { ...result, perfAt };
        }
      }
    }

    if (best) {
      epochAnchor = best.serverEpochAtNow;
      perfAnchor = best.perfAt;
      lastSyncPerf = best.perfAt;
      lastBestRttMs = best.rttMs;
      hasSyncedOnce = true;
      for (const listener of syncListeners) {
        listener();
      }
    }

    inflightSync = null;
    return getExactNowMs();
  })();

  return inflightSync;
}

/** Returns the best observed round-trip latency in ms (for diagnostics/tests). */
export function getLastSyncRttMs(): number {
  return lastBestRttMs;
}

/**
 * Start silent background clock synchronization on app load, tab resume,
 * and every 5 minutes. Returns a cleanup function.
 */
export function startLiveClockSync(): () => void {
  if (typeof window === 'undefined') return () => {};

  void syncLiveClock(3);

  const intervalId = window.setInterval(() => {
    void syncLiveClock(2);
  }, SYNC_INTERVAL_MS);

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      void syncLiveClock(2);
    }
  };
  const handleFocus = () => {
    if (!isClockFresh(STALE_THRESHOLD_MS)) {
      void syncLiveClock(2);
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', handleFocus);

  return () => {
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
  };
}

/** Formats exact time without seconds (e.g. "10:13 AM"). */
export function formatExactTime(date: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: timeZone || getClientTimeZone(),
    }).format(date);
  } catch {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
}

/** Formats exact full calendar date (e.g. "Monday, December 21, 2026"). */
export function formatExactDate(date: Date, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: timeZone || getClientTimeZone(),
    }).format(date);
  } catch {
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  }
}

/** Formats combined exact live date and time down to the second. */
export function formatExactDateTime(date: Date, timeZone?: string): string {
  const tz = timeZone || getClientTimeZone();
  return `${formatExactDate(date, tz)}, ${formatExactTime(date, tz)}`;
}
