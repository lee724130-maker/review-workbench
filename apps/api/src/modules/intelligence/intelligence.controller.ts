import { Controller, Get, Post, Body, Query, Param, Module } from '@nestjs/common';
import { IntelligenceService } from './intelligence.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewsFeed, WatchItem, Alert, SourceHealth } from '../../entities';
import { NotifyModule } from '../notify/notify.controller';

@Controller('api/intel')
export class IntelligenceController {
  constructor(private readonly svc: IntelligenceService) {}

  @Get('feed') feed(
    @Query('limit') limit?: string,
    @Query('category') category?: string,
    @Query('source') source?: string,
  ) {
    return this.svc.getFeed(Number(limit) || 60, category, source);
  }
  @Get('sources') sources() { return this.svc.getSources(); }
  @Get('rsshub') rsshub() { return this.svc.getRsshub(); }
  @Post('source/:id/toggle') toggleSource(
    @Param('id') id: string,
    @Body() b: { enabled: boolean },
  ) {
    return this.svc.toggleSource(id, b.enabled === true);
  }
  @Post('fetch') fetch() { return this.svc.fetchOnce(); }
  @Get('quality') quality() { return this.svc.getQuality(); }
  @Get('dedup-test') dedupTest() { return this.svc.getDedupSelfTest(); }

  @Get('news/:id') news(@Param('id') id: string) { return this.svc.getNewsById(Number(id)); }
  @Get('watchlist') watchlist() { return this.svc.getWatchlist(); }
  @Post('watch') addWatch(@Body() b: { keyword: string; type?: string; note?: string }) {
    return this.svc.addWatch(b.keyword.trim(), b.type || '题材', b.note || '');
  }
  @Post('watch/:id/toggle') toggle(@Param('id') id: number, @Body() b: { enabled: boolean }) {
    return this.svc.toggleWatch(Number(id), b.enabled);
  }
  @Post('watch/:id/remove') remove(@Param('id') id: number) { return this.svc.removeWatch(Number(id)); }

  @Get('alerts') alerts(@Query('limit') limit?: string) { return this.svc.getAlerts(Number(limit) || 50); }
  @Get('alerts/unread') unread() { return this.svc.unreadCount().then(n => ({ count: n })); }
  @Post('alerts/:id/read') read(@Param('id') id: number) { return this.svc.readAlert(Number(id)); }
  @Post('alerts/read-all') readAll() { return this.svc.readAllAlerts(); }
}

@Module({
  imports: [TypeOrmModule.forFeature([NewsFeed, WatchItem, Alert, SourceHealth]), NotifyModule],
  controllers: [IntelligenceController],
  providers: [IntelligenceService],
})
export class IntelligenceModule {}
