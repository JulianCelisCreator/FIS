import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RequierePermiso } from '../common/auth/decoradores.js';
import {
  ActualizarEventoGlobalDto,
  CrearEventoGlobalDto,
} from './dto/create-horario.dto.js';
import { PermisoM3 } from './enums/permiso-m3.enum.js';
import { GruposService } from './grupos.service.js';
import { M3AutorizacionGuard } from './guards/m3-autorizacion.guard.js';

/**
 * Controlador de Calendario General e Integrado de la Escuela (HU-3.5).
 * Expone API-M3-05 en GET /api/v1/calendario devolviendo
 * [{ eventoId, tipo, titulo, inicio, fin, ubicacion }] filtrado por rol y grupo (DEP-M1-01).
 */
@Controller(['api/v1/calendario', 'v1/calendario', 'calendario'])
@UseGuards(M3AutorizacionGuard)
export class CalendarioController {
  constructor(private readonly gruposService: GruposService) {}

  /**
   * API-M3-05: GET /api/v1/calendario
   * Consolida entrenamientos (HU-3.3), competencias (DEP-M4-01) y eventos globales
   * filtrados según el rol y pertenencia a grupo del usuario autenticado (DEP-M1-01).
   */
  @Get()
  listarEventos(
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
    @Query('token') tokenQuery?: string,
    @Query('tipo') tipo?: string,
    @Query('grupoId') grupoId?: string,
    @Query('fechaInicio') fechaInicio?: string,
    @Query('fechaFin') fechaFin?: string,
  ) {
    const authEfectivo = tokenQuery
      ? `Bearer ${tokenQuery}`
      : authorization;
    return this.gruposService.obtenerEventosCalendario(
      authEfectivo,
      {
        tipo,
        grupoId,
        fechaInicio,
        fechaFin,
      },
      cookie,
    );
  }

  /**
   * Consulta enriquecida con el contexto de sesión y grupos asociados del usuario autenticado.
   */
  @Get('contexto')
  obtenerCalendarioConContexto(
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
    @Query('token') tokenQuery?: string,
    @Query('tipo') tipo?: string,
    @Query('grupoId') grupoId?: string,
  ) {
    const authEfectivo = tokenQuery
      ? `Bearer ${tokenQuery}`
      : authorization;
    return this.gruposService.obtenerCalendarioConContexto(
      authEfectivo,
      {
        tipo,
        grupoId,
      },
      cookie,
    );
  }

  /**
   * HU-3.5: Crear un evento global del club (restringido exclusivamente al rol ADMIN).
   */
  @Post('eventos-globales')
  @RequierePermiso(PermisoM3.HORARIO_GESTIONAR)
  crearEventoGlobal(
    @Body() dto: CrearEventoGlobalDto,
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
    @Query('token') tokenQuery?: string,
  ) {
    const authEfectivo = tokenQuery
      ? `Bearer ${tokenQuery}`
      : authorization;
    return this.gruposService.crearEventoGlobal(dto, authEfectivo, cookie);
  }

  /**
   * HU-3.5: Editar un evento global del club (restringido exclusivamente al rol ADMIN).
   */
  @Patch('eventos-globales/:eventoId')
  @RequierePermiso(PermisoM3.HORARIO_GESTIONAR)
  actualizarEventoGlobal(
    @Param('eventoId') eventoId: string,
    @Body() dto: ActualizarEventoGlobalDto,
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
    @Query('token') tokenQuery?: string,
  ) {
    const authEfectivo = tokenQuery
      ? `Bearer ${tokenQuery}`
      : authorization;
    return this.gruposService.actualizarEventoGlobal(
      eventoId,
      dto,
      authEfectivo,
      cookie,
    );
  }

  /**
   * HU-3.5: Anular un evento global del club (restringido exclusivamente al rol ADMIN).
   */
  @Patch('eventos-globales/:eventoId/anular')
  @RequierePermiso(PermisoM3.HORARIO_GESTIONAR)
  anularEventoGlobal(
    @Param('eventoId') eventoId: string,
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
    @Query('token') tokenQuery?: string,
  ) {
    const authEfectivo = tokenQuery
      ? `Bearer ${tokenQuery}`
      : authorization;
    return this.gruposService.anularEventoGlobal(
      eventoId,
      authEfectivo,
      cookie,
    );
  }
}
