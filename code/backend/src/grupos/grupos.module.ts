import { Module } from '@nestjs/common';
import { ExternalDependenciesModule } from '../external-dependencies/external-dependencies.module.js';
import { CalendarioController } from './calendario.controller.js';
import { GruposController } from './grupos.controller.js';
import { GruposService } from './grupos.service.js';
import { M3AutorizacionGuard } from './guards/m3-autorizacion.guard.js';
import { HorariosController } from './horarios.controller.js';
import { ProfesoresGrupoController } from './profesores.controller.js';
import { GruposRepository } from './repositories/grupos.repository.js';

@Module({
  imports: [ExternalDependenciesModule],
  controllers: [
    GruposController,
    ProfesoresGrupoController,
    HorariosController,
    CalendarioController,
  ],
  providers: [GruposRepository, M3AutorizacionGuard, GruposService],
  exports: [GruposService, GruposRepository],
})
export class GruposModule {}
