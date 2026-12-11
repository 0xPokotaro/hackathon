/**
 * KYC と災害ごとの受給資格を XRPL の Credential で表す。
 *
 * - KYC 機関が発行する `KYC_VERIFIED`: 本人確認済み。すべての災害で使い回す。
 * - 自治体が発行する `DISASTER:<災害ID>:<被害区分>`: その災害の被災者。
 *
 * 給付には、両方が「受け入れ済み・期限内」で、それぞれ正しい発行者から出ていることを求める。
 * この判定はクライアントとサーバーの両方で使うので、ここは純粋な関数だけにする。
 */
import type { Severity } from "./disasters";

export const KYC_CREDENTIAL = "KYC_VERIFIED";
export const KYC_VALID_DAYS = 365;

export function disasterCredential(disasterId: string, severity: Severity) {
  return `DISASTER:${disasterId}:${severity}`;
}

export function parseDisasterCredential(
  type: string,
): { disasterId: string; severity: Severity } | null {
  const m = /^DISASTER:([^:]+):(SEVERE|MODERATE)$/.exec(type);
  return m ? { disasterId: m[1], severity: m[2] as Severity } : null;
}

/** チェーンから読んだ Credential(CredentialType は文字列に戻したもの) */
export type CredentialInfo = {
  subject: string;
  issuer: string;
  type: string;
  accepted: boolean;
  /** UNIX ミリ秒。無期限なら null */
  expiration: number | null;
  uri: string | null;
};

export function isCredentialValid(c: CredentialInfo, now: number) {
  return c.accepted && (c.expiration === null || c.expiration > now);
}

export type Eligibility =
  | { ok: true; severity: Severity }
  | { ok: false; reason: string };

/** 指定の災害で給付を受けられるかを判定する。 */
export function checkEligibility(input: {
  credentials: CredentialInfo[];
  subject: string;
  kycIssuer: string | null;
  municipality: string | null;
  disasterId: string;
  now: number;
}): Eligibility {
  const { credentials, subject, kycIssuer, municipality, disasterId, now } =
    input;
  if (!kycIssuer || !municipality) {
    return { ok: false, reason: "KYC 機関と自治体のウォレットが必要です。" };
  }
  const mine = credentials.filter((c) => c.subject === subject);
  const kyc = mine.find(
    (c) => c.issuer === kycIssuer && c.type === KYC_CREDENTIAL,
  );
  if (!kyc) return { ok: false, reason: "KYC 資格がありません。" };
  if (!isCredentialValid(kyc, now)) {
    return { ok: false, reason: "KYC 資格が未受け入れか期限切れです。" };
  }
  for (const c of mine) {
    const parsed = parseDisasterCredential(c.type);
    if (
      c.issuer === municipality &&
      parsed?.disasterId === disasterId &&
      isCredentialValid(c, now)
    ) {
      return { ok: true, severity: parsed.severity };
    }
  }
  return { ok: false, reason: "この災害の受給資格がありません。" };
}
