/**
 * 이름 하나에 하나씩 도는 잠금.
 *
 * **왜 필요한가.** 계정 인증은 "이미 묶였는지 본다 → 체인에 적는다" 두 걸음인데,
 * 두 번째 걸음이 트랜잭션 영수증까지 기다리느라 수 초 걸린다. 그 사이에 같은
 * 계정으로 다른 지갑이 들어오면 둘 다 첫 걸음을 통과한다 — 아직 채굴 전이라
 * 색인에 없기 때문이다. 그러면 한 계정이 두 지갑에 묶이고, 같은 게시물로 1인당
 * 상한을 두 번 받는다.
 *
 * ⚠️ **한 프로세스 안에서만 유효하다.** PM2 를 cluster 로 띄우면 프로세스마다
 * 잠금이 따로 돈다. 그래서 부르는 쪽은 잠금 안에서 색인을 새로 읽어(체인을 직접
 * 다시 물어) 창을 트랜잭션 채굴 시간만큼으로 줄인다. 완전히 닫으려면 컨트랙트가
 * 계정 하나를 한 주소에만 허용해야 한다 — 그건 스키마 변경이라 여기 밖의 일이다.
 */

/*
 * `globalThis` 에 둔다 — Next 는 `instrumentation`(봇 이벤트 소비자)과 `pages/api` 를 따로 묶어 모듈이 두 벌 생길 수 있다.
 * 그러면 이벤트 경로와 버튼 경로가 서로 다른 잠금을 잡아 같은 계정을 동시에 적립한다 (2026-10-15 리뷰 H1)
 */
const g = globalThis as {__naruLocks?: Map<string, Promise<void>>};
const held = (g.__naruLocks ??= new Map<string, Promise<void>>());

/**
 * 같은 이름의 작업을 줄 세운다. 다른 이름끼리는 그대로 나란히 돈다.
 *
 * 앞 작업이 던져도 뒤 작업은 돈다 — 실패한 인증이 다음 사람을 막지 않는다.
 */
export function withLock<T>(name: string, run: () => Promise<T>): Promise<T> {
  const previous = held.get(name) ?? Promise.resolve();
  const next = previous.then(run, run);

  /* 줄에는 성공·실패를 지운 판을 세워 둔다. 실패가 뒤로 번지면 안 된다 */
  const queued = next.then(
    () => undefined,
    () => undefined,
  );
  held.set(name, queued);
  /* 줄이 비면 자리를 지운다. 안 지우면 핸들마다 항목이 영원히 쌓인다 */
  void queued.then(() => {
    if (held.get(name) === queued) held.delete(name);
  });

  return next;
}

/** 여러 이름을 한꺼번에 잠근다. 항상 같은 순서로 잡아 교착을 막는다 */
export function withLocks<T>(names: string[], run: () => Promise<T>): Promise<T> {
  const sorted = [...new Set(names)].sort().reverse();
  return sorted.reduce<() => Promise<T>>((inner, name) => () => withLock(name, inner), run)();
}
