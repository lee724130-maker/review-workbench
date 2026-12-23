import { Controller, Get, Query, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewsFeed } from '../../entities';
import { InsightsService } from './insights.service';

@Controller('api/insights')
export class InsightsController {
  constructor(private readonly svc: InsightsService) {}

  @Get('overview') overview() { return this.svc.overview(); }

  @Get('topic-heat') topicHeat() { return this.svc.topicHeat(); }
  @Get('risk-radar') riskRadar() { return this.svc.riskRadar(); }
  @Get('platform-diff') platformDiff() { return this.svc.platformDiff(); }

  @Get('attribution-evidence') attributionEvidence(@Query('date') date?: string) {
    return this.svc.attributionEvidence(date);
  }
  @Get('daily-brief') dailyBrief(@Query('refresh') refresh?: string) { return this.svc.dailyBrief(refresh === '1' || refresh === 'true'); }
  @Get('topic-evidence') topicEvidence(@Query('topic') topic: string) {
    return this.svc.topicEvidence(topic);
  }

  @Get('news-factors') newsFactors() { return this.svc.newsFactors(); }
  @Get('event-threads') eventThreads() { return this.svc.eventThreads(); }
  @Get('event-cluster') eventCluster() { return this.svc.eventCluster(); }
  @Get('lead-lag') leadLag() { return this.svc.leadLag(); }
  @Get('report') report(@Query('topic') topic: string) { return this.svc.report(topic || ''); }
}

@Module({
  imports: [TypeOrmModule.forFeature([NewsFeed])],
  controllers: [InsightsController],
  providers: [InsightsService],
  exports: [InsightsService],
})
export class InsightsModule {}
