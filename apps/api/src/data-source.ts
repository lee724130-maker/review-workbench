import * as dotenv from 'dotenv';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities';
import { repoRoot } from './paths';

// 显式加载仓库根目录的 .env（不依赖启动时的工作目录；已注入的环境变量优先，不被覆盖）
dotenv.config({ path: path.join(repoRoot(__dirname), '.env') });

export const AppDataSource = new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  username: process.env.DB_USER || 'review',
  password: process.env.DB_PASSWORD || 'review_pwd_2026',
  database: process.env.DB_NAME || 'review_workbench',
  extra: { allowPublicKeyRetrieval: true },
  entities: ENTITIES,
  synchronize: true,
  logging: false,
  charset: 'utf8mb4',
});
