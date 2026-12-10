import { Module } from '@nestjs/common';
import { DossierModule } from '../document-dossier/dossier.module';
import { InboundController } from './inbound.controller';
import { InboundService } from './inbound.service';
import { GrrService } from './grr.service';

@Module({ imports: [DossierModule], controllers: [InboundController], providers: [InboundService, GrrService], exports: [InboundService] })
export class InboundModule {}
