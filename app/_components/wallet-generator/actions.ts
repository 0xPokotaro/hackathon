"use server";

import { withTestnetClient } from "@/lib/xrpl/client";

export type GeneratedWallet = {
  address: string;
  seed: string;
  balance: number;
  createdAt: string;
};

export type CreateWalletState =
  | { status: "idle" }
  | { status: "success"; wallet: GeneratedWallet }
  | { status: "error"; message: string };

/** 新しいウォレットを生成し、Testnet フォーセットから XRP を入金する。 */
export async function createFundedWallet(
  _prev: CreateWalletState,
): Promise<CreateWalletState> {
  try {
    const { wallet, balance } = await withTestnetClient((client) =>
      client.fundWallet(),
    );
    if (!wallet.seed) {
      return { status: "error", message: "seed を取得できませんでした。" };
    }
    return {
      status: "success",
      wallet: {
        address: wallet.address,
        seed: wallet.seed,
        balance,
        createdAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    console.error("createFundedWallet failed", error);
    return {
      status: "error",
      message:
        error instanceof Error
          ? `ウォレットの生成に失敗しました: ${error.message}`
          : "ウォレットの生成に失敗しました。",
    };
  }
}
