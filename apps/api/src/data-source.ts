import 'dotenv/config';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities';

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
