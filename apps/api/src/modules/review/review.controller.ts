import { Controller, Get, Query, Injectable, Module } from '@nestjs/common';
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

  private async resolveDay(date?: string) {
    if (date) {
      const d = await this.dayRepo.findOne({ where: { date } });
      if (d) return d;
    }
    const list = await this.dayRepo.find({ order: { date: 'DESC' }, take: 1 });
    return list[0];
  }

  async getDays() {
    return this.dayRepo.find({ order: { date: 'DESC' } });
  }

  async getAgents() {
    return this.agentRepo.find({ where: { enabled: true }, order: { sort: 'ASC' } });
  }

  async getOverview(date?: string) {
    const day = await this.resolveDay(date);
    const days = await this.getDays();
    return { agents: await this.getAgents(), day, days };
  }

  async getAttributions(date?: string) {
    const day = await this.resolveDay(date);
    return this.attrRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getTopics(date?: string) {
    const day = await this.resolveDay(date);
    const list = await this.topicRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
    for (const t of list) t.timelines = await this.timelineRepo.find({ where: { topicId: t.id } });
    return list;
  }

  async getTimeline(date?: string) {
    const topics = await this.getTopics(date);
    return topics.flatMap(t => t.timelines.map(x => ({ ...x, topicName: t.name })));
  }

  async getAttention(date?: string) {
    const day = await this.resolveDay(date);
    return this.newsRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getOverseas(date?: string) {
    const day = await this.resolveDay(date);
    return {
      indices: await this.indexRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
      sectors: await this.sectorRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
    };
  }

  async getRisk(date?: string) {
    const day = await this.resolveDay(date);
    return this.riskRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getFactors(date?: string) {
    const day = await this.resolveDay(date);
    return this.factorRepo.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async getLedger(date?: string) {
    const qb = this.runRepo.createQueryBuilder('r')
      .leftJoinAndSelect('r.tradeDay', 'd')
      .orderBy('r.id', 'DESC').take(50);
    if (date) qb.where('d.date = :date', { date });
    return qb.getMany();
  }
}

@Controller('api')
export class ReviewController {
  constructor(private readonly svc: ReviewService) {}

  @Get('days') days() { return this.svc.getDays(); }
  @Get('overview') overview(@Query('date') date?: string) { return this.svc.getOverview(date); }
  @Get('agents') agents() { return this.svc.getAgents(); }
  @Get('attributions') attributions(@Query('date') date?: string) { return this.svc.getAttributions(date); }
  @Get('topics') topics(@Query('date') date?: string) { return this.svc.getTopics(date); }
  @Get('timeline') timeline(@Query('date') date?: string) { return this.svc.getTimeline(date); }
  @Get('attention') attention(@Query('date') date?: string) { return this.svc.getAttention(date); }
  @Get('overseas') overseas(@Query('date') date?: string) { return this.svc.getOverseas(date); }
  @Get('risk') risk(@Query('date') date?: string) { return this.svc.getRisk(date); }
  @Get('factors') factors(@Query('date') date?: string) { return this.svc.getFactors(date); }
  @Get('ledger') ledger(@Query('date') date?: string) { return this.svc.getLedger(date); }
}

@Module({
  imports: [TypeOrmModule.forFeature([TradeDay, Agent, Attribution, Topic, TopicTimeline,
    NewsItem, OverseasIndex, Sector, RiskItem, FactorRecord, LedgerRun])],
  controllers: [ReviewController],
  providers: [ReviewService],
  exports: [ReviewService],
})
export class ReviewModule {}
