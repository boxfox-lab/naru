/**
 * PM2 배포 설정 — NARU 색인 서버
 *
 * Jenkins 잡 `naru-backend` 가 `cd $WORKSPACE/backend` 후 이 파일로 기동한다.
 * 그래서 cwd 를 절대경로로 박지 않고 `process.cwd()` 를 쓴다.
 *
 * ⚠️ **`instances: 1` 을 올리지 말 것.** 색인기가 프로세스마다 돌면 같은 구간을
 * 여럿이 읽어 요청 수가 배수로 늘어나는데, GIWA 가 막는 것이 요청 수다
 * (24초 162건). Redis 잠금이 있으면 안전하지만 `REDIS_URL` 이 비어 있으면
 * 잠금이 프로세스 안에만 산다.
 *
 * ⚠️ **환경 변수는 Jenkins 가 주입한다.** 여기에 비밀을 적지 않는다.
 * 새 변수를 추가하면 Jenkins 잡 설정에도 같이 넣어야 한다 — 한쪽만 고치면
 * 배포 서버에서만 조용히 비어 있다.
 */
module.exports = {
  apps: [
    {
      name: "naru-backend",
      cwd: process.cwd(),
      script: "dist/main.js",
      instances: 1,
      exec_mode: "fork",
      wait_ready: false,
      listen_timeout: 20000,
      kill_timeout: 10000,
      env: {
        NODE_ENV: "production",
        PORT: 3170,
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
