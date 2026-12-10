import { Client } from "xrpl";

export const TESTNET_URL = "wss://s.altnet.rippletest.net:51233";
export const TESTNET_EXPLORER_URL = "https://testnet.xrpl.org";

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
