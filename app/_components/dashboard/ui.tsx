"use client";

import { type ReactNode, useState } from "react";
import { TESTNET_EXPLORER_URL } from "@/lib/xrpl/constants";

export function Panel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && (
            <p className="mt-1 text-xs leading-5 text-zinc-500">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  unit,
  note,
  tone = "default",
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: "default" | "blue" | "green" | "red" | "zinc";
}) {
  const bar = {
    default: "bg-zinc-200",
    blue: "bg-blue-500",
    green: "bg-emerald-500",
    red: "bg-red-500",
    zinc: "bg-zinc-400",
  }[tone];
  return (
    <div className="relative overflow-hidden rounded-lg border border-zinc-200 bg-white p-5">
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums">
        {value}
        {unit && (
          <span className="ml-1 text-sm font-normal text-zinc-500">{unit}</span>
        )}
      </p>
      {note && <p className="mt-1 text-xs text-zinc-400">{note}</p>}
    </div>
  );
}

export function Badge({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "blue" | "green" | "red" | "amber" | "zinc" | "violet";
}) {
  const cls = {
    blue: "bg-blue-50 text-blue-700 ring-blue-200",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    red: "bg-red-50 text-red-700 ring-red-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    zinc: "bg-zinc-100 text-zinc-600 ring-zinc-200",
    violet: "bg-violet-50 text-violet-700 ring-violet-200",
  }[tone];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cls}`}
    >
      {children}
    </span>
  );
}

export function SmallButton({
  children,
  onClick,
  disabled,
  tone = "default",
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "primary" | "danger";
}) {
  const cls = {
    default: "border border-zinc-300 hover:bg-zinc-50",
    primary: "bg-zinc-900 text-white hover:bg-zinc-700",
    danger: "border border-zinc-300 text-red-600 hover:bg-red-50",
  }[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`shrink-0 whitespace-nowrap rounded px-2 py-0.5 text-xs disabled:opacity-40 ${cls}`}
    >
      {children}
    </button>
  );
}

export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <SmallButton onClick={copy}>{copied ? "コピー済み" : "コピー"}</SmallButton>
  );
}

export function Address({ value, label }: { value: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={value}>
      {label && <span className="text-zinc-500">{label}</span>}
      <code className="font-mono text-xs">
        {value.slice(0, 6)}…{value.slice(-4)}
      </code>
    </span>
  );
}

export function TxLink({ hash, label }: { hash: string; label: string }) {
  return (
    <a
      href={`${TESTNET_EXPLORER_URL}/transactions/${hash}`}
      target="_blank"
      rel="noopener noreferrer"
      className="text-xs text-blue-600 hover:underline"
    >
      {label} ↗
    </a>
  );
}

export function formatAmount(value: string | number) {
  return Number(value).toLocaleString("ja-JP", { maximumFractionDigits: 6 });
}

/** 残り時間を「1:05」「2時間3分」のように表す。 */
export function formatRemaining(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  if (sec >= 3600) {
    return `${Math.floor(sec / 3600)}時間${Math.floor((sec % 3600) / 60)}分`;
  }
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
