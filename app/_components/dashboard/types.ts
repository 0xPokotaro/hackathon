export type WalletRole = "issuer" | "donor" | "beneficiary";

export const ROLE_LABELS: Record<WalletRole, string> = {
  issuer: "発行者",
  donor: "寄付者",
  beneficiary: "受益者",
};

/** ブラウザに保存するウォレット。Testnet 専用なので seed も平文で持つ。 */
export type StoredWallet = {
  address: string;
  seed: string;
  role: WalletRole;
  createdAt: string;
};

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** チェーンから読んだアカウントの状態。 */
export type AccountState = {
  address: string;
  exists: boolean;
  xrp: string;
  /** トークン残高。トラストラインが無ければ null。 */
  token: string | null;
  /** 発行者としてトークンの Escrow を許可しているか。 */
  allowTrustLineLocking: boolean;
};

export type EscrowOutcome = "active" | "finished" | "cancelled";

/** オンチェーンの取引履歴から組み立てた Escrow 1件分。 */
export type EscrowRecord = {
  owner: string;
  sequence: number;
  destination: string;
  value: string;
  currency: string;
  /** UNIX ミリ秒 */
  finishAfter: number | null;
  cancelAfter: number | null;
  createdAt: string;
  createHash: string;
  outcome: EscrowOutcome;
  closedAt: string | null;
  closeHash: string | null;
};

export type DashboardData = {
  accounts: AccountState[];
  escrows: EscrowRecord[];
};
