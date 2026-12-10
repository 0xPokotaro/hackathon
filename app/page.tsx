const layers = [
  {
    title: "受給資格の検証",
    body: "被害スコアを出す AI オラクルと模擬デジタル ID で、申請者が被災ゾーンに住んでいることを確認する。",
  },
  {
    title: "ルールどおりの自動給付",
    body: "XRPL Escrow で、検証済みのウォレットに RLUSD を払い出す。",
  },
  {
    title: "寄付者ごとの資金追跡",
    body: "寄付者ごとの条件(地域・対象者・期間・使い道)を守り、資金の流れを寄付者単位で追える。",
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
  { label: "ハッカソン(Luma)", href: "https://luma.com/l55q8bdw" },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <p className="text-sm text-zinc-500">
        XRPL Hackathon at Blockchain Kaigi 2026
      </p>
      <h1 className="mt-2 text-3xl font-bold">災害救援金 on XRPL</h1>
      <p className="mt-4 leading-7 text-zinc-700">
        災害救援金を、XRP Ledger
        上でルールどおりに配られ、期限があり、追跡できる支援に変える
        PoC。決済には RLUSD を使い、XRPL Testnet で動かす。
      </p>

      <h2 className="mt-12 text-xl font-semibold">4つのレイヤー</h2>
      <ol className="mt-4 space-y-4">
        {layers.map((layer, i) => (
          <li key={layer.title} className="rounded border border-zinc-200 p-4">
            <p className="font-medium">
              {i + 1}. {layer.title}
            </p>
            <p className="mt-1 text-sm leading-6 text-zinc-600">{layer.body}</p>
          </li>
        ))}
      </ol>

      <h2 className="mt-12 text-xl font-semibold">リンク</h2>
      <ul className="mt-4 list-disc space-y-1 pl-5">
        {links.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 underline"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>

      <p className="mt-12 text-xs text-zinc-400">
        XRPL Testnet のみを使用。ID は模擬データです。
      </p>
    </main>
  );
}
