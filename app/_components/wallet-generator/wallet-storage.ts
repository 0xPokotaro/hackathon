import type { GeneratedWallet } from "./actions";

/**
 * 生成したウォレットを localStorage に保存する小さなストア。
 * React からは useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) で読む。
 * Testnet 専用のため seed も平文で保存している。
 */
const STORAGE_KEY = "xrpl-testnet-wallets";
const EMPTY: GeneratedWallet[] = [];

let cache: GeneratedWallet[] | null = null;
const listeners = new Set<() => void>();

function isGeneratedWallet(value: unknown): value is GeneratedWallet {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.address === "string" &&
    typeof v.seed === "string" &&
    typeof v.balance === "number" &&
    typeof v.createdAt === "string"
  );
}

function read(): GeneratedWallet[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isGeneratedWallet) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function write(next: GeneratedWallet[]) {
  cache = next;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  // 別タブで変更されたら読み直す
  if (event.key !== STORAGE_KEY) return;
  cache = null;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function getSnapshot(): GeneratedWallet[] {
  if (cache === null) cache = read();
  return cache;
}

export function getServerSnapshot(): GeneratedWallet[] {
  return EMPTY;
}

export function addWallet(wallet: GeneratedWallet) {
  const current = getSnapshot();
  if (current.some((w) => w.address === wallet.address)) return;
  write([wallet, ...current]);
}

export function removeWallet(address: string) {
  write(getSnapshot().filter((w) => w.address !== address));
}
