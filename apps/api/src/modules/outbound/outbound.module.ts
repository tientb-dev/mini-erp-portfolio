import { Module } from '@nestjs/common';
import { GiService } from './gi.service';
import { GirService } from './gir.service';
import { OutboundController } from './outbound.controller';
import { DossierModule } from '../document-dossier/dossier.module';

@Module({ imports: [DossierModule], controllers: [OutboundController], providers: [GirService, GiService], exports: [GirService, GiService] })
export class OutboundModule {}
