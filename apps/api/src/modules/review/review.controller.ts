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
    @InjectRepository(TradeDay) private day: Repository<TradeDay>,
    @InjectRepository(Agent) private agents: Repository<Agent>,
    @InjectRepository(Attribution) private attr: Repository<Attribution>,
    @InjectRepository(Topic) private topics: Repository<Topic>,
    @InjectRepository(TopicTimeline) private timeline: Repository<TopicTimeline>,
    @InjectRepository(NewsItem) private news: Repository<NewsItem>,
    @InjectRepository(OverseasIndex) private indices: Repository<OverseasIndex>,
    @InjectRepository(Sector) private sectors: Repository<Sector>,
    @InjectRepository(RiskItem) private risks: Repository<RiskItem>,
    @InjectRepository(FactorRecord) private factors: Repository<FactorRecord>,
    @InjectRepository(LedgerRun) private runs: Repository<LedgerRun>,
  ) {}

  private async latestDay() {
    const d = await this.day.find({ order: { date: 'DESC' }, take: 1 });
    return d[0];
  }

  async agents() {
    return this.agents.find({ where: { enabled: true }, order: { sort: 'ASC' } });
  }

  async overview() {
    return {
      agents: await this.agents(),
      day: await this.latestDay(),
    };
  }

  async attributions() {
    const day = await this.latestDay();
    return this.attr.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async topics() {
    const day = await this.latestDay();
    const list = await this.topics.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
    for (const t of list) t.timelines = await this.timeline.find({ where: { topicId: t.id } });
    return list;
  }

  async timeline() {
    const topics = await this.topics();
    return topics.flatMap(t => t.timelines.map(x => ({ ...x, topicName: t.name })));
  }

  async attention() {
    const day = await this.latestDay();
    return this.news.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async overseas() {
    const day = await this.latestDay();
    return {
      indices: await this.indices.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
      sectors: await this.sectors.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } }),
    };
  }

  async risk() {
    const day = await this.latestDay();
    return this.risks.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async factors() {
    const day = await this.latestDay();
    return this.factors.find({ where: { tradeDayId: day.id }, order: { sort: 'ASC' } });
  }

  async ledger() {
    return this.runs.find({ order: { id: 'DESC' }, take: 20 });
  }
}

@Controller('api')
export class ReviewController {
  constructor(private readonly svc: ReviewService) {}

  @Get('overview') overview() { return this.svc.overview(); }
  @Get('agents') agents() { return this.svc.agents(); }
  @Get('attributions') attributions() { return this.svc.attributions(); }
  @Get('topics') topics() { return this.svc.topics(); }
  @Get('timeline') timeline() { return this.svc.timeline(); }
  @Get('attention') attention() { return this.svc.attention(); }
  @Get('overseas') overseas() { return this.svc.overseas(); }
  @Get('risk') risk() { return this.svc.risk(); }
  @Get('factors') factors() { return this.svc.factors(); }
  @Get('ledger') ledger() { return this.svc.ledger(); }
}

@Module({
  imports: [TypeOrmModule.forFeature([TradeDay, Agent, Attribution, Topic, TopicTimeline,
    NewsItem, OverseasIndex, Sector, RiskItem, FactorRecord, LedgerRun])],
  controllers: [ReviewController],
  providers: [ReviewService],
  exports: [ReviewService],
})
export class ReviewModule {}
