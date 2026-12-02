# NARU

Onchain settlement for influencer marketing. A brand locks a campaign budget in escrow together with the rules for the post; a creator is paid only after the post has been checked against those rules. Budgets, rules and every result are recorded on **GIWA**.

Built for GIWA GASOK. Live on GIWA Sepolia (chainId 91342).

- **Live app**: https://narupay.com
- **Pitch video**: https://narupay.com/demo

## How it works

1. **Lock** — the brand deposits the budget into the escrow contract. The campaign rules are hashed and fixed at deposit time, so nobody can change them halfway through.
2. **Post** — a creator joins the campaign and publishes the post.
3. **Verify** — a verifier reads the post, checks it against the fixed rules and records the result on GIWA as an EAS attestation.
4. **Pay** — the contract releases money only against that record. If nothing passes, the unreleased budget goes back to the brand after the campaign ends.

Campaign titles, rule text and term labels live in EAS attestations issued by the brand's wallet; readers check `attester == campaigns(id).brand` and `keccak256(rules) == rulesHash`, so the campaign list can be verified without trusting our server.

## Deployed contracts (GIWA Sepolia)

| | Address |
|---|---|
| CampaignEscrow v1 (UUPS proxy) | [`0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251`](https://sepolia-explorer.giwa.io/address/0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251) |
| CampaignEscrow v2 (UUPS proxy) — accrue & claim | [`0x431333FF1FacB1224b30d13155FAc87Adf468Aa0`](https://sepolia-explorer.giwa.io/address/0x431333FF1FacB1224b30d13155FAc87Adf468Aa0) |
| NaruPoint (NPT) | [`0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A`](https://sepolia-explorer.giwa.io/address/0x0Fb37512EB43FAC134b2c0a0F9ec36D278F9b19A) |
| MockKRW (test stablecoin) | [`0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f`](https://sepolia-explorer.giwa.io/address/0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f) |

RPC `https://sepolia-rpc.giwa.io` · Explorer https://sepolia-explorer.giwa.io

## Repository layout

| Path | What |
|---|---|
| `contracts/` | `CampaignEscrow.sol` (v1), `CampaignEscrowV2.sol` (v2), tokens |
| `test/` | Foundry tests, including fork tests against live GIWA Sepolia state |
| `script/` | Deployment scripts |
| `web/` | Next.js app (brand console, creator app, mission pages) |
| `backend/` | Indexer (NestJS) — reads escrow events and EAS attestations |
| `attestor/` | Verifier service that issues result attestations |

## Run

```bash
git submodule update --init --recursive
forge test --summary                 # contract tests

cd web && corepack enable && pnpm install
cp .env.example .env.local           # defaults point at the live GIWA Sepolia deployment
pnpm dev                             # http://localhost:3000
```

## Documentation

Design documents are written in Korean.

| | |
|---|---|
| `ARCHITECTURE.md` | System structure |
| `PROTOCOL.md` | Onchain protocol — schemas, hashes, state transitions |
| `ESCROW-V2.md` | Escrow v2 — accrual and claim |
| `RULES.md` | Rule format used for verification |
| `PRIVACY.md` | Private payouts (planned) |
| `DEPLOY.md` | Deployment and verification |
| `GIWA-INFRA.md` | Notes on the GIWA chain |
