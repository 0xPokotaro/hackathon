/**
 * ダッシュボード冒頭の図解: 登場人物と、申請から給付・返還までの流れ(シーケンス図)。
 * 説明だけの静的な内容なので Server Component にしている。
 */

type ActorId =
  | "issuer"
  | "donor"
  | "escrow"
  | "beneficiary"
  | "municipality"
  | "kyc"
  | "oracle";

type Actor = {
  name: string;
  role: string;
  /** SVG 用の色 */
  color: string;
  tint: string;
  /** HTML 用のクラス */
  dot: string;
  chip: string;
};

const ACTORS: Record<ActorId, Actor> = {
  issuer: {
    name: "発行者",
    role: "テスト用 RLUSD を発行する",
    color: "#7c3aed",
    tint: "#f5f3ff",
    dot: "bg-violet-500",
    chip: "bg-violet-50 text-violet-700 ring-violet-200",
  },
  donor: {
    name: "寄付者",
    role: "国・県・NGO。それぞれの給付ルールで RLUSD を Escrow に入れて配分する",
    color: "#2563eb",
    tint: "#eff6ff",
    dot: "bg-blue-500",
    chip: "bg-blue-50 text-blue-700 ring-blue-200",
  },
  escrow: {
    name: "Escrow",
    role: "XRPL 上で資金を預かる(期限つき)",
    color: "#52525b",
    tint: "#f4f4f5",
    dot: "bg-zinc-500",
    chip: "bg-zinc-100 text-zinc-700 ring-zinc-300",
  },
  beneficiary: {
    name: "受益者",
    role: "被災者。資格を受け入れ、給付を受け取る",
    color: "#059669",
    tint: "#ecfdf5",
    dot: "bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
  municipality: {
    name: "自治体",
    role: "住所のエリアを被害オラクルのゾーン判定と照合し、災害ごとの受給資格を出す",
    color: "#d97706",
    tint: "#fffbeb",
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-800 ring-amber-200",
  },
  kyc: {
    name: "KYC 機関",
    role: "本人確認をして KYC 資格を出す(全災害共通)",
    color: "#0d9488",
    tint: "#f0fdfa",
    dot: "bg-teal-500",
    chip: "bg-teal-50 text-teal-700 ring-teal-200",
  },
  oracle: {
    name: "気温オラクル",
    role: "Weather Data Market。熱波の気温条件を判定する(熱波の災害のみ)",
    color: "#ea580c",
    tint: "#fff7ed",
    dot: "bg-orange-500",
    chip: "bg-orange-50 text-orange-700 ring-orange-200",
  },
};

/** 図の列の並び。矢印の交差が少なくなる順にしている。 */
const COLUMNS: ActorId[] = [
  "issuer",
  "donor",
  "escrow",
  "beneficiary",
  "kyc",
  "municipality",
  "oracle",
];

/** 登場人物の一覧(Escrow は人ではないので除く) */
const PEOPLE: ActorId[] = [
  "issuer",
  "donor",
  "kyc",
  "municipality",
  "oracle",
  "beneficiary",
];

type Phase = "準備" | "受給資格" | "配分・給付" | "期限切れ";

type Message = {
  from: ActorId;
  to: ActorId;
  label: string;
  tx: string;
  phase: Phase;
  /** XRPL のトランザクションではないやり取り */
  offLedger?: boolean;
  /** 矢印の色。省略時は送り手の色 */
  color?: string;
};

const MESSAGES: Message[] = [
  {
    from: "issuer",
    to: "donor",
    label: "① RLUSD を発行",
    tx: "TrustSet / Payment",
    phase: "準備",
  },
  {
    from: "kyc",
    to: "beneficiary",
    label: "② 本人確認 → KYC 資格(全災害共通)",
    tx: "CredentialCreate / CredentialAccept",
    phase: "受給資格",
  },
  {
    from: "oracle",
    to: "municipality",
    label: "③ 気温の判定 met(熱波のみ)",
    tx: "Determinations API(オフチェーン)",
    phase: "受給資格",
    offLedger: true,
  },
  {
    from: "beneficiary",
    to: "municipality",
    label: "④ 災害に申請",
    tx: "模擬 ID・住所を提示(オフチェーン)",
    phase: "受給資格",
    offLedger: true,
  },
  {
    from: "municipality",
    to: "beneficiary",
    label: "⑤ ゾーン判定と照合 → 受給資格",
    tx: "CredentialCreate / CredentialAccept",
    phase: "受給資格",
  },
  {
    from: "donor",
    to: "escrow",
    label: "⑥ 配分(資格と寄付者のルールを確認)",
    tx: "EscrowCreate + Memo",
    phase: "配分・給付",
  },
  {
    from: "escrow",
    to: "beneficiary",
    label: "⑦ 給付(資格を再確認)",
    tx: "EscrowFinish",
    phase: "配分・給付",
  },
  {
    from: "escrow",
    to: "donor",
    label: "⑧ 期限切れ → 返還",
    tx: "EscrowCancel",
    phase: "期限切れ",
    color: "#dc2626",
  },
];

const PHASE_COLORS: Record<Phase, string> = {
  準備: "#faf5ff",
  受給資格: "#f0fdfa",
  "配分・給付": "#eff6ff",
  期限切れ: "#fef2f2",
};

// 図の寸法
const WIDTH = 900;
const LEFT = 96; // 段階ラベルの幅
const COL_W = (WIDTH - LEFT) / COLUMNS.length;
const HEADER_H = 52;
const ROW_H = 60;
const TOP = HEADER_H + 16;
const HEIGHT = TOP + MESSAGES.length * ROW_H + 12;
const BOX_W = 104;
const BOX_H = 34;

const colX = (id: ActorId) => LEFT + COL_W * (COLUMNS.indexOf(id) + 0.5);
const rowY = (i: number) => TOP + ROW_H * i + ROW_H / 2 + 6;

function SequenceDiagram() {
  // 段階ごとに、連続する行をまとめて帯にする
  const bands: { phase: Phase; start: number; end: number }[] = [];
  MESSAGES.forEach((m, i) => {
    const last = bands.at(-1);
    if (last && last.phase === m.phase) last.end = i;
    else bands.push({ phase: m.phase, start: i, end: i });
  });

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-labelledby="flow-title flow-desc"
      className="h-auto w-full min-w-[760px]"
    >
      <title id="flow-title">申請から給付・返還までのシーケンス図</title>
      <desc id="flow-desc">
        {MESSAGES.map(
          (m) =>
            `${ACTORS[m.from].name}から${ACTORS[m.to].name}へ: ${m.label}。`,
        ).join("")}
      </desc>

      {/* 段階の帯 */}
      {bands.map((b) => {
        const y = TOP + ROW_H * b.start;
        const h = ROW_H * (b.end - b.start + 1);
        return (
          <g key={b.phase}>
            <rect
              x={0}
              y={y}
              width={WIDTH}
              height={h}
              fill={PHASE_COLORS[b.phase]}
            />
            <text
              x={12}
              y={y + h / 2}
              dominantBaseline="middle"
              fontSize={12}
              fontWeight={600}
              fill="#71717a"
            >
              {b.phase}
            </text>
          </g>
        );
      })}

      {/* 生存線と登場人物の見出し */}
      {COLUMNS.map((id) => {
        const a = ACTORS[id];
        const x = colX(id);
        return (
          <g key={id}>
            <line
              x1={x}
              y1={HEADER_H}
              x2={x}
              y2={HEIGHT - 8}
              stroke="#d4d4d8"
              strokeDasharray="4 4"
            />
            <rect
              x={x - BOX_W / 2}
              y={HEADER_H - BOX_H - 6}
              width={BOX_W}
              height={BOX_H}
              rx={8}
              fill={a.tint}
              stroke={a.color}
            />
            <text
              x={x}
              y={HEADER_H - 6 - BOX_H / 2}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={13}
              fontWeight={600}
              fill={a.color}
            >
              {a.name}
            </text>
          </g>
        );
      })}

      {/* やり取りの矢印 */}
      {MESSAGES.map((m, i) => {
        const x1 = colX(m.from);
        const x2 = colX(m.to);
        const y = rowY(i);
        const dir = x2 > x1 ? 1 : -1;
        const tip = x2 - dir * 4;
        const color = m.color ?? ACTORS[m.from].color;
        const mid = (x1 + x2) / 2;
        return (
          <g key={m.label}>
            <line
              x1={x1}
              y1={y}
              x2={tip - dir * 6}
              y2={y}
              stroke={color}
              strokeWidth={2}
              strokeDasharray={m.offLedger ? "6 4" : undefined}
            />
            <polygon
              points={`${tip},${y} ${tip - dir * 9},${y - 5} ${tip - dir * 9},${y + 5}`}
              fill={color}
            />
            <circle cx={x1} cy={y} r={3.5} fill={color} />
            <text
              x={mid}
              y={y - 9}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill="#27272a"
            >
              {m.label}
            </text>
            <text
              x={mid}
              y={y + 16}
              textAnchor="middle"
              fontSize={10}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill="#71717a"
            >
              {m.tx}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function ActorChip({ id }: { id: ActorId }) {
  const a = ACTORS[id];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${a.chip}`}
    >
      <span className={`size-1.5 rounded-full ${a.dot}`} />
      {a.name}
    </span>
  );
}

export function FlowDiagram() {
  return (
    <details
      open
      className="group rounded-lg border border-zinc-200 bg-white [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex cursor-pointer items-center justify-between px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold">申請から給付までの流れ</h2>
          <p className="mt-1 text-xs text-zinc-500">
            登場人物と、それぞれが XRPL に送るトランザクション
          </p>
        </div>
        <span className="text-xs text-zinc-400">
          <span className="group-open:hidden">開く ▾</span>
          <span className="hidden group-open:inline">閉じる ▴</span>
        </span>
      </summary>

      <div className="border-t border-zinc-200 px-5 py-5">
        <h3 className="text-xs font-semibold text-zinc-500">登場人物</h3>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PEOPLE.map((id) => (
            <li
              key={id}
              className="rounded-md border border-zinc-100 bg-zinc-50 px-3 py-2"
            >
              <ActorChip id={id} />
              <p className="mt-1.5 text-xs leading-5 text-zinc-600">
                {ACTORS[id].role}
              </p>
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-xs font-semibold text-zinc-500">流れ</h3>
        <div className="mt-3 overflow-x-auto rounded-md border border-zinc-100">
          <SequenceDiagram />
        </div>

        <p className="mt-4 text-xs leading-5 text-zinc-500">
          給付には「KYC 機関の KYC
          資格」と「自治体のその災害の受給資格」の両方が必要です。どちらかが取り消されたり期限切れになったりすると給付できず、Escrow
          の期限が来たら寄付者へ返還されます。熱波の災害では、気温オラクルの判定が
          met(条件を満たした)になるまで、自治体は受給資格を出しません。点線は
          XRPL
          を通らないやり取り(気温の判定と申請)で、それ以外はすべてオンチェーンのトランザクションです。
        </p>
      </div>
    </details>
  );
}
