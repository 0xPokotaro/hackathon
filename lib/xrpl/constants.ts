/**
 * XRPL の接続先などの定数。
 * クライアントコンポーネントからも読むので、xrpl パッケージを import しないこと
 * (import するとブラウザのバンドルに xrpl.js 全体が入る)。
 */
export const TESTNET_URL = "wss://s.altnet.rippletest.net:51233";
export const TESTNET_EXPLORER_URL = "https://testnet.xrpl.org";
