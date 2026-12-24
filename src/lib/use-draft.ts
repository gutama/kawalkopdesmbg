'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const KEY_PREFIX = 'kawalkopdes:draft:';

/** Message shown when a Server Action cannot be reached. */
export const CONNECTION_LOST_MESSAGE =
  'Sinyal terputus, data belum terkirim. Isian Anda masih tersimpan, yuk coba lagi saat sinyal kembali.';

/** Used when the browser blocks storage, e.g. in private mode. */
const memoryFallback = new Map<string, string>();
const listeners = new Set<() => void>();

/**
 * `device` drafts survive closing the browser. `tab` drafts are dropped with
 * the tab; use them for sensitive input on phones that may be shared.
 */
export type DraftLifetime = 'device' | 'tab';

function getStorage(lifetime: DraftLifetime): Storage {
  return lifetime === 'device' ? window.localStorage : window.sessionStorage;
}

function readDraft(key: string, lifetime: DraftLifetime): string | null {
  try {
    return getStorage(lifetime).getItem(key) ?? memoryFallback.get(key) ?? null;
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function writeDraft(key: string, lifetime: DraftLifetime, value: string | null): void {
  memoryFallback.delete(key);
  try {
    if (value === null) {
      getStorage(lifetime).removeItem(key);
    } else {
      getStorage(lifetime).setItem(key, value);
    }
  } catch {
    if (value !== null) {
      memoryFallback.set(key, value);
    }
  }
  listeners.forEach((notify) => notify());
}

function parseDraft<T extends object>(raw: string | null, initial: T): T {
  if (raw === null) {
    return initial;
  }
  try {
    return { ...initial, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return initial;
  }
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/**
 * Form state that is saved on the phone as the user types, so a reload or a
 * dropped connection never loses input. `initial` must be stable across renders.
 */
export function useDraft<T extends object>(
  name: string,
  initial: T,
  lifetime: DraftLifetime = 'device',
): readonly [T, (changes: Partial<T>) => void, () => void] {
  const key = KEY_PREFIX + name;
  const raw = useSyncExternalStore(
    subscribe,
    () => readDraft(key, lifetime),
    () => null,
  );
  const value = useMemo(() => parseDraft(raw, initial), [raw, initial]);

  const update = useCallback(
    (changes: Partial<T>) => {
      const current = parseDraft(readDraft(key, lifetime), initial);
      writeDraft(key, lifetime, JSON.stringify({ ...current, ...changes }));
    },
    [key, lifetime, initial],
  );
  const clear = useCallback(() => writeDraft(key, lifetime, null), [key, lifetime]);

  return [value, update, clear];
}
