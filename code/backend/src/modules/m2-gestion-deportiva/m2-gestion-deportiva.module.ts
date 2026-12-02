import { Module } from '@nestjs/common';
import { AsociacionesController } from './controllers/asociaciones.controller.js';
import { NivelesController } from './controllers/niveles.controller.js';
import { PerfilesPatinadorController } from './controllers/perfiles-patinador.controller.js';
import { NivelActualController } from './controllers/nivel-actual.controller.js';
import { AsociacionesRepository } from './repositories/asociaciones.repository.js';
import { NivelesRepository } from './repositories/niveles.repository.js';
import { PerfilesPatinadorRepository } from './repositories/perfiles-patinador.repository.js';
import { NivelActualRepository } from './repositories/nivel-actual.repository.js';
import { AsociacionesService } from './services/asociaciones.service.js';
import { NivelesService } from './services/niveles.service.js';
import { PerfilesPatinadorService } from './services/perfiles-patinador.service.js';
import { NivelActualService } from './services/nivel-actual.service.js';

@Module({
  controllers: [PerfilesPatinadorController, AsociacionesController, NivelesController, NivelActualController],
  providers: [
    PerfilesPatinadorService,
    PerfilesPatinadorRepository,
    AsociacionesService,
    AsociacionesRepository,
    NivelesService,
    NivelesRepository,
    NivelActualService,
    NivelActualRepository,
  ],
  exports: [PerfilesPatinadorService, AsociacionesService, NivelesService, NivelActualService],
})
export class M2GestionDeportivaModule {}
