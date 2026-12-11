/**
 * 災害ごとの最新の条件判定 ID を localStorage に保存する小さなストア。
 * 判定の中身は保存せず、表示や申請のたびにサーバー経由で判定元から読み直す。
 * React からは useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) で読む。
 */
const STORAGE_KEY = "weather-determinations";
const EMPTY: Record<string, string> = {};

let cache: Record<string, string> | null = null;
const listeners = new Set<() => void>();

function read(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return EMPTY;
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (e): e is [string, string] => typeof e[1] === "string",
      ),
    );
  } catch {
    return EMPTY;
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  // 別タブで変更されたら読み直す
  if (event.key !== STORAGE_KEY) return;
  cache = null;
  notify();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function getSnapshot(): Record<string, string> {
  if (cache === null) cache = read();
  return cache;
}

export function getServerSnapshot(): Record<string, string> {
  return EMPTY;
}

export function setDeterminationId(disasterId: string, id: string) {
  cache = { ...getSnapshot(), [disasterId]: id };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  notify();
}

export function clearDeterminationId(disasterId: string) {
  const { [disasterId]: _, ...rest } = getSnapshot();
  cache = rest;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  notify();
}
