import { Module } from '@nestjs/common';
import { SalesContractsController } from './sales-contracts.controller';
import { SalesContractsService } from './sales-contracts.service';
import { DossierModule } from '../document-dossier/dossier.module';

@Module({ imports: [DossierModule], controllers: [SalesContractsController], providers: [SalesContractsService], exports: [SalesContractsService] })
export class SalesContractsModule {}
