"use client";

import { useState } from "react";
import {
  assessDisaster,
  MODERATE_MIN,
  SEVERE_MIN,
  severityFromScore,
} from "@/lib/damage-oracle";
import { DISASTERS, SEVERITY_LABELS, type Severity } from "@/lib/disasters";
import { Badge, Panel } from "./ui";

function SeverityBadge({ severity }: { severity: Severity | null }) {
  if (severity === "SEVERE") return <Badge tone="red">重度</Badge>;
  if (severity === "MODERATE") return <Badge tone="amber">中度</Badge>;
  return <Badge tone="zinc">対象外</Badge>;
}

/**
 * 被害オラクルの判定結果と根拠。ゾーンごとに、各データの観測値・正規化した値・
 * 補正後の信頼度(スコアへの寄与)を見せる。
 */
export function ZonePanel() {
  const [disasterId, setDisasterId] = useState(DISASTERS[0].id);
  const disaster = DISASTERS.find((d) => d.id === disasterId) ?? DISASTERS[0];
  const zones = assessDisaster(disaster);

  return (
    <Panel
      title="被害オラクル(ゾーンごとの被害スコア)"
      description={
        <>
          複数のデータ(合成データ)を 0〜1
          に正規化し、信頼度で重み付けして統合します。ほかのデータと食い違うデータは信頼度を下げて計算し直すので、
          <br />
          1つのデータだけが外れた値を示しても判定が引きずられません。スコア{" "}
          {SEVERE_MIN} 以上で重度、{MODERATE_MIN}{" "}
          以上で中度、それ未満は対象外です。自治体はこの判定で受給資格の被害区分を決めます。
        </>
      }
      action={
        <select
          value={disaster.id}
          onChange={(e) => setDisasterId(e.target.value)}
          className="rounded-md border border-zinc-300 px-2 py-2 text-sm"
        >
          {DISASTERS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      }
    >
      <div className="grid gap-4 p-5 lg:grid-cols-3">
        {zones.map((z) => {
          const naiveSeverity = severityFromScore(z.naiveScore);
          return (
            <div
              key={z.area}
              className="rounded-md border border-zinc-200 px-4 py-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{z.area}</p>
                <SeverityBadge severity={z.severity} />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {z.score}
                <span className="ml-1 text-xs font-normal text-zinc-500">
                  / 100
                </span>
              </p>
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-100">
                <div
                  className={`h-full ${
                    z.severity === "SEVERE"
                      ? "bg-red-500"
                      : z.severity === "MODERATE"
                        ? "bg-amber-500"
                        : "bg-zinc-400"
                  }`}
                  style={{ width: `${z.score}%` }}
                />
              </div>
              {naiveSeverity !== z.severity && (
                <p className="mt-2 text-xs text-amber-700">
                  信頼度の補正をしない平均なら {z.naiveScore}(
                  {naiveSeverity ? SEVERITY_LABELS[naiveSeverity] : "対象外"}
                  )。食い違うデータの信頼度を下げた結果、判定が変わりました。
                </p>
              )}
              <table className="mt-3 w-full text-xs">
                <thead className="text-zinc-400">
                  <tr>
                    <th className="pb-1 text-left font-medium">データ</th>
                    <th className="pb-1 text-right font-medium">観測値</th>
                    <th className="pb-1 text-right font-medium">被害度</th>
                    <th className="pb-1 text-right font-medium">寄与</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {z.contributions.map((c) => (
                    <tr
                      key={c.signal.id}
                      title={`${c.signal.source}。${c.signal.low}${c.signal.unit} で 0、${c.signal.high}${c.signal.unit} で 1。事前の信頼度 ${c.signal.prior}`}
                      className={c.share < 0.05 ? "text-zinc-400" : undefined}
                    >
                      <td className="py-1 pr-2">{c.signal.label}</td>
                      <td className="py-1 text-right tabular-nums">
                        {c.value}
                        <span className="ml-0.5 text-zinc-400">
                          {c.signal.unit}
                        </span>
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {c.normalized.toFixed(2)}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {Math.round(c.share * 100)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
      <p className="border-t border-zinc-200 px-5 py-3 text-xs text-zinc-500">
        データの出どころ:{" "}
        {disaster.signals
          .map((s) => `${s.label}(${s.source}、事前の信頼度 ${s.prior})`)
          .join(" / ")}
        。すべて合成データです。
        {disaster.weatherTrigger &&
          " 熱波は、このゾーン判定に加えて、Weather Data Market の気温の条件判定が「条件を満たした」になるまで受給資格を発行しません。"}
      </p>
    </Panel>
  );
}
