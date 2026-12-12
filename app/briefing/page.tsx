import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "キックオフ資料の要点 | 災害救援金 on XRPL",
  description:
    "XRPL Hackathon at Blockchain Kaigi 2026 のキックオフで配られた3つの資料の要点を、日本語でまとめたもの",
};

type Deck = {
  id: string;
  title: string;
  speaker: string;
  file: string;
  summary: string;
};

const decks: Deck[] = [
  {
    id: "opening",
    title: "オープニングと課題説明",
    speaker: "Rafik Hadfi(京都大学)",
    file: "1_Rafik - BCK26 Hackathon Opening.pdf",
    summary: "課題の背景、作るもの、審査の観点、提出方法",
  },
  {
    id: "primer",
    title: "XRPL 技術入門",
    speaker: "Divgun Sethi(XRP Asia)",
    file: "2_Divgun - XRPL Tech Primer.pdf",
    summary: "XRPL の組み込み機能、Escrow の仕組み、Testnet の RLUSD",
  },
  {
    id: "ecosystem",
    title: "APAC の XRP Ledger エコシステム",
    speaker: "Sabrina Tachdjian(XRP Asia)",
    file: "3_Sabrina - XRP Ledger Ecosystem.pdf",
    summary: "XRP Asia の支援プログラム、XRPL の規模、日本のコミュニティ",
  },
];

function Section({
  id,
  index,
  deck,
  children,
}: {
  id: string;
  index: number;
  deck: Deck;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-6 rounded-lg border border-zinc-200 bg-white"
    >
      <div className="border-b border-zinc-200 px-6 py-5">
        <p className="text-xs font-medium text-zinc-500">資料 {index}</p>
        <h2 className="mt-1 text-lg font-bold">{deck.title}</h2>
        <p className="mt-1 text-xs text-zinc-500">
          {deck.speaker} ・ 原本:{deck.file}
        </p>
      </div>
      <div className="space-y-8 px-6 py-6">{children}</div>
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="mt-3 text-sm leading-6 text-zinc-700">{children}</div>
    </div>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, i) => (
        // 静的な一覧なので順番をキーにしてよい
        // biome-ignore lint/suspicious/noArrayIndexKey: static list
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function Cards({ items }: { items: { title: string; body: ReactNode }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.title}
          className="rounded-md border border-zinc-200 bg-zinc-50 p-4"
        >
          <p className="text-sm font-medium">{item.title}</p>
          <p className="mt-1 text-xs leading-5 text-zinc-600">{item.body}</p>
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-zinc-200 text-zinc-500">
          <tr>
            {head.map((h) => (
              <th key={h} className="py-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static table
            <tr key={i}>
              {row.map((cell, j) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: static table
                <td key={j} className="py-2 pr-4 align-top leading-5">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
      {children}
    </p>
  );
}

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-600 hover:underline"
    >
      {children}
    </a>
  );
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs">
      {children}
    </code>
  );
}

export default function BriefingPage() {
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div>
            <p className="text-xs text-zinc-500">
              XRPL Hackathon at Blockchain Kaigi 2026
            </p>
            <h1 className="text-lg font-bold">キックオフ資料の要点</h1>
          </div>
          <Link href="/" className="text-xs text-blue-600 hover:underline">
            ← ダッシュボードに戻る
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <p className="text-xs leading-5 text-zinc-500">
          12/9
          のキックオフで共有された3つの資料の要点を、日本語でまとめたものです。全文の翻訳ではありません。正確な内容は各登壇者の原本を確認してください。
        </p>

        <nav className="grid gap-3 sm:grid-cols-3">
          {decks.map((deck, i) => (
            <a
              key={deck.id}
              href={`#${deck.id}`}
              className="rounded-lg border border-zinc-200 bg-white p-4 hover:border-zinc-400"
            >
              <p className="text-xs text-zinc-500">資料 {i + 1}</p>
              <p className="mt-1 text-sm font-semibold">{deck.title}</p>
              <p className="mt-1 text-xs leading-5 text-zinc-500">
                {deck.summary}
              </p>
            </a>
          ))}
        </nav>

        {/* 資料1: オープニング */}
        <Section id="opening" index={1} deck={decks[0]}>
          <Block title="課題">
            <p>
              災害救援金を、XRPL 上で RLUSD
              で決済され、ルールで動き、期限があり、後から検証できる支援に変える。配る先は
              AI の被害オラクルと ID 確認で決める。目指す状態は3つ。
            </p>
            <div className="mt-3">
              <Cards
                items={[
                  {
                    title: "数か月ではなく数分",
                    body: "確認済みの被災者に、災害の直後に届く",
                  },
                  {
                    title: "すべて追える",
                    body: "寄付者から受け取った人まで、1円単位でたどれる",
                  },
                  {
                    title: "使われない資金は戻る",
                    body: "受け取られなかった分は、期限が来たらプールに戻る",
                  },
                ]}
              />
            </div>
          </Block>

          <Block title="今の災害支援がうまくいかない4つの理由">
            <Cards
              items={[
                {
                  title: "遅い",
                  body: "被害の評価、申請、承認が手作業で順番に進むので、大きな支援ほど緊急時を過ぎてから届く",
                },
                {
                  title: "対象の特定と漏れ",
                  body: "事前に本人確認しないと不正に流れ、確認しすぎると誰にも届かない",
                },
                {
                  title: "寄付者から見えない",
                  body: "資金がまとめて管理されるので、寄付者は自分のお金の行き先を示せない",
                },
                {
                  title: "資金が眠る",
                  body: "受け取られなかった配分が、必要がなくなったあとも固定されたままになる",
                },
              ]}
            />
          </Block>

          <Block title="過去の事例と、PoC で示すこと">
            <Table
              head={["事例", "何が起きたか", "PoC で示すこと"]}
              rows={[
                [
                  "能登半島地震(2024)",
                  "約3万棟が全壊・半壊し、被災者の記録がはっきりしなかった",
                  "紙の申請ではなく、被災者データベースとの照合で受給資格を決める",
                ],
                [
                  "ドイツ・アール渓谷の洪水(2021)",
                  "300億ユーロの基金のうち、5年後に配分されたのは約5分の1",
                  "すぐ出す少額と、時間のかかる高額を同じ仕組みで扱う",
                ],
                [
                  "米国ハリケーン・カトリーナとリタ(2005)",
                  "約10億ドル(約16%)が不適切または不正の疑いのある支払い",
                  "支払い前に検証し、すべての給付に改ざんできない理由を残す",
                ],
                [
                  "欧州の熱波(2022)",
                  "多くの国に熱波対策があっても、暑さによる死者は 61,672 人",
                  "支援が必要な人が事前にわかっている集団に、少額・短期限の支援を配り、期限で確実に失効させる",
                ],
              ]}
            />
          </Block>

          <Block title="AI 被害オラクルの流れ">
            <Table
              head={["段階", "内容"]}
              rows={[
                [
                  "入力",
                  "浸水範囲、揺れの強さ、地表面の温度、センサーと気象、位置情報付きの報告など",
                ],
                [
                  "AI による統合",
                  "複数のデータを組み合わせ、それぞれをどれだけ信頼するかを重み付けする",
                ],
                [
                  "出力",
                  "ゾーンごとのスコア。被災ゾーンを決め、給付額を左右する被害区分を付ける",
                ],
                [
                  "本人確認",
                  "模擬 ID で、申請者が被災ゾーンに住んでいることを、お金が動く前に確認する",
                ],
              ]}
            />
            <div className="mt-3">
              <Bullets
                items={[
                  "データは公開されている評価、計算済みのデータ、合成データ、気象データ、災害データなどでよい",
                  "データの出どころとスコアの出し方を文書にしておく。審査で「なぜそのゾーンが対象になったか」を聞かれる",
                ]}
              />
            </div>
          </Block>

          <Block title="作るもの(構成要素の例)">
            <Table
              head={["レイヤー", "内容", "使う XRPL の機能"]}
              rows={[
                [
                  "受給資格の検証",
                  "被害スコアと本人確認で、被災ゾーンの住民にだけ届ける",
                  "Credentials、DID",
                ],
                [
                  "ルールどおりの給付",
                  "基本額、世帯ごとの上限、被害区分、繰り返し被災の上乗せに従って RLUSD を出す",
                  "Escrow、RLUSD での決済",
                ],
                [
                  "複数の寄付者",
                  "国・県・NGO の資金を、それぞれのルールと記録を保ったまま同じ人に重ねる",
                  "寄付者ごとに別の Escrow、Memo",
                ],
                [
                  "期限切れと返還",
                  "すべての配分に期限があり、受け取られなければプールか寄付者に戻る",
                  <>
                    <Code>CancelAfter</Code> と <Code>EscrowCancel</Code>
                  </>,
                ],
              ]}
            />
            <div className="mt-3">
              <Bullets
                items={[
                  "4つすべてを作る。1つを深く作り込んでも、欠けているレイヤーの埋め合わせにはならない",
                  "対象外:本物の KYC や個人情報、実際の行政 ID システム、メインネットの RLUSD",
                ]}
              />
            </div>
          </Block>

          <Block title="デモの例とトラック">
            <p>1つの災害を、最初から最後まで実際に動かして見せる。</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>AI オラクルが被災ゾーンを判定する</li>
              <li>模擬 ID で住民を確認する</li>
              <li>エスクローの RLUSD が住民のウォレットに届く</li>
              <li>NGO の支援が、独自のルールで上乗せされる</li>
              <li>受け取られなかった配分が期限切れになり、戻る</li>
              <li>寄付者向けのダッシュボードで、流れ全体を見せる</li>
            </ol>
            <p className="mt-4">トラックは次から選ぶか、自分で提案する。</p>
            <div className="mt-2">
              <Cards
                items={[
                  {
                    title: "都市型地震(能登型)",
                    body: "揺れに基づくゾーンのスコア、高齢者やオフラインの申請者、繰り返し被災した世帯への上乗せ",
                  },
                  {
                    title: "河川の洪水(アール型)",
                    body: "すぐ出す少額と時間のかかる高額を同じ仕組みで。行政の3つの階層",
                  },
                  {
                    title: "沿岸の暴風雨(メキシコ湾型)",
                    body: "不正が多い中での大量の給付。重なった2つの災害をまたぐ二重申請の検出",
                  },
                  {
                    title: "熱波(地中海型)",
                    body: "事前にわかっている弱い立場の集団、少額の給付、数日単位の期限、大規模な返還",
                  },
                ]}
              />
            </div>
          </Block>

          <Block title="賞と審査の観点">
            <p>
              賞金は合計 $5,000(1位 $2,500、2位 $1,500、3位 $1,000)。提供は
              Ripple Impact の UBRI。
            </p>
            <div className="mt-3">
              <Bullets
                items={[
                  "デモに4つのレイヤーがすべてあり、期限切れと返還を1回は実際に見せている",
                  "オフチェーンの処理への依存が少ない",
                  "動かしやすい。VM やコンテナでビルドできると特に評価される",
                  "XRPL を使う理由を一文で言える。データベースで代わりがきく作りではない",
                ]}
              />
            </div>
          </Block>

          <Block title="提出方法">
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                GitHub
                リポジトリを共有する。1チーム1リンクで、審査はリポジトリの中身だけで行われる
              </li>
              <li>
                デモ動画をリポジトリに入れる。3〜5分で、4つのレイヤーと期限切れ・返還の実演を含め、ファイルは
                100MB 未満にする
              </li>
              <li>
                README
                と短い文書を入れる。動かし方、前提条件、脅威モデル、実運用に必要なことを書く
              </li>
            </ol>
            <div className="mt-3">
              <Note>
                締切は 12/11 23:59(日本時間)。リポジトリのリンクはメールで送る。
              </Note>
            </div>
            <p className="mt-3">
              期間中の相談先:Rafik Hadfi(京都大学)、Sabrina Tachdjian(XRP
              Asia)、Divgun(XRP Asia)、Wellbian Labs(K-Weather)。
            </p>
          </Block>
        </Section>

        {/* 資料2: XRPL 技術入門 */}
        <Section id="primer" index={2} deck={decks[1]}>
          <Block title="XRP Ledger とは">
            <Cards
              items={[
                { title: "2012年から稼働", body: "公開のレイヤー1" },
                { title: "3〜5秒で確定", body: "分単位ではなく秒単位" },
                {
                  title: "手数料は1セント未満",
                  body: "Testnet では現在 10 drops",
                },
                { title: "確定は最終", body: "フォークもマイニングもない" },
              ]}
            />
            <div className="mt-3">
              <Bullets
                items={[
                  "取引は数秒で確定するか失効するかのどちらかで、保留のまま残らない",
                  "送金、トークン、エスクローがプロトコルに組み込まれている。自分でコントラクトをデプロイせず、機能を呼び出すだけで使える",
                ]}
              />
            </div>
          </Block>

          <Block title="組み込みの機能">
            <Table
              head={["機能", "できること"]}
              rows={[
                ["Payments", "XRP や任意のトークンを送る。数秒で確定"],
                [
                  "トークンとトラストライン",
                  "トークンを発行する、または RLUSD などのトークンを持つ",
                ],
                ["Escrow", "時刻か条件を満たすまで資金をロックする"],
                ["Credentials と DID", "台帳上に記録される本人確認情報"],
              ]}
            />
            <p className="mt-2 text-xs text-zinc-500">
              ほかに DEX、AMM、NFT、Memo、マルチシグも組み込まれている。
            </p>
          </Block>

          <Block title="作り始める前に知っておくこと">
            <Bullets
              items={[
                "アカウントはアドレスと鍵ペアの組",
                "準備金として、アカウントごとに 1 XRP、台帳上のオブジェクトごとに 0.2 XRP が必要",
                "シードをリポジトリに入れない",
                "開発は Testnet。最新の機能を試すなら Devnet。テスト用の XRP は無料で、価値はない",
                "台帳の時刻は 1970年ではなく 2000年1月1日から数える",
              ]}
            />
          </Block>

          <Block title="Escrow の仕組み">
            <Table
              head={["トランザクション", "内容"]}
              rows={[
                [
                  <Code key="c">EscrowCreate</Code>,
                  <>
                    送り手が、1つの受け取り先のために資金をロックする。指定するのは受け取り先(
                    <Code>Destination</Code>)、受け取れる最も早い時刻(
                    <Code>FinishAfter</Code>)、任意の暗号条件(
                    <Code>Condition</Code>)、期限(<Code>CancelAfter</Code>)
                  </>,
                ],
                [
                  <Code key="f">EscrowFinish</Code>,
                  "受け取り先に資金を渡す。FinishAfter 以降に実行でき、Condition を付けた場合はそれを解く値が必要",
                ],
                [
                  <Code key="x">EscrowCancel</Code>,
                  "送り手に資金を戻す。CancelAfter 以降に実行でき、どのアカウントからでも送れる",
                ],
              ]}
            />
            <div className="mt-3">
              <Note>
                期限が切れたエスクローは自動では戻らない。誰かが EscrowCancel
                を送るまで、資金はロックされたまま。
              </Note>
            </div>
          </Block>

          <Block title="Testnet で RLUSD を使う">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Testnet の RLUSD 発行者にトラストラインを張る</li>
              <li>
                <Ext href="https://tryrlusd.com">tryrlusd.com</Ext> でテスト用の
                RLUSD をもらう
              </li>
              <li>通常の Payment で送る</li>
            </ol>
            <p className="mt-3">
              Testnet の発行者:
              <Code>rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG</Code>
            </p>
            <div className="mt-3">
              <Note>
                トークンをエスクローに入れられるのは、発行者が Allow Trust Line
                Locking を有効にしている場合だけ。
              </Note>
            </div>
          </Block>

          <Block title="AI スターターキット">
            <Bullets
              items={[
                "スキルファイル:コーディングエージェントに XRPL のトランザクションとよく使うパターンを教える",
                "MCP ドキュメントサーバー:Claude Code や Cursor などから XRPL のドキュメントを参照できる",
                "チュートリアル:Testnet で送金を確定させるまでの手順",
              ]}
            />
            <p className="mt-2">
              入手先:
              <Ext href="https://xrpl.org/resources/dev-tools/ai-tools">
                xrpl.org/resources/dev-tools/ai-tools
              </Ext>
              。コードはエージェントが書いても、鍵の管理は自分の責任。Testnet
              のシードだけを使う。
            </p>
          </Block>

          <Block title="エージェントの支払い:XRPL 上の x402(t54)">
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                エージェントやアプリが、リクエストごとに課金される API を呼ぶ
              </li>
              <li>サーバーが 402 で、価格、支払い先、請求 ID を返す</li>
              <li>
                クライアントが XRP か RLUSD の Payment に署名し、t54
                が検証して送信する
              </li>
              <li>支払いが台帳で確定したら、サーバーがデータを返す(200)</li>
            </ol>
            <p className="mt-3">
              Testnet の仲介役(facilitator):
              <Code>xrpl-facilitator-testnet.t54.ai</Code>
              。署名するのは支払う側で、t54 は鍵を持たない。ドキュメント:
              <Ext href="https://xrpl-x402.t54.ai">xrpl-x402.t54.ai</Ext>
            </p>
          </Block>

          <Block title="参考リソース">
            <Table
              head={["種類", "リンク"]}
              rows={[
                [
                  "ハッカソンの資料",
                  <Ext key="d" href="https://xrpasia.org/bck26-hackathon">
                    xrpasia.org/bck26-hackathon
                  </Ext>,
                ],
                [
                  "フォーセット",
                  <Ext
                    key="f"
                    href="https://xrpl.org/resources/dev-tools/xrp-faucets"
                  >
                    xrpl.org/resources/dev-tools/xrp-faucets
                  </Ext>,
                ],
                [
                  "AI ツール",
                  <Ext
                    key="a"
                    href="https://xrpl.org/resources/dev-tools/ai-tools"
                  >
                    xrpl.org/resources/dev-tools/ai-tools
                  </Ext>,
                ],
                [
                  "学習",
                  <Ext key="l" href="https://learn.xrpl.org">
                    learn.xrpl.org
                  </Ext>,
                ],
                [
                  "エクスプローラ",
                  <Ext key="e" href="https://testnet.xrpl.org">
                    testnet.xrpl.org
                  </Ext>,
                ],
                ["質問", "XRPL Developer Discord"],
              ]}
            />
          </Block>
        </Section>

        {/* 資料3: エコシステム */}
        <Section id="ecosystem" index={3} deck={decks[2]}>
          <Block title="XRP Asia の今後のプログラム">
            <Cards
              items={[
                {
                  title: "開発者教育",
                  body: "XRPL を学んで認定を取る。オンラインで自分のペースで受けられ、技術・非技術の2コース。2027年第1四半期に開始",
                },
                {
                  title: "ハッカソン",
                  body: "オンラインで年2回、2027年第2四半期から。世界中から参加でき、メンターの支援と賞金がある",
                },
                {
                  title: "スタートアップ支援",
                  body: "XRPL で事業を作るスタートアップの市場開拓を支援。助成金・初期投資・インキュベーションへの橋渡し、インフラ企業やパートナーの紹介、イベントや SNS での露出",
                },
              ]}
            />
          </Block>

          <Block title="XRP Ledger の規模">
            <p>
              2012年から価値のトークン化と移転に使われてきた。600
              以上のノード、100 以上のバリデータ、1,750
              以上のアプリと取引所、800 万以上のアカウント、50
              億件以上の取引がある。完全希薄化後の時価は約 1,000
              億ドルで、レイヤー1 で3番目(2026年12月時点)。
            </p>
          </Block>

          <Block title="Ripple と UBRI">
            <Bullets
              items={[
                "Ripple は XRPL 上で国際送金などの事業を作る開発者であり、XRPL のオープンソース開発に貢献する主要な参加者でもある",
                "UBRI(University Blockchain Research Initiative)は 2018年に始まった Ripple の大学向けプログラム。27か国の60大学を支援し、研究とカリキュラム、大学発スタートアップの加速(UDAX)、年次カンファレンス(UBRI Connect)を柱にしている",
                "今回のハッカソンの賞金は UBRI が提供している",
              ]}
            />
          </Block>

          <Block title="日本のコミュニティとパートナー">
            <Bullets
              items={[
                <>
                  <strong>XRPL Japan</strong>
                  :保有者、開発者、企業をつなぐハブ。年次カンファレンス XRP
                  TOKYO(2026年は約2,000人が来場、2027年夏に次回)、勉強会や情報発信、プロジェクトの伴走や技術支援を行う。X(
                  <Ext href="https://x.com/XRPLJapan">@XRPLJapan</Ext>
                  )、Discord、LINE オープンチャットで参加できる
                </>,
                <>
                  <strong>Asia Web3 Alliance Japan(AWAJ)</strong>
                  :政府・大学・企業と連携し、スタートアップ支援プログラムを運営している(
                  <Ext href="https://asiaweb3alliance.jp">
                    asiaweb3alliance.jp
                  </Ext>
                  )
                </>,
              ]}
            />
          </Block>

          <Block title="締めくくり:XRPL でエージェント経済を作る">
            <p>
              <Ext href="https://xrpl.org/docs/agents">
                xrpl.org/docs/agents
              </Ext>
              、<Ext href="https://xrpl-ai.org">xrpl-ai.org</Ext>、
              <Ext href="https://t54.ai">t54.ai</Ext>。連絡先は{" "}
              <Ext href="https://xrpasia.org">xrpasia.org</Ext> と X の{" "}
              <Ext href="https://x.com/xrpasiaofficial">@xrpasiaofficial</Ext>。
            </p>
          </Block>
        </Section>
      </main>
    </div>
  );
}
