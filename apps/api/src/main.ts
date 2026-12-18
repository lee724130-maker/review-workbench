import { NestFactory } from '@nestjs/core';
import { AppDataSource } from './data-source';
import { seed } from './seed';
import { AppModule } from './app.module';

async function bootstrap() {
  await AppDataSource.initialize();
  await seed(AppDataSource);
  await AppDataSource.destroy();

  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: '*' });
  const port = Number(process.env.PORT || 3001);
  await app.listen(port);
  console.log(`[api] running on http://127.0.0.1:${port}`);
}
bootstrap();
