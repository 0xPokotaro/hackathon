import Link from "next/link";
import { zoneSeverity } from "@/lib/damage-oracle";
import { AREAS, DISASTERS, SEVERITY_LABELS } from "@/lib/disasters";
import { Dashboard } from "./_components/dashboard/dashboard";
import { FlowDiagram } from "./_components/flow-diagram";

const layers = [
  {
    title: "受給資格の検証",
    body: "複数のデータを信頼度で重み付けして統合し、ゾーンごとに被害スコアと被害区分を出すオラクルと、模擬デジタル ID で、申請者が被災ゾーンに住んでいることを確認する。",
  },
  {
    title: "ルールどおりの自動給付",
    body: "XRPL Escrow で、検証済みのウォレットに RLUSD を払い出す。給付額は基本額 × 被害区分 + 繰り返し被災の上乗せで決め、世帯ごとの上限を超えない。",
  },
  {
    title: "寄付者ごとの資金追跡",
    body: "国・県・NGO がそれぞれ独自の給付ルールで同じ世帯に重ねて配分する。ルールと根拠は Escrow の Memo に残り、資金の流れを寄付者単位で追える。",
  },
  {
    title: "期限切れと返還",
    body: "受け取られなかったエスクローの資金は、期限が来たらプールか元の寄付者に戻る。",
  },
];

const links = [
  { label: "XRPL ドキュメント", href: "https://xrpl.org" },
  {
    label: "Testnet フォーセット",
    href: "https://xrpl.org/resources/dev-tools/xrp-faucets",
  },
  { label: "Testnet エクスプローラ", href: "https://testnet.xrpl.org" },
  { label: "ハッカソン(Luma)", href: "https://luma.com/l55q8bdw" },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div>
            <p className="text-xs text-zinc-500">
              XRPL Hackathon at Blockchain Kaigi 2026
            </p>
            <h1 className="text-lg font-bold">災害救援金 on XRPL</h1>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/briefing"
              className="text-xs text-blue-600 hover:underline"
            >
              キックオフ資料の要点
            </Link>
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              <span className="size-2 rounded-full bg-amber-500" />
              Testnet
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-6 py-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <FlowDiagram />
          <Dashboard />
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold">災害と被災エリア(架空)</h2>
            <p className="mt-2 text-xs leading-5 text-zinc-500">
              被害オラクルが合成データから判定した結果。自治体はこの判定と住所を照合して受給資格を発行する。
            </p>
            <table className="mt-3 w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="py-1 font-medium">災害</th>
                  {AREAS.map((a) => (
                    <th key={a} className="py-1 font-medium">
                      {a}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {DISASTERS.map((d) => (
                  <tr key={d.id}>
                    <td className="py-1.5 pr-2">
                      {d.name.replace("架空市 ", "")}
                    </td>
                    {AREAS.map((a) => {
                      const severity = zoneSeverity(d, a);
                      return (
                        <td
                          key={a}
                          className={
                            severity === "SEVERE"
                              ? "text-red-600"
                              : severity === "MODERATE"
                                ? "text-amber-700"
                                : "text-zinc-400"
                          }
                        >
                          {severity ? SEVERITY_LABELS[severity] : "対象外"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold">プロジェクト概要</h2>
            <p className="mt-2 text-xs leading-5 text-zinc-600">
              災害救援金を、XRP Ledger
              上でルールどおりに配られ、期限があり、追跡できる支援に変える
              PoC。決済には RLUSD を使う。
            </p>
            <ol className="mt-4 space-y-3">
              {layers.map((layer, i) => (
                <li key={layer.title} className="flex gap-3">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-600">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-xs font-medium">{layer.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-zinc-500">
                      {layer.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <h2 className="text-sm font-semibold">リンク</h2>
            <ul className="mt-3 space-y-2">
              {links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline"
                  >
                    {link.label} ↗
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <p className="text-xs text-zinc-400">
            XRPL Testnet のみを使用。ID は模擬データです。
          </p>
        </aside>
      </main>
    </div>
  );
}
