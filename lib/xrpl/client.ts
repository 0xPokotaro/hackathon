import { Client } from "xrpl";
import { TESTNET_URL } from "./constants";

/** Testnet に接続して fn を実行し、終わったら必ず切断する。 */
export async function withTestnetClient<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  // Testnet の接続先は混んでいると既定の 5 秒では繋がらないことがあるので、長めに待つ
  const client = new Client(TESTNET_URL, { connectionTimeout: 20_000 });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.disconnect();
  }
}
