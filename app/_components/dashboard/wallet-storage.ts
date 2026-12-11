import { AREAS } from "@/lib/disasters";
import { type DonorProgramId, isDonorProgram } from "@/lib/donor-programs";
import type { MockIdentity } from "@/lib/mock-identity";
import type { StoredWallet, WalletRole } from "./types";

/**
 * 生成したウォレットを localStorage に保存する小さなストア。
 * React からは useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot) で読む。
 * Testnet 専用のため seed も平文で保存している。
 */
const STORAGE_KEY = "xrpl-testnet-wallets";
const EMPTY: StoredWallet[] = [];
const ROLES: WalletRole[] = [
  "issuer",
  "donor",
  "beneficiary",
  "kyc",
  "municipality",
];

let cache: StoredWallet[] | null = null;
const listeners = new Set<() => void>();

function toIdentity(value: unknown): MockIdentity | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (
    typeof v.residentId === "string" &&
    typeof v.name === "string" &&
    typeof v.birthDate === "string" &&
    typeof v.address === "string" &&
    AREAS.includes(v.area as MockIdentity["area"])
  ) {
    return v as MockIdentity;
  }
  return undefined;
}

/** 保存形式の検証。役割が無い古いデータは寄付者として読む。 */
function toStoredWallet(value: unknown): StoredWallet | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.address !== "string" ||
    typeof v.seed !== "string" ||
    typeof v.createdAt !== "string"
  ) {
    return null;
  }
  const role = ROLES.includes(v.role as WalletRole)
    ? (v.role as WalletRole)
    : "donor";
  return {
    address: v.address,
    seed: v.seed,
    role,
    createdAt: v.createdAt,
    identity: toIdentity(v.identity),
    program: isDonorProgram(v.program) ? v.program : undefined,
  };
}

function read(): StoredWallet[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed
      .map(toStoredWallet)
      .filter((w): w is StoredWallet => w !== null);
  } catch {
    return EMPTY;
  }
}

function write(next: StoredWallet[]) {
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

export function getSnapshot(): StoredWallet[] {
  if (cache === null) cache = read();
  return cache;
}

export function getServerSnapshot(): StoredWallet[] {
  return EMPTY;
}

export function addWallet(wallet: StoredWallet) {
  const current = getSnapshot();
  if (current.some((w) => w.address === wallet.address)) return;
  write([wallet, ...current]);
}

export function updateWalletRole(address: string, role: WalletRole) {
  write(getSnapshot().map((w) => (w.address === address ? { ...w, role } : w)));
}

export function setProgram(address: string, program: DonorProgramId) {
  write(
    getSnapshot().map((w) => (w.address === address ? { ...w, program } : w)),
  );
}

export function setIdentity(address: string, identity: MockIdentity) {
  write(
    getSnapshot().map((w) => (w.address === address ? { ...w, identity } : w)),
  );
}

export function removeWallet(address: string) {
  write(getSnapshot().filter((w) => w.address !== address));
}
