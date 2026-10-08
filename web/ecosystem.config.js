/**
 * PM2 배포 설정 — naru.compounding.co.kr
 *
 * Jenkins 잡 `naru-frontend`가 `cd $WORKSPACE/web` 후 이 파일로 기동한다.
 * 그래서 cwd를 절대경로로 박지 않고 `process.cwd()`를 쓴다 (워크스페이스가 바뀌어도 따라간다).
 *
 * 포트 3160은 nginx가 `naru.compounding.co.kr → 127.0.0.1:3160`으로 프록시하는 값이다.
 * 바꾸려면 portman에서 nginx location도 같이 고쳐야 한다:
 *   PUT /nginx/sites/naru.compounding.co.kr
 */
module.exports = {
  apps: [
    {
      name: "naru",
      cwd: process.cwd(),
      // cluster 모드로 무중단 배포(pm2 reload)를 하려면 PM2 가 Node 스크립트를 직접 포크해야 한다.
      // script: "npm" 이면 npm → next 로 한 단계 더 들어가서 cluster 가 프로세스를 관리하지 못한다.
      script: "./node_modules/next/dist/bin/next",
      args: "start -p 3160",
      // ⚠️ 1 을 올리지 말 것. 지급 경로의 잠금(`lib/server/locks.ts`)과 초대 중복 방지
      // (`missions.ts` 의 `issued`)는 프로세스 안에만 산다. 둘로 띄우면 같은 글의 초대가 두 워커에서
      // 동시에 나갈 수 있고, 무제한 초대 항목에는 체인 상한이라는 마지막 방어선도 없다.
      instances: 1,
      exec_mode: "cluster",
      // 새 워커가 listen 을 시작하면 준비된 것으로 본다(next 는 ready 신호를 보내지 않는다).
      wait_ready: false,
      listen_timeout: 20000,
      kill_timeout: 5000,
      env: {
        NODE_ENV: "production",
        PORT: 3160,
        // 색인 서버(backend/, 같은 서버의 127.0.0.1:3170). 서버 쪽에서만 부르는 값이라
        // NEXT_PUBLIC_ 이 아니고 빌드에 박히지도 않는다 — 실행 때 읽는다.
        //
        // ⚠️ **비어 있으면 순위표가 RPC 로 되돌아간다.** 그 경로는 전 구간을 580덩이로
        // 훑어 60초가 걸리고 8초 제한에 걸려 "못 읽음" 으로 굳는다 (2026-10-07 측정).
        // Jenkins 잡의 .env.local 이 아니라 여기 두는 이유: 잡 설정을 고치려면 Jenkins
        // 를 재시작해야 하는데 같은 Jenkins 에 다른 프로젝트 잡이 60여 개 있다.
        INDEXER_URL: "http://127.0.0.1:3170",
      },
      error_file: "./logs/pm2-error.log",
      out_file: "./logs/pm2-out.log",
      log_file: "./logs/pm2-combined.log",
      time: true,
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
    },
  ],
};
