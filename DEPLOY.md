# 배포

## 실배포 (GIWA Sepolia, 2026-07-31)

| | |
|---|---|
| CampaignEscrow (프록시) | `0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251` |
| implementation | `0x717aa995aEAe48f0bd70650aA078b8a8E3e2cc0b` |
| MockKRW | `0xdB2d41665926CE5Ca1E6d6F6e912Bbc4461F9F3f` |
| SOCIAL_SCHEMA_UID | `0xf0ca456e54eaa1c6ed15c2b6967fa5a60c1c47d1718532bfc20f46fc489591df` |
| PREAPPROVAL_SCHEMA_UID | `0xfe0041e27d455cce62db1360aa46a29acf372389c468d6aa86d4033e9627ede5` |
| owner | `0x0E260345BAACF04437775dD407DD63e05772f4a1` (EOA — 메인넷 전에 멀티시그로) |

익스플로러: https://sepolia-explorer.giwa.io/address/0xD8D6c2cc3c9F85D902DdAaefa30597C87D0f6251

첫 배포(`0x123222…`)는 claimGrace 하한이 없던 판이다. 쓰지 않는다.

EAS 스키마는 한 번 등록되면 재사용된다. `DeployDemo`가 `getSchema`로 먼저
확인하므로 몇 번을 재배포해도 안전하다.

## 배포 키

`.env`에 있다. **커밋하지 않는다** (`.gitignore` 15줄).

```
PRIVATE_KEY=0x…
DEPLOYER_ADDRESS=0x0E260345BAACF04437775dD407DD63e05772f4a1
```

이 키가 `CampaignEscrow`의 owner가 된다. owner는 ERC-1967 프록시를 업그레이드할 수
있고, 업그레이드는 사실상 자금 인출 권한이다. **메인넷에서는 멀티시그나 타임락으로
바꾼다.** 테스트넷이라 EOA로 둔다.

키를 잃어버리면 배포한 에스크로를 업그레이드할 수 없다. 그때는 새로 배포하고
`web/.env.local`의 주소만 갈아끼우면 된다 — 테스트넷 데이터는 버려도 되는 값이다.

## 실제 GIWA Sepolia 배포

배포 주소에 가스가 필요하다. 총 **0.0000058 ETH**면 충분하다 (포크에서 실측).

1. https://faucet.giwa.io 에서 `0x0E260345BAACF04437775dD407DD63e05772f4a1` 로 받는다.
   Cloudflare 봇 검사가 걸려 있어 사람이 직접 열어야 한다.
2. 배포한다.

```bash
source .env
PRIVATE_KEY=$PRIVATE_KEY forge script script/DeployDemo.s.sol:DeployDemo \
  --rpc-url https://sepolia-rpc.giwa.io --broadcast
```

3. 출력된 주소를 `web/.env.local`에 넣는다. `NEXT_PUBLIC_GIWA_RPC`는 지운다.

```
NEXT_PUBLIC_ESCROW_ADDRESS=0x…
NEXT_PUBLIC_TOKEN_ADDRESS=0x…
```

주소가 채워지면 `CHAIN_ENABLED`가 켜지고 예치가 실제 서명 2회로 바뀐다.
비어 있으면 화면에서만 처리된다 — 거짓 tx 해시를 만들지 않는다 (UX.md §8.1).

## 로컬 포크로 먼저 확인하기 (권장)

faucet 없이 전체 흐름이 돈다. **명령 하나면 된다.**

```bash
./script/dev-chain.sh              # 띄우고 배포
./script/dev-chain.sh 0xYourAddr   # 그 주소에 테스트 mKRW도 넣는다
```

anvil이 GIWA를 포크하고, 컨트랙트를 배포하고, 테스트 토큰을 넣고,
`web/.env.local`까지 써 준다. 그다음 `pnpm --dir web dev`.

지갑에서 GIWA Sepolia의 RPC만 `http://localhost:8545`로 바꾸면 연결된다.
chainId가 91342로 같아서 나머지 설정은 그대로다.

포크는 흉내가 아니다. EAS 예치주소·Dojang 같은 GIWA 온체인 상태를 그대로 들고
오고, 지갑 서명도 트랜잭션도 영수증도 진짜다. 다른 건 노드가 어디를 보느냐뿐이다.

### 알아둘 것

- `--state`로 상태를 저장하면 nightly anvil이 `do_mine_block`에서 죽는다.
  그래서 매번 새로 배포한다. 스크립트 한 번이면 되니 문제되지 않는다.
- MockKRW는 누구나 `mint`할 수 있다. **테스트넷 전용이다.**

### 검증 결과 (2026-07-31, 포크)

- EAS 예치주소(`0x42…21`)에 스키마 2개 등록 성공 — GIWA predeploy가 우리 스키마를 받는다
- `web/lib/fund.ts`가 만든 calldata로 `approve` + `createCampaign` 2회 서명 →
  `status=success`, 로그 5건, 에스크로가 mKRW 2,130,000 보유
