import { Module } from '@nestjs/common';
import { NivelesRepository } from '../modules/m2-gestion-deportiva/repositories/niveles.repository.js';
import { G4SedesCarteraDbAdapter } from './adapters/g4-sedes-cartera.db.adapter.js';
import { G4SedesCarteraMockAdapter } from './adapters/g4-sedes-cartera.mock.adapter.js';
import { M1UsuariosDbAdapter } from './adapters/m1-usuarios.db.adapter.js';
import { M1UsuariosMockAdapter } from './adapters/m1-usuarios.mock.adapter.js';
import { M2DeportivoDbAdapter } from './adapters/m2-deportivo.db.adapter.js';
import { M2DeportivoMockAdapter } from './adapters/m2-deportivo.mock.adapter.js';
import { M4CompetenciasDbAdapter } from './adapters/m4-competencias.db.adapter.js';
import { M4CompetenciasMockAdapter } from './adapters/m4-competencias.mock.adapter.js';
import { M6PersonalDbAdapter } from './adapters/m6-personal.db.adapter.js';
import { M6PersonalMockAdapter } from './adapters/m6-personal.mock.adapter.js';
import {
  PUERTO_G4_SEDES_CARTERA,
  PUERTO_M1_USUARIOS,
  PUERTO_M2_DEPORTIVO,
  PUERTO_M4_COMPETENCIAS,
  PUERTO_M6_PERSONAL,
} from './interfaces/external-dependencies.interfaces.js';

const forzarMocks = process.env.USE_MOCK_DEPENDENCIES === 'true';

@Module({
  providers: [
    NivelesRepository,
    M1UsuariosMockAdapter,
    M1UsuariosDbAdapter,
    M2DeportivoMockAdapter,
    M2DeportivoDbAdapter,
    G4SedesCarteraMockAdapter,
    G4SedesCarteraDbAdapter,
    M4CompetenciasMockAdapter,
    M4CompetenciasDbAdapter,
    M6PersonalMockAdapter,
    M6PersonalDbAdapter,
    {
      provide: PUERTO_M1_USUARIOS,
      useExisting: forzarMocks ? M1UsuariosMockAdapter : M1UsuariosDbAdapter,
    },
    {
      provide: PUERTO_M2_DEPORTIVO,
      useExisting: forzarMocks ? M2DeportivoMockAdapter : M2DeportivoDbAdapter,
    },
    {
      provide: PUERTO_G4_SEDES_CARTERA,
      useExisting: forzarMocks
        ? G4SedesCarteraMockAdapter
        : G4SedesCarteraDbAdapter,
    },
    {
      provide: PUERTO_M4_COMPETENCIAS,
      useExisting: forzarMocks
        ? M4CompetenciasMockAdapter
        : M4CompetenciasDbAdapter,
    },
    {
      provide: PUERTO_M6_PERSONAL,
      useExisting: forzarMocks ? M6PersonalMockAdapter : M6PersonalDbAdapter,
    },
  ],
  exports: [
    PUERTO_M1_USUARIOS,
    PUERTO_M2_DEPORTIVO,
    PUERTO_G4_SEDES_CARTERA,
    PUERTO_M4_COMPETENCIAS,
    PUERTO_M6_PERSONAL,
    M1UsuariosDbAdapter,
    M1UsuariosMockAdapter,
    M2DeportivoDbAdapter,
    M2DeportivoMockAdapter,
    G4SedesCarteraDbAdapter,
    G4SedesCarteraMockAdapter,
    M4CompetenciasDbAdapter,
    M4CompetenciasMockAdapter,
    M6PersonalDbAdapter,
    M6PersonalMockAdapter,
  ],
})
export class ExternalDependenciesModule {}
