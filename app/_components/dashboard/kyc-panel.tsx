"use client";

import {
  type CredentialInfo,
  isCredentialValid,
  KYC_CREDENTIAL,
  parseDisasterCredential,
} from "@/lib/credentials";
import { zoneSeverity } from "@/lib/damage-oracle";
import { DISASTERS, type Disaster, SEVERITY_LABELS } from "@/lib/disasters";
import { generateMockIdentity } from "@/lib/mock-identity";
import { applyForDisaster, issueKyc, revokeCredential } from "./actions";
import type { Perform } from "./dashboard";
import type { StoredWallet } from "./types";
import { Address, Badge, Panel, SmallButton } from "./ui";
import { setIdentity } from "./wallet-storage";
import { metDeterminationId, type WeatherOracle } from "./weather-panel";

/**
 * 受益者の本人確認(KYC)と、災害ごとの受給資格を管理する。
 * どちらも XRPL の Credential として発行し、チェーンには資格の種類・期限・ID のハッシュだけを載せる。
 */
export function KycPanel({
  wallets,
  credentials,
  kycIssuer,
  municipality,
  oracle,
  now,
  busy,
  perform,
}: {
  wallets: StoredWallet[];
  credentials: CredentialInfo[];
  kycIssuer: StoredWallet | null;
  municipality: StoredWallet | null;
  oracle: WeatherOracle;
  now: number;
  busy: string | null;
  perform: Perform;
}) {
  const beneficiaries = wallets.filter((w) => w.role === "beneficiary");

  return (
    <Panel
      title="受給資格(KYC・災害ごとの認定)"
      description={
        <>
          KYC
          機関が本人確認済みの資格を1回だけ発行し、すべての災害で使い回します。
          <br />
          災害ごとの受給資格は、自治体が住所のエリアを被害オラクルの判定と照合して発行します。チェーンに載るのは資格の種類・期限・ID
          のハッシュだけです。
        </>
      }
    >
      {beneficiaries.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-zinc-400">
          受益者のウォレットがありません。セットアップから作成できます。
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">受益者</th>
                <th className="px-4 py-2 font-medium">模擬 ID(合成データ)</th>
                <th className="px-4 py-2 font-medium">KYC</th>
                {DISASTERS.map((d) => (
                  <th key={d.id} className="px-4 py-2 font-medium">
                    {d.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {beneficiaries.map((w) => (
                <BeneficiaryRow
                  key={w.address}
                  wallet={w}
                  credentials={credentials.filter(
                    (c) => c.subject === w.address,
                  )}
                  kycIssuer={kycIssuer}
                  municipality={municipality}
                  oracle={oracle}
                  now={now}
                  busy={busy}
                  perform={perform}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function BeneficiaryRow({
  wallet,
  credentials,
  kycIssuer,
  municipality,
  oracle,
  now,
  busy,
  perform,
}: {
  wallet: StoredWallet;
  credentials: CredentialInfo[];
  kycIssuer: StoredWallet | null;
  municipality: StoredWallet | null;
  oracle: WeatherOracle;
  now: number;
  busy: string | null;
  perform: Perform;
}) {
  const identity = wallet.identity;
  const key = (name: string) => `${name}-${wallet.address}`;
  const kyc = kycIssuer
    ? credentials.find(
        (c) => c.issuer === kycIssuer.address && c.type === KYC_CREDENTIAL,
      )
    : undefined;
  const kycValid = kyc !== undefined && isCredentialValid(kyc, now);

  return (
    <tr className="align-middle">
      <td className="px-4 py-3 text-xs">
        <Address value={wallet.address} />
      </td>
      <td className="px-4 py-3 text-xs">
        {identity ? (
          <div className="leading-5">
            <p className="font-medium">
              {identity.name}{" "}
              <span className="font-normal text-zinc-400">
                {identity.residentId}
              </span>
            </p>
            <p className="text-zinc-500">
              {identity.address}(生年月日 {identity.birthDate})
            </p>
          </div>
        ) : (
          <SmallButton
            onClick={() => setIdentity(wallet.address, generateMockIdentity())}
          >
            模擬 ID を作成
          </SmallButton>
        )}
      </td>
      <td className="px-4 py-3 text-xs">
        {kycValid && kyc ? (
          <div className="flex items-center gap-2">
            <Badge tone="green">KYC 済み</Badge>
            <span className="text-zinc-400">
              {formatDate(kyc.expiration)}まで
            </span>
            {kycIssuer && (
              <SmallButton
                tone="danger"
                disabled={busy !== null}
                onClick={() =>
                  perform(key("revoke-kyc"), "KYC 資格の取り消し", () =>
                    revokeCredential({
                      issuerSeed: kycIssuer.seed,
                      subject: wallet.address,
                      type: KYC_CREDENTIAL,
                    }),
                  )
                }
              >
                {busy === key("revoke-kyc") ? "取消中…" : "取り消す"}
              </SmallButton>
            )}
          </div>
        ) : (
          <SmallButton
            tone="primary"
            disabled={busy !== null || !identity || !kycIssuer}
            onClick={() => {
              if (!identity || !kycIssuer) return;
              perform(key("kyc"), "KYC 資格の発行", () =>
                issueKyc({
                  kycSeed: kycIssuer.seed,
                  beneficiarySeed: wallet.seed,
                  identity,
                }),
              );
            }}
          >
            {busy === key("kyc")
              ? "発行中…"
              : kyc
                ? "KYC を再発行(期限切れ・未受け入れ)"
                : "KYC を発行"}
          </SmallButton>
        )}
      </td>
      {DISASTERS.map((d) => (
        <td key={d.id} className="px-4 py-3 text-xs">
          <DisasterCell
            disaster={d}
            wallet={wallet}
            credentials={credentials}
            kycIssuer={kycIssuer}
            kycValid={kycValid}
            municipality={municipality}
            oracle={oracle}
            now={now}
            busy={busy}
            perform={perform}
          />
        </td>
      ))}
    </tr>
  );
}

function DisasterCell({
  disaster,
  wallet,
  credentials,
  kycIssuer,
  kycValid,
  municipality,
  oracle,
  now,
  busy,
  perform,
}: {
  disaster: Disaster;
  wallet: StoredWallet;
  credentials: CredentialInfo[];
  kycIssuer: StoredWallet | null;
  kycValid: boolean;
  municipality: StoredWallet | null;
  oracle: WeatherOracle;
  now: number;
  busy: string | null;
  perform: Perform;
}) {
  const key = `apply-${disaster.id}-${wallet.address}`;
  const revokeKey = `revoke-${disaster.id}-${wallet.address}`;
  const held = municipality
    ? credentials.find(
        (c) =>
          c.issuer === municipality.address &&
          parseDisasterCredential(c.type)?.disasterId === disaster.id,
      )
    : undefined;

  if (held && isCredentialValid(held, now)) {
    const severity = parseDisasterCredential(held.type)?.severity;
    return (
      <div className="flex items-center gap-2">
        <Badge tone="green">
          認定 {severity ? SEVERITY_LABELS[severity] : ""}
        </Badge>
        {!kycValid && <span className="text-red-600">KYC 無効</span>}
        {municipality && (
          <SmallButton
            tone="danger"
            disabled={busy !== null}
            onClick={() =>
              perform(revokeKey, "受給資格の取り消し", () =>
                revokeCredential({
                  issuerSeed: municipality.seed,
                  subject: wallet.address,
                  type: held.type,
                }),
              )
            }
          >
            {busy === revokeKey ? "取消中…" : "取り消す"}
          </SmallButton>
        )}
      </div>
    );
  }

  const identity = wallet.identity;
  if (!identity) return <span className="text-zinc-400">ID 未作成</span>;
  const severity = zoneSeverity(disaster, identity.area);
  if (!severity) {
    return <Badge tone="zinc">対象外({identity.area})</Badge>;
  }
  // 気象条件のある災害は、条件判定が「条件を満たした」になるまで申請できない
  const determinationId = metDeterminationId(oracle, disaster);
  const waitingForWeather = disaster.weatherTrigger && !determinationId;

  return (
    <SmallButton
      disabled={
        busy !== null ||
        !kycValid ||
        !municipality ||
        !kycIssuer ||
        Boolean(waitingForWeather)
      }
      onClick={() => {
        if (!municipality || !kycIssuer) return;
        perform(key, `${disaster.name}への申請`, () =>
          applyForDisaster({
            municipalitySeed: municipality.seed,
            beneficiarySeed: wallet.seed,
            kycIssuer: kycIssuer.address,
            disasterId: disaster.id,
            identity,
            determinationId: determinationId ?? undefined,
          }),
        );
      }}
    >
      {busy === key
        ? "申請中…"
        : !kycValid
          ? "KYC が必要"
          : waitingForWeather
            ? "気温の判定待ち"
            : `${held ? "再申請する" : "申請する"}(${SEVERITY_LABELS[severity]})`}
    </SmallButton>
  );
}

function formatDate(ms: number | null) {
  if (ms === null) return "無期限";
  return new Date(ms).toLocaleDateString("ja-JP");
}
