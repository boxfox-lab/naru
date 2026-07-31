#!/usr/bin/env bash
# GIWA를 포크한 로컬 체인을 띄우고 컨트랙트를 배포한다.
#
# 왜 필요한가: 실제 GIWA Sepolia에 배포하려면 가스가 필요하고, faucet은
# Cloudflare 봇 검사 뒤에 있어 사람이 직접 받아야 한다. 포크는 그 대기를 없앤다.
#
# 포크는 흉내가 아니다. chainId가 같은 91342고, EAS 예치주소·Dojang 같은
# GIWA 온체인 상태를 그대로 들고 온다. 지갑 서명도 트랜잭션도 영수증도 진짜다.
# 다른 건 노드가 어디를 보느냐뿐이다.
#
#   ./script/dev-chain.sh              # 띄우고 배포
#   ./script/dev-chain.sh 0xYourAddr   # 그 주소에 mKRW도 넣는다
set -euo pipefail

cd "$(dirname "$0")/.."
UPSTREAM=https://sepolia-rpc.giwa.io
LOCAL=http://localhost:8545

[ -f .env ] || {
  echo "✗ .env가 없습니다. 배포 키를 만드세요:"
  echo "    cast wallet new"
  exit 1
}
source .env

pkill -f "anvil --fork-url $UPSTREAM" 2>/dev/null || true
sleep 1

# --state 로 상태를 저장하면 nightly anvil이 do_mine_block에서 죽는다.
# 어차피 이 스크립트 한 번이면 다시 서니 매번 새로 배포한다.
echo "▸ GIWA 포크 시작"
anvil --fork-url "$UPSTREAM" --port 8545 --silent > /tmp/naru-anvil.log 2>&1 &

for _ in $(seq 1 40); do
  cast chain-id --rpc-url "$LOCAL" >/dev/null 2>&1 && break
  sleep 1
done
CHAIN=$(cast chain-id --rpc-url "$LOCAL")
[ "$CHAIN" = "91342" ] || { echo "✗ chainId가 $CHAIN 입니다 (91342 이어야 함)"; exit 1; }
echo "  chainId $CHAIN · 블록 $(cast block-number --rpc-url "$LOCAL")"

# 포크에서만 되는 일이다. 실제 체인이면 faucet을 거쳐야 한다
cast rpc anvil_setBalance "$DEPLOYER_ADDRESS" 0xde0b6b3a7640000 --rpc-url "$LOCAL" >/dev/null
echo "▸ 배포자 $DEPLOYER_ADDRESS 에 1 ETH"

echo "▸ 배포 중…"
OUT=$(PRIVATE_KEY="$PRIVATE_KEY" forge script script/DeployDemo.s.sol:DeployDemo \
        --rpc-url "$LOCAL" --broadcast 2>&1)
grep -q "ONCHAIN EXECUTION COMPLETE" <<<"$OUT" || { echo "$OUT" | tail -30; exit 1; }

ESCROW=$(grep -oE 'NEXT_PUBLIC_ESCROW_ADDRESS= 0x[0-9a-fA-F]{40}' <<<"$OUT" | grep -oE '0x[0-9a-fA-F]{40}')
TOKEN=$(grep -oE 'NEXT_PUBLIC_TOKEN_ADDRESS = 0x[0-9a-fA-F]{40}' <<<"$OUT" | grep -oE '0x[0-9a-fA-F]{40}')
[ -n "$ESCROW" ] && [ -n "$TOKEN" ] || { echo "✗ 주소를 못 읽었습니다"; echo "$OUT" | tail -20; exit 1; }

# 광고주가 예치하려면 토큰이 있어야 한다. MockKRW는 누구나 mint한다 (테스트넷 전용)
mint() {
  cast send "$TOKEN" "mint(address,uint256)" "$1" 100000000000000000000000000 \
    --private-key "$PRIVATE_KEY" --rpc-url "$LOCAL" >/dev/null
  echo "  mKRW 1억 → $1"
}
echo "▸ 테스트 토큰 지급"
mint 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266   # anvil 기본 계정 0
[ $# -ge 1 ] && mint "$1"

cat > web/.env.local <<EOF
# ./script/dev-chain.sh 가 만든 파일이다. 직접 고치지 않는다.
# 실제 GIWA에 배포하면 RPC 줄을 지우고 주소만 바꾸면 된다 (DEPLOY.md 참조).
NEXT_PUBLIC_GIWA_RPC=$LOCAL
NEXT_PUBLIC_ESCROW_ADDRESS=$ESCROW
NEXT_PUBLIC_TOKEN_ADDRESS=$TOKEN
EOF

cat <<EOF

  에스크로  $ESCROW
  mKRW     $TOKEN
  web/.env.local 갱신됨

  다음: pnpm --dir web dev
  지갑은 GIWA Sepolia RPC를 $LOCAL 로 바꿔 연결하세요.
EOF
