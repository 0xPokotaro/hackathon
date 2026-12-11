"use server";

/**
 * Weather Data Market(気温データと条件判定)を呼ぶ Server Action。
 */
import { DISASTERS, findDisaster } from "@/lib/disasters";
import {
  type Determination,
  type DeterminationOutcome,
  toTargetHour,
  WEATHER_CITIES,
  type WeatherSnapshot,
} from "@/lib/weather-market";
import {
  getCityWeather,
  hasLiveDeterminations,
  openDetermination,
  readDetermination,
} from "@/lib/weather-market-server";
import type { ActionResult } from "./types";

const OUTCOMES: DeterminationOutcome[] = ["met", "not_met", "withheld"];
/** API の制約: 対象時刻は90日以内 */
const MAX_TARGET_RANGE_MS = 90 * 24 * 60 * 60 * 1000;

async function run<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    console.error(`${label} failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `${label}に失敗しました: ${message}` };
  }
}

/** 対象5都市の現在の気温と、災害の条件に使う都市の3日予報を取る。 */
export async function fetchWeather(): Promise<ActionResult<WeatherSnapshot>> {
  return run("気温データの取得", async () => {
    const triggerCities = new Set(
      DISASTERS.flatMap((d) =>
        d.weatherTrigger ? [d.weatherTrigger.city] : [],
      ),
    );
    const cities = await Promise.all(
      WEATHER_CITIES.map((c) => getCityWeather(c.id, triggerCities.has(c.id))),
    );
    return {
      cities,
      fetchedAt: new Date().toISOString(),
      liveDeterminations: hasLiveDeterminations(),
    };
  });
}

/**
 * 災害の気象条件について判定を依頼する。条件は災害の定義から取り、クライアントからは受け取らない。
 * mockOutcome は本物の API キーが無いときだけ使う。
 */
export async function requestDetermination(input: {
  disasterId: string;
  targetHour: string;
  mockOutcome: DeterminationOutcome;
}): Promise<ActionResult<Determination>> {
  return run("条件判定の依頼", async () => {
    const disaster = findDisaster(input.disasterId);
    if (!disaster?.weatherTrigger) {
      throw new Error("この災害には気象条件がありません。");
    }
    if (!OUTCOMES.includes(input.mockOutcome)) {
      throw new Error("模擬の結果が不正です。");
    }
    const target = Date.parse(input.targetHour);
    if (Number.isNaN(target)) throw new Error("判定する時刻が不正です。");
    if (Math.abs(target - Date.now()) > MAX_TARGET_RANGE_MS) {
      throw new Error("判定する時刻は90日以内にしてください。");
    }
    return openDetermination({
      condition: disaster.weatherTrigger,
      targetHour: toTargetHour(target),
      label: disaster.id,
      mockOutcome: input.mockOutcome,
    });
  });
}

/** 判定の現在の状態を読む(本物の判定は、対象時刻の後の毎時処理で結果が出る)。 */
export async function fetchDetermination(
  id: string,
): Promise<ActionResult<Determination>> {
  return run("条件判定の確認", () => readDetermination(id));
}
