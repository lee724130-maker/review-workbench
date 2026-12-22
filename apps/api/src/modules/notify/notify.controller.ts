import { Controller, Get, Post, Param, Body, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotifyChannel, NotifyLog } from '../../entities';
import { NotifyService } from './notify.service';

@Controller('api/notify')
export class NotifyController {
  constructor(private readonly svc: NotifyService) {}

  @Get('channels') list() { return this.svc.listChannels(); }
  @Post('channel') add(@Body() b: { name: string; type: string; webhook: string; keywords?: string[] }) {
    return this.svc.addChannel(b.name, b.type, b.webhook, b.keywords || []);
  }
  @Post('channel/:id/toggle') toggle(@Param('id') id: number, @Body() b: { enabled: boolean }) {
    return this.svc.toggleChannel(Number(id), b.enabled);
  }
  @Post('channel/:id/remove') remove(@Param('id') id: number) { return this.svc.removeChannel(Number(id)); }
  @Post('channel/:id/test') test(@Param('id') id: number) { return this.svc.testChannel(Number(id)); }
  @Get('logs') logs() { return this.svc.getLogs(); }
}

@Module({
  imports: [TypeOrmModule.forFeature([NotifyChannel, NotifyLog])],
  controllers: [NotifyController],
  providers: [NotifyService],
  exports: [NotifyService],
})
export class NotifyModule {}
