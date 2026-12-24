import { Module, Controller, Post, Get, Body, Inject } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { AppDataSource } from './data-source';
import { getLlmStatus } from './modules/insights/llm-status';
import { ENTITIES, LedgerRun, TradeDay } from './entities';
import { seed } from './seed';
import { ReviewModule, ReviewService } from './modules/review/review.controller';
import { IntelligenceModule } from './modules/intelligence/intelligence.controller';
import { InsightsModule } from './modules/insights/insights.controller';
import { NotifyModule } from './modules/notify/notify.controller';
import { MarketModule } from './modules/market/market.service';
import { SignalsModule } from './modules/signals/signals.service';
import { ChatModule } from './modules/chat/chat.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Controller('api')
export class RunController {
  constructor(
    @InjectRepository(LedgerRun) private runs: Repository<LedgerRun>,
    @InjectRepository(TradeDay) private days: Repository<TradeDay>,
    private readonly review: ReviewService,
  ) {}

  @Post('run')
  async run() {
    const day = await this.days.find({ order: { date: 'DESC' }, take: 1 });
    const run = this.runs.create({
      tradeDayId: day[0].id,
      startedAt: new Date().toISOString(),
      status: 'running',
    });
    await this.runs.save(run);

    const [a, t, n, o, r, f] = await Promise.all([
      this.review.getAttributions(), this.review.getTopics(), this.review.getAttention(),
      this.review.getOverseas(), this.review.getRisk(), this.review.getFactors(),
    ]);
    const summary = {
      attributions: a.length, topics: t.length, news: n.length,
      indices: o.indices.length, risks: r.length, factors: f.length,
    };
    run.finishedAt = new Date().toISOString();
    run.status = 'done';
    run.summaryJson = JSON.stringify(summary);
    await this.runs.save(run);
    return { runId: run.id, status: 'done', summary };
  }

  @Get('llm/status')
  llmStatus() { return { ...getLlmStatus(), model: process.env.LLM_MODEL || '', baseUrl: process.env.LLM_BASE_URL || '' }; }

  @Post('sessions')
  async saveSession(@Body() body: { startedAt: string; finishedAt: string; events: any[] }) {
    const day = await this.days.find({ order: { date: 'DESC' }, take: 1 });
    const durationSec = Math.round((new Date(body.finishedAt).getTime() - new Date(body.startedAt).getTime()) / 1000);
    const run = this.runs.create({
      tradeDayId: day[0].id,
      startedAt: body.startedAt,
      finishedAt: body.finishedAt,
      status: 'session',
      summaryJson: JSON.stringify({ kind: 'session', durationSec, events: body.events || [] }),
    });
    await this.runs.save(run);
    return { sessionId: run.id, durationSec };
  }
}

@Module({
  imports: [
    ScheduleModule.forRoot(),
    TypeOrmModule.forRootAsync({
      useFactory: () => ({ ...AppDataSource.options, autoLoadEntities: true }),
    }),
    TypeOrmModule.forFeature([LedgerRun, TradeDay]),
    ReviewModule,
    IntelligenceModule,
    InsightsModule,
    NotifyModule,
    MarketModule,
    SignalsModule,
    ChatModule,
  ],
  controllers: [RunController],
  providers: [],
})
export class AppModule {}
