import {createPublicClient, createWalletClient, defineChain, http} from "viem";
import {privateKeyToAccount} from "viem/accounts";
import {GIWA_SEPOLIA, loadChainConfig} from "../config.js";

export const giwaSepolia = defineChain({
  id: GIWA_SEPOLIA.id,
  name: GIWA_SEPOLIA.name,
  nativeCurrency: {name: "Ether", symbol: "ETH", decimals: 18},
  rpcUrls: {default: {http: [GIWA_SEPOLIA.rpc]}},
  blockExplorers: {default: {name: "Blockscout", url: GIWA_SEPOLIA.explorer}},
});

export function makeClients() {
  const cfg = loadChainConfig();
  const account = privateKeyToAccount(cfg.attestorKey);
  const transport = http(cfg.rpcUrl);

  return {
    cfg,
    account,
    publicClient: createPublicClient({chain: giwaSepolia, transport}),
    walletClient: createWalletClient({account, chain: giwaSepolia, transport}),
  };
}

export type Clients = ReturnType<typeof makeClients>;
