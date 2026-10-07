import "reflect-metadata";
import {Logger, ValidationPipe} from "@nestjs/common";
import {NestFactory} from "@nestjs/core";
import {AppModule} from "./app.module";
import {PORT} from "@config/env";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {enableImplicitConversion: true},
    }),
  );

  /*
   * web(Next.js)만 부른다. 브라우저에서 직접 부르지 않으므로 CORS 를 열지 않는다 —
   * 열어야 할 날이 오면 허용 목록을 환경 변수로 받는다.
   */
  app.enableShutdownHooks();

  await app.listen(PORT, "127.0.0.1");
  new Logger("bootstrap").log(`색인 서버가 127.0.0.1:${PORT} 에서 듣는다`);
}

void bootstrap();
