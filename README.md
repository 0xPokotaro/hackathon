# 時限つき災害支援金(XRPL Hackathon BCK26)

被災ゾーンの判定から、本人確認、RLUSD の Escrow による給付、期限切れの返還、寄付者ごとの追跡までを XRPL Testnet で通して動かすダッシュボード。

[XRPL Hackathon at Blockchain Kaigi 2026](https://luma.com/l55q8bdw)(2026年12月9〜12日、千葉工業大学 東京スカイツリータウンキャンパス)の提出用リポジトリ。

**テーマ**:Disaster Relief Disbursement with Time-Bound Aid。災害救援金を、XRP Ledger(XRPL)上でルールどおりに配られ、期限があり、追跡できる支援に変える PoC を作る。決済は RLUSD、支給先は被害オラクルと本人確認(どちらも模擬)で絞り込む。XRPL Testnet で動かす。

**なぜ XRPL か**:配分ごとに受取先・期限・返還先・寄付者の条件が Escrow と Memo としてレジャーに残り、期限切れの返還は誰でも実行でき、本人確認と受給資格も Credentials で誰でも検証できるため。

運営の説明資料はリポジトリ直下の PDF にある。

- [1_Rafik - BCK26 Hackathon Opening.pdf](<1_Rafik - BCK26 Hackathon Opening.pdf>):課題、審査基準、提出方法
- [2_Divgun - XRPL Tech Primer.pdf](<2_Divgun - XRPL Tech Primer.pdf>):Escrow、Testnet の RLUSD など技術の基礎
- [3_Sabrina - XRP Ledger Ecosystem.pdf](<3_Sabrina - XRP Ledger Ecosystem.pdf>):XRPL のエコシステムの紹介

## 運営が求める4つのレイヤー

デモにはこの4つをすべて入れる。1つを深く作っても、欠けたレイヤーの埋め合わせにはならない。

| # | レイヤー | 内容 | 運営が例に挙げた XRPL の機能 |
|---|---|---|---|
| 1 | **受給資格の検証** | 複数のデータ(浸水範囲、揺れの強さ、地表面温度、センサーと気象、位置情報付きの報告など)を AI で組み合わせ、ゾーンごとに被害スコアと被害区分を出すオラクル。模擬の ID で、申請者が被災ゾーンに住んでいることを確認してから給付する | Credentials、DID |
| 2 | **ルールどおりの自動給付** | 支援のルールに従って RLUSD を払い出す。基本額・世帯ごとの上限・被害区分・繰り返し被災した世帯への上乗せ | Escrow、RLUSD 決済 |
| 3 | **複数の寄付者の資金を分けて追跡** | 国・都道府県・NGO の資金が同じ受益者に重なっても、寄付者ごとに独自のルールと履歴を持つ | 寄付者ごとに別の Escrow、Memo |
| 4 | **期限切れと返還** | すべての配分に期限がある。受け取られなかった資金は、期限が来たらプールか元の寄付者に戻す | CancelAfter、EscrowCancel |

期限切れの Escrow は自動では戻らない。CancelAfter を過ぎたあと、誰かが EscrowCancel を送信して初めて資金が戻る(送信はどのアカウントからでもできる)。

## このリポジトリでの実装

| # | 実装 | XRPL で使った機能 | コード |
|---|---|---|---|
| 1 | 4つの合成データを信頼度で重み付けして統合し、ほかと食い違うデータの信頼度を下げて計算し直す被害オラクル(機械学習ではなく、根拠を説明できる重み付けの統合)。熱波では Weather Data Market の気温判定も条件にする。KYC 機関が模擬 ID を確認して `KYC_VERIFIED` を、自治体がゾーンの被害区分を見て `DISASTER:<災害ID>:<SEVERE\|MODERATE>` を発行する | Credentials | `lib/damage-oracle.ts`、`lib/disasters.ts`、`lib/mock-identity.ts` |
| 2 | 基本額 × 被害区分の係数 + 繰り返し被災の上乗せを、世帯ごとの上限で頭打ちにした額だけ Escrow で配分できる。給付の直前に受給資格を確かめる | Escrow(FinishAfter)、トークンの Escrow | `lib/payout-rules.ts` |
| 3 | 国・県・NGO がそれぞれ独自のルールと上限を持つ。NGO は重度の世帯と繰り返し被災した世帯にだけ上乗せする。寄付者の種類と給付額の根拠は Memo に残り、寄付者ダッシュボードで流れを追える | 寄付者ごとの Escrow、Memo | `lib/donor-programs.ts`、`app/_components/dashboard/donor-panel.tsx` |
| 4 | 配分ごとに期限を決め、期限を過ぎたら EscrowCancel で寄付者へ返還する | CancelAfter、EscrowCancel | `app/_components/dashboard/actions.ts` |

被害オラクルのデータ源とスコアの出し方は [docs/damage-oracle.md](docs/damage-oracle.md)、前提条件・脅威モデル・実運用に必要なことは [docs/design-notes.md](docs/design-notes.md) にまとめた。

**オフチェーンに残っている処理**:給付額と上限の検証、給付前の受給資格の確認、熱波の気温判定はサーバーで行う。寄付者の種類とウォレットのシードはブラウザ(localStorage)に保存している。アプリを通さずにトランザクションを送れば、これらの検証は迂回できる。詳しくは [docs/design-notes.md](docs/design-notes.md)。

## 動かし方

必要なもの:Node.js(26 で動作確認)、pnpm 12。インターネット接続(XRPL Testnet とフォーセットを使う)。

```sh
pnpm install
cp .env.example .env.local   # 開発では空のままでも動く
pnpm dev                     # http://localhost:3000
```

本番ビルドで動かす場合は、`.env.local` に `WEATHER_ORACLE_SECRET` を設定してから `pnpm build && pnpm start` を実行する(`openssl rand -hex 32` で作れる)。未設定だと模擬の気温判定が使えない。開発中に未設定の場合は起動ごとの乱数になり、再起動するとそれまでの模擬判定は検証できなくなる。

その他のコマンド:`pnpm lint`(Biome)、`pnpm typecheck`、`pnpm format`。

### デモの手順(画面の上から順に)

1. **セットアップ**:RLUSD の発行者、KYC 機関、自治体、寄付者(「+ 国」「+ 県」「+ NGO」から2種類以上)、受益者を作り、寄付者に RLUSD を発行する。ウォレットは Testnet のフォーセットで自動的に XRP を受け取る。
2. **被害オラクル(気温)**:熱波を扱う場合は、気温の条件判定を依頼する(API キーが未設定なら模擬の判定になり、結果に「met」を選ぶ)。
3. **被害オラクル(ゾーンごとの被害スコア)**:ゾーンごとのスコアと被害区分、各データの寄与を確認する。
4. **受給資格**:受益者の模擬 ID を作成し、KYC 資格を発行する。災害に申請すると、自治体が住所のゾーンの被害区分で受給資格を発行する(対象外のゾーンなら申請は通らない)。
5. **Escrow**:寄付者・受益者・災害を選んで配分する。金額は寄付者の種類のルールで決まる。期限切れを見せるには、期限を「1分後」にする。
6. **給付と返還**:受取開始の後に「給付」で受益者へ届ける。期限を過ぎた配分は「返還」で寄付者へ戻す。
7. **寄付者ダッシュボード**:寄付者ごとの配分中・給付済み・期限切れ・返還済みの額と、受益者ごとの支援の重なりを確認する。各トランザクションは Testnet のエクスプローラーで開ける。

すべて XRPL Testnet で動く。ウォレットのシードはブラウザの localStorage に平文で保存されるので、Testnet 以外では使わないこと。

## デモで見せること

1つの災害を最初から最後まで通して見せる。運営が示した例:

1. AI オラクルが被災ゾーンを判定する
2. 模擬 ID で住民を確認する
3. Escrow に入れた RLUSD が受益者のウォレットに届く
4. NGO の給付が、独自のルールで上乗せされる
5. 受け取られなかった配分が期限切れになり、返還される
6. 寄付者向けのダッシュボードで、資金の流れをすべて見せる

シナリオは運営のトラック(能登型の地震、アール渓谷型の河川洪水、メキシコ湾岸型の沿岸の嵐、地中海型の熱波)から選ぶか、独自に提案する。このリポジトリでは熱波と豪雨の2つの架空の災害を扱う(`lib/disasters.ts`)。

## 提出物

締切は **2026年12月11日 23:59(JST)**。リポジトリのリンクを運営にメールで送る。審査はリポジトリの中身だけで行われる。

- [ ] このリポジトリの GitHub リンク(1チーム1つ)をメールで送る
- [ ] デモ動画をリポジトリに入れる。3〜5分、100MB 未満。4つのレイヤーをすべて見せ、**期限切れと返還を最低1回は実演する**
- [x] README に動かし方を書く(「動かし方」)
- [x] 前提条件、脅威モデル、実運用に必要なことをまとめた短い文書を入れる([docs/design-notes.md](docs/design-notes.md))
- [x] 被害オラクルで使ったデータ源と、スコアの出し方を文書にする(審査員に「なぜこのゾーンなのか」を聞かれる。[docs/damage-oracle.md](docs/damage-oracle.md))

## 審査のポイント

- **4つのレイヤーをすべてデモで見せること**:期限切れと返還を1回、実際に動かす。
- **オフチェーンの処理に頼らないこと**:機能をどれだけオンチェーンで実現できたか。
- **動かしやすさ**:VM やコンテナでビルドできると特に評価される。
- **XRPL を使う必然性**:一文で説明できること。普通のデータベースの焼き直しは評価されない。

## 守るべきルール(対象外のもの)

- 本物の KYC や個人情報は使わない。ID には模擬データか合成データだけを使う。
- 実際の行政の ID システムにはつながない。
- メインネットの RLUSD は使わない。XRPL Testnet だけを使う。

## RLUSD について

Testnet には本物の RLUSD(発行者 `rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG`、[tryrlusd.com](https://tryrlusd.com) で入手)がある。ただし、トークンを Escrow に入れるには発行者が Allow Trust Line Locking を有効にしている必要がある。そのため、このリポジトリでは発行者アカウントを自分で作り、Allow Trust Line Locking を有効にしたうえで、`RLUSD` という同じ名前のテストトークンを発行して使う(トークンの定義は `lib/xrpl/token.ts`、発行者の設定は `app/_components/dashboard/actions.ts` の `configureIssuer`)。

## データ源

| データ源 | 使い方 | 詳細 |
|---|---|---|
| 被害オラクルの合成データ(衛星、センサー、救急搬送、浸水域、河川水位、降水量、住民の報告) | ゾーンごとの被害スコアと被害区分 | [docs/damage-oracle.md](docs/damage-oracle.md) |
| Weather Data Market(wellbian) | 熱波シナリオの気温データ。条件判定の結果を受給資格の発行条件にする | [docs/weather-data-market.md](docs/weather-data-market.md) |

Weather Data Market の条件判定を本物で使う場合は、`.env.local` に `WEATHER_MARKET_API_KEY` を設定する。未設定なら模擬の判定で動く(本番ビルドでは `WEATHER_ORACLE_SECRET` が必要。「動かし方」を参照)。

## 参考リンク

- ハッカソン:[Luma](https://luma.com/l55q8bdw) / [Blockchain Kaigi 2026](https://www.blockchainkyoto.org/en/bck26) / [XRP Asia のハッカソンページ](https://xrpasia.org/bck26-hackathon)
- XRPL:[learn.xrpl.org](https://learn.xrpl.org) / [xrpl.org](https://xrpl.org) / [XRPL Basics](https://docs.xrpl-commons.org/xrpl-basics) / [AI ツール](https://xrpl.org/resources/dev-tools/ai-tools)
- Testnet:[フォーセット](https://xrpl.org/resources/dev-tools/xrp-faucets) / [エクスプローラー](https://testnet.xrpl.org)

## 日程

12月12日 11:00 から上位10チームがピッチし、12:50 に表彰する。賞金は1位 $2,500、2位 $1,500、3位 $1,000(Ripple Impact / UBRI 提供)。
