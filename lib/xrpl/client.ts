import { Client } from "xrpl";
import { TESTNET_URL } from "./constants";

/** Testnet に接続して fn を実行し、終わったら必ず切断する。 */
export async function withTestnetClient<T>(
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client(TESTNET_URL);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.disconnect();
  }
}
