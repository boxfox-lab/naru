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
      script: "npm",
      args: "start",
      instances: 1,
      exec_mode: "fork",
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
