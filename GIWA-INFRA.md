# GIWA 인프라 조사 — 오라클 · 어테스테이션

> Naru 아키텍처 설계용 1차 소스 조사 결과
> 조사일 2026-07-30 · 출처: docs.giwa.io 직접 확인 (브라우저)

---

## 요약 (TL;DR)

| 항목 | 결론 |
|---|---|
| GIWA 네이티브 **가격** 오라클 | ❌ **없음.** "Upbit 오라클" 문서 페이지는 **빈 껍데기** |
| 공식 안내 오라클 | **RedStone**(GIWA 빌더 무료), **Pyth** — 둘 다 외부, 둘 다 가격 전용 |
| GIWA 네이티브 **신뢰 인프라** | ✅ **Dojang** — EAS 기반 오프체인 어테스테이션. **우리한테는 이게 훨씬 중요** |
| EAS 프리디플로이 | ✅ **GIWA에 실재 확인** `0x4200000000000000000000000000000000000021` |
| Paymaster / Account Abstraction | ⚠️ **문서 없음.** 계획 언급만 존재, 현재 가용 여부 미확인 |

**우리에게 필요한 건 가격이 아니라 오프체인 사실 검증(게시·전환)이고, 그건 정확히 Dojang/EAS 영역이다.**

---

## 1. "Upbit 오라클"은 빈 스텁이다

`https://docs.giwa.io/giwa-ecosystem/upbit-oracle` 브라우저 직접 확인 결과:

- 제목 "Upbit 오라클"만 존재, **본문 0줄**
- **"마지막 업데이트 10개월 전"**
- **현재 사이드바 네비게이션에 없음** — "Giwa 생태계" 섹션에는 **Dojang**, **Upbit Web3 Names(up.id)** 둘뿐
- `llms.txt` 인덱스에만 남아있는 **orphan 페이지**

→ GIWA 자체 가격 오라클 제품은 **현시점 존재하지 않는다**고 판단.

---

## 2. Dojang (도장) — GIWA 네이티브 어테스테이션

### 2.1 정의 (문서 원문)

> *"Dojang(도장)은 블록체인 외부에 있는 오프체인 정보를, GIWA 체인에 온체인 attestation 형태로 발급하는 서비스에요. 온체인 지갑 주소와 오프체인 정보를 연결해주는 중요한 역할을 하고 있습니다."*
>
> *"Dojang은 **Ethereum Attestation Service (EAS)** 를 기반으로 구축되어 있으며 … GIWA 생태계의 **신뢰 계층**을 형성합니다."*

**발행자: 업비트(UPbit) Korea**

### 2.2 발급 데이터 4종

| 타입 | 내용 | Naru 활용 |
|---|---|---|
| **Verified Address** | 발행자로부터 고객확인(KYC)을 받은 지갑 주소 | **브랜드 측 자격 게이팅** |
| Balance Root | 특정 시점 전체 사용자 잔고의 merkle tree 요약 | — |
| Verified Balance | 특정 시점 잔고 검증 | — |
| **Verified Code** | 발행자가 오프체인에서 전송한 인증번호를 온체인에서 검증 | ⭐ **우리 할인코드 구조와 개념 동일** |

문서에 *"향후 제공될 다양한 attestation 타입들"* 언급 → 확장 여지 명시.

### 2.3 컨트랙트 주소 (GIWA Sepolia)

```
DojangScroll        0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9
EAS                 0x4200000000000000000000000000000000000021   ← OP Stack 프리디플로이
Upbit Korea 발행자 ID 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034
                    (= keccak256("dojang.dojangattesterids.upbitkorea"))
```

### 2.4 조회 인터페이스

```solidity
interface IDojangScroll {
    function isVerified(address addr, bytes32 attesterId) external view returns (bool);
    function getVerifiedAddressAttestationUid(address, bytes32) external view returns (bytes32);
}
```

EAS 쪽은 표준 `getAttestation(bytes32 uid)` → `Attestation` 구조체
(`uid, schema, time, expirationTime, revocationTime, refUID, recipient, attester, revocable, data`)

### 2.5 온체인 게이팅 — GIWA 공식 예제 (그대로 사용 가능)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IDojangScroll {
    function isVerified(address addr, bytes32 attesterId) external view returns (bool);
}

abstract contract VerifiedAddressAccessControl {
    address internal constant DOJANG_SCROLL = 0xd5077b67dcb56caC8b270C7788FC3E6ee03F17B9;
    // keccak256("dojang.dojangattesterids.upbitkorea")
    bytes32 internal constant ATTESTER_ID = 0xd99b42e778498aa3c9c1f6a012359130252780511687a35982e8e52735453034;

    error NotVerified();

    modifier onlyVerified() {
        if (!IDojangScroll(DOJANG_SCROLL).isVerified(msg.sender, ATTESTER_ID)) {
            revert NotVerified();
        }
        _;
    }
}
```

### 2.6 오프체인 조회 (viem)

```ts
import { createPublicClient, http } from "viem";
import { giwaSepolia } from "viem/chains";   // ⭐ viem@^2.38.0에 내장

export const publicClient = createPublicClient({
  chain: giwaSepolia,
  transport: http(),
});

// 1) DojangScroll.isVerified(address, attesterId) → bool
// 2) DojangScroll.getVerifiedAddressAttestationUid(address, attesterId) → uid
// 3) EAS.getAttestation(uid) → 메타데이터(만료 등)
```

### 2.7 ⭐ 발행자(attester) 참여 가능

> **"Dojang 서비스 발행자로 참여하고 싶은가요? buidl@giwa.io 로 문의해주세요."**

**우리가 Dojang attester로 참여 신청할 수 있다.**
그러면 Naru의 캠페인 성과 어테스테이션이 **GIWA 공식 신뢰 레이어의 일부**가 된다.

- 심사 우대 항목 "GIWA 생태계 이해 기반 네이티브 빌더"에 정면 부합
- 포지셔닝이 *"GIWA에 배포했습니다"* → *"GIWA의 신뢰 레이어를 확장합니다"* 로 격상
- **문의 메일 발송 자체가 신청서에 쓸 수 있는 액션** → M1 마일스톤에 배치

### 2.8 ⚠️ 한계

**Dojang Verified Address는 업비트 KYC 기반이라 해외 인플루언서에게 적용되지 않는다.**
→ 브랜드 측(한국 법인/개인) 검증에만 사용. 해외 인플루언서 측은 플랫폼 OAuth로 대체.

---

## 3. 오라클 (외부 2종)

| 제공자 | 데이터 | GIWA 테스트넷 주소 | 비고 |
|---|---|---|---|
| **RedStone** | 300+ 피드, RWA·USDC·USDT·USDe 등. Push/Pull 모델 | 문서 미기재 | **GIWA 빌더 무료.** 추가 자산은 Discord 요청 |
| **Pyth** | 주식·ETF·원자재·FX·크립토, 400ms 갱신 | `0x2880aB155794e7179c9eE2e38200202908C17B43` | 퍼미션리스 접근, feed ID로 조회 |

RedStone은 2025-11-19 GIWA 퍼블릭 테스트넷에 Push 오라클 배포(ETH/USD, BTC/USD 시작).

### Naru에서의 용도
**성과 검증에는 쓰지 않는다.** 게시·전환은 가격 데이터가 아니다.
→ **KRW/USD 환율**이 필요할 때만 사용 (브랜드는 원화 예치, 인플루언서 단가는 USD 기준 협상인 경우).
→ 이것도 "GIWA 인프라 활용"으로 신청서에 기재 가능.

---

## 4. ⚠️ Paymaster / Account Abstraction

**GIWA 문서에 전용 페이지가 없다.** (llms.txt 인덱스 확인 결과 부재)

뉴스에서 언급된 "원화 스테이블코인만으로 가스 지불" 기능은 **계획 단계 언급**으로 보이며, 현재 가용 여부는 **미확인**.

### 대응
Naru 설계는 **인플루언서가 트랜잭션을 한 번도 보내지 않는 구조**라 의존도가 낮다.
- 게시 URL 제출 = 오프체인 (웹)
- 지급 = 백엔드가 **push**로 실행
- 인플루언서는 **주소만 있으면 됨**, 출금할 때만 트랜잭션 필요

→ 신청서 표현: **"Paymaster 가용 시 연동, 미가용 시 백엔드 릴레이"** 로 양쪽 다 명시.

---

## 5. 기타 GIWA 스택

| 항목 | 내용 |
|---|---|
| 체인 | OP Stack 기반 Ethereum L2 (Dunamu/Upbit) |
| 테스트넷 | **GIWA Sepolia**, chainId **91342** |
| 익스플로러 | https://sepolia-explorer.giwa.io (Blockscout) |
| Faucet | https://faucet.giwa.io/ |
| GitHub | https://github.com/giwa-io |
| viem | `giwaSepolia` 체인 **내장** (viem ^2.38.0) |
| 개발 도구 문서 | Foundry / Hardhat / Remix 모두 제공 |
| 기타 | Flashblocks(고속 블록), Upbit Web3 Names(up.id), OnchainVerifiable |

---

## 6. Naru 아키텍처 반영

```
                    ┌──────────────────────────────────┐
                    │  EAS  0x4200...0021               │
                    │  ├ Dojang 스키마 (업비트 발급)     │
                    │  └ Naru 스키마 2종 (신규 등록)     │
                    └───────────▲──────────────────────┘
                                │ attest()
┌───────────────────────────────┴──────────────────────┐
│  Naru Attestor Service                                │
│   PostChecker · ShopifyClient · Snapshotter · Signer  │
└───────────────────────────────┬──────────────────────┘
                                │ attestation UID
                    ┌───────────▼──────────────────────┐
                    │  CampaignEscrow.sol               │
                    │  getAttestation(uid) → 검증 → 지급 │
                    │  + IDojangScroll.isVerified()     │
                    └───────────────────────────────────┘
      RedStone / Pyth ──→ KRW/USD (필요 시)
```

### 등록할 EAS 스키마 2종 (초안)

```
CampaignPostProof
  bytes32 campaignId
  address influencer
  bytes32 postUrlHash
  uint64  observedAt
  uint64  heldUntil

CampaignConversionProof
  bytes32 campaignId
  address influencer
  bytes32 discountCodeHash
  uint256 conversions
  bytes32 snapshotHash        // 원본 API 응답 해시
  uint64  windowEnd
  (refUID → CampaignPostProof 참조)
```

### 자체 EIP-712 대신 EAS를 쓰는 이유
1. **GIWA 네이티브 패턴** — Dojang이 이미 EAS 기반. 심사 우대 직결
2. **이식 가능한 성과 이력** — 우리 서비스와 독립적으로 영구 존재 (차별화 2번의 구현체)
3. **revocation 무료** — 사후 사기 발견 시 취소 가능
4. **refUID** — 전환 증명이 게시 증명을 참조하는 체인 구성
5. 표준이라 인덱싱·검증 도구 생태계 활용 가능

---

## 7. 확인 필요 (M1)

| # | 항목 | 방법 |
|---|---|---|
| 1 | GIWA Sepolia에서 EAS·SchemaRegistry 실제 동작 (스키마 등록 트랜잭션) | 직접 등록 테스트 |
| 2 | Dojang 스키마 UID 목록 | buidl@giwa.io 문의 |
| 3 | **Dojang attester 참여 요건·절차** | buidl@giwa.io 문의 ⭐ |
| 4 | Paymaster 가용 여부 | buidl@giwa.io 문의 |
| 5 | GIWA 메인넷 여부 및 원화 스테이블코인 일정 | 공식 채널 |

---

## 8. 출처

- Dojang 개요 — https://docs.giwa.io/giwa-ecosystem/dojang
- Verified Address 구현 가이드 (주소·ABI·예제코드) — https://docs.giwa.io/giwa-ecosystem/dojang/verified-address
- 오라클 (RedStone·Pyth) — https://docs.giwa.io/tools/oracles
- 문서 인덱스 — https://docs.giwa.io/llms.txt
- GIWA 연결 정보 — https://docs.giwa.io/get-started/connect-to-giwa
- GIWA 컨트랙트 — https://docs.giwa.io/network-information/contracts
- RedStone GIWA 테스트넷 런칭 — https://blog.redstone.finance/2025/11/19/redstone-launches-on-giwa-testnet-enabling-high-security-feeds-on-upbits-l2/
- OP Stack 프리디플로이 사양 — https://specs.optimism.io/protocol/predeploys.html
