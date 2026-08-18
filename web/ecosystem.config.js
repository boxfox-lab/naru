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
      instances: 1,
      exec_mode: "cluster",
      // 새 워커가 listen 을 시작하면 준비된 것으로 본다(next 는 ready 신호를 보내지 않는다).
      wait_ready: false,
      listen_timeout: 20000,
      kill_timeout: 5000,
      env: {
        NODE_ENV: "production",
        PORT: 3160,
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
