/**
 * LLM 产物持久化缓存（数据库 ai_cache 表）
 * 设计目的：AI 解读/研判/晨报/点评一旦生成就长期复用，只有用户点「重新生成」（refresh=true）才真正调用模型扣 token。
 * 与内存缓存的区别：后端进程重启、切标签、刷新页面都不会丢失缓存，杜绝重复消耗 token。
 */
import { Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiCache } from '../../entities';

@Injectable()
export class AiCacheService {
  constructor(@InjectRepository(AiCache) private repo: Repository<AiCache>) {}

  /** 读取缓存，命中返回 { ...data, cached: true } */
  async get(key: string): Promise<any | null> {
    const row = await this.repo.findOne({ where: { cacheKey: key } });
    if (!row) return null;
    try {
      return { ...JSON.parse(row.payloadJson), cached: true };
    } catch {
      return null;
    }
  }

  /** 仅当 generator === 'llm' 时持久化（规则降级版不缓存，避免失败/降级稿长期占位） */
  async set(key: string, data: any): Promise<void> {
    if (data?.generator !== 'llm') return;
    const now = new Date().toISOString();
    const existing = await this.repo.findOne({ where: { cacheKey: key } });
    if (existing) {
      existing.payloadJson = JSON.stringify(data);
      existing.updatedAt = now;
      await this.repo.save(existing);
    } else {
      await this.repo.save(this.repo.create({ cacheKey: key, payloadJson: JSON.stringify(data), createdAt: now, updatedAt: now }));
    }
  }

  /** 统一封装：非 refresh 直接返回已生成内容；仅 refresh 或首次生成时执行 fn */
  async resolve(key: string, refresh: boolean, fn: () => Promise<any>): Promise<any> {
    if (!refresh) {
      const hit = await this.get(key);
      if (hit) return hit;
    }
    const data = await fn();
    await this.set(key, data);
    return data;
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([AiCache])],
  providers: [AiCacheService],
  exports: [AiCacheService],
})
export class AiCacheModule {}
