import { Module } from '@nestjs/common';
import { DossierModule } from '../document-dossier/dossier.module';
import { InboundController } from './inbound.controller';
import { GrrService } from './grr.service';
import { GrService } from './gr.service';

@Module({ imports: [DossierModule], controllers: [InboundController], providers: [GrrService, GrService], exports: [GrService] })
export class InboundModule {}
