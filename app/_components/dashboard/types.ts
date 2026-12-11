import type { CredentialInfo } from "@/lib/credentials";
import type { Severity } from "@/lib/disasters";
import type { DonorProgramId } from "@/lib/donor-programs";
import type { MockIdentity } from "@/lib/mock-identity";

export type WalletRole =
  | "issuer"
  | "donor"
  | "beneficiary"
  | "kyc"
  | "municipality";

export const ROLE_LABELS: Record<WalletRole, string> = {
  issuer: "発行者",
  donor: "寄付者",
  beneficiary: "受益者",
  kyc: "KYC 機関",
  municipality: "自治体",
};

/** ブラウザに保存するウォレット。Testnet 専用なので seed も平文で持つ。 */
export type StoredWallet = {
  address: string;
  seed: string;
  role: WalletRole;
  createdAt: string;
  /** 受益者の模擬 ID(合成データ)。ブラウザにだけ保存し、チェーンには載せない。 */
  identity?: MockIdentity;
  /** 寄付者の種類(国・県・NGO)。Escrow を作るときに Memo へ記録する */
  program?: DonorProgramId;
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

/** Escrow の作成時に給付額のルールで決めた根拠(EscrowCreate の Memo に記録)。 */
export type PayoutBasis = {
  severity: Severity;
  /** 繰り返し被災した世帯として上乗せしたか */
  repeat: boolean;
  /** その世帯がその災害で、この種類の寄付者から受け取れる額(上限適用後) */
  entitlement: number;
};

/** オンチェーンの取引履歴から組み立てた Escrow 1件分。 */
export type EscrowRecord = {
  owner: string;
  sequence: number;
  destination: string;
  value: string;
  currency: string;
  /** トークンの発行者。XRP なら null */
  tokenIssuer: string | null;
  /** EscrowCreate の Memo に記録した給付条件(災害 ID と、寄付者が信頼する発行者) */
  disasterId: string | null;
  /** 寄付者の種類。種類の記録が無い Escrow では null(国として扱う) */
  program: DonorProgramId | null;
  kycIssuer: string | null;
  municipality: string | null;
  /** 給付額の根拠。ルールエンジン導入前の Escrow では null */
  payout: PayoutBasis | null;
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
  credentials: CredentialInfo[];
};
