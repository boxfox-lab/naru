# 배포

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

## 로컬 포크로 먼저 확인하기

faucet 없이도 전체 흐름을 돌려볼 수 있다. anvil이 GIWA를 포크하면 chainId가
똑같은 91342라 지갑 설정을 그대로 쓴다.

```bash
anvil --fork-url https://sepolia-rpc.giwa.io --port 8545
source .env
cast rpc anvil_setBalance $DEPLOYER_ADDRESS 0xde0b6b3a7640000 --rpc-url http://localhost:8545
PRIVATE_KEY=$PRIVATE_KEY forge script script/DeployDemo.s.sol:DeployDemo \
  --rpc-url http://localhost:8545 --broadcast
```

`web/.env.local`에 `NEXT_PUBLIC_GIWA_RPC=http://localhost:8545`와 출력된 주소를 넣는다.
MockKRW는 누구나 `mint`할 수 있으니 브랜드 지갑에 넣어두면 예치가 된다.

### 검증 결과 (2026-07-31, 포크)

- EAS 예치주소(`0x42…21`)에 스키마 2개 등록 성공 — GIWA predeploy가 우리 스키마를 받는다
- `web/lib/fund.ts`가 만든 calldata로 `approve` + `createCampaign` 2회 서명 →
  `status=success`, 로그 5건, 에스크로가 mKRW 2,130,000 보유
