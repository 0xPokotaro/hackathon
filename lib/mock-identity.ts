/**
 * 模擬のデジタル ID(合成データ)。実在の人物・住所・番号は使わない。
 */
import { AREAS, type Area } from "./disasters";

export type MockIdentity = {
  residentId: string;
  name: string;
  birthDate: string;
  area: Area;
  address: string;
};

const FAMILY = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村"];
const GIVEN = ["蓮", "陽翔", "結衣", "葵", "湊", "凛", "大和", "芽依"];

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function digits(n: number) {
  return Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join(
    "",
  );
}

export function generateMockIdentity(): MockIdentity {
  const area = pick(AREAS);
  const year = 1950 + Math.floor(Math.random() * 55);
  const month = 1 + Math.floor(Math.random() * 12);
  const day = 1 + Math.floor(Math.random() * 28);
  return {
    residentId: `MOCK-${digits(8)}`,
    name: `${pick(FAMILY)} ${pick(GIVEN)}`,
    birthDate: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    area,
    address: `架空市${area}${1 + Math.floor(Math.random() * 9)}-${1 + Math.floor(Math.random() * 20)}`,
  };
}
