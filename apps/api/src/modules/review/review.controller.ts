import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Agent, TradeDay, Attribution, Topic, TopicTimeline, NewsItem,
  OverseasIndex, Sector, RiskItem, FactorRecord, LedgerRun,
} from '../../entities';

@Injectable()
export class ReviewService {
  constructor(
    @InjectRepository(TradeDay) private dayRepo: Repository<TradeDay>,
    @InjectRepository(Agent) private agentRepo: Repository<Agent>,
    @InjectRepository(Attribution) private attrRepo: Repository<Attribution>,
    @InjectRepository(Topic) private topicRepo: Repository<Topic>,
    @InjectRepository(TopicTimeline) private timelineRepo: Repository<TopicTimeline>,
    @InjectRepository(NewsItem) private newsRepo: Repository<NewsItem>,
    @InjectRepository(OverseasIndex) private indexRepo: Repository<OverseasIndex>,
    @InjectRepository(Sector) private sectorRepo: Repository<Sector>,
    @InjectRepository(RiskItem) private riskRepo: Repository<RiskItem>,
    @InjectRepository(FactorRecord) private factorRepo: Repository<FactorRecord>,
    @InjectRepository(LedgerRun) private runRepo: Repository<LedgerRun>,
  ) {}

  private async latestDay() {
    const d = await this.dayRepo.find({ order: { date: 'DESC' }, take: 1 });
    return d[0];
  }

  async getAgents() {
    return this.agentRepo.find({ where: { enabled: true }, order: { sort: 'ASC' } });
  }

  async getOverview() {
    return {
      agents: await this.getAgents(),
      day: await this.latestDay(),
    };
  }

  async getAttributions() {
    const day = await this.latestDay();
    return this.attrRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getTopics() {
    const day = await this.latestDay();
    const list = await this.topicRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
    for (const t of list) t.timelines = await this.timelineRepo.find({ where: { topicId: t.id } });
    return list;
  }

  async getTimeline() {
    const topics = await this.getTopics();
    return topics.flatMap(t => t.timelines.map(x => ({ ...x, topicName: t.name })));
  }

  async getAttention() {
    const day = await this.latestDay();
    return this.newsRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getOverseas() {
    const day = await this.latestDay();
    return {
      indices: await this.indexRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
      sectors: await this.sectorRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
    };
  }

  async getRisk() {
    const day = await this.latestDay();
    return this.riskRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getFactors() {
    const day = await this.latestDay();
    return this.factorRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getLedger() {
    return this.runRepo.find({ order: { id: 'DESC' }, take: 20 });
  }
}

@Controller('api')
export class ReviewController {
  constructor(private readonly svc: ReviewService) {}

  @Get('overview') overview() { return this.svc.getOverview(); }
  @Get('agents') agents() { return this.svc.getAgents(); }
  @Get('attributions') attributions() { return this.svc.getAttributions(); }
  @Get('topics') topics() { return this.svc.getTopics(); }
  @Get('timeline') timeline() { return this.svc.getTimeline(); }
  @Get('attention') attention() { return this.svc.getAttention(); }
  @Get('overseas') overseas() { return this.svc.getOverseas(); }
  @Get('risk') risk() { return this.svc.getRisk(); }
  @Get('factors') factors() { return this.svc.getFactors(); }
  @Get('ledger') ledger() { return this.svc.getLedger(); }
}

@Module({
  imports: [TypeOrmModule.forFeature([TradeDay, Agent, Attribution, Topic, TopicTimeline,
    NewsItem, OverseasIndex, Sector, RiskItem, FactorRecord, LedgerRun])],
  controllers: [ReviewController],
  providers: [ReviewService],
  exports: [ReviewService],
})
export class ReviewModule {}
