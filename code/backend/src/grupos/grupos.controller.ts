import {
  Body,
  Controller,
  Delete,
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
  AsignarProfesorDto,
  AsignarProfesoresMultipleDto,
  CambiarEstadoGrupoDto,
  CreateGrupoDto,
  InscribirCambiarGrupoDto,
  UpdateGrupoDto,
} from './dto/create-grupo.dto.js';
import { CreateHorarioDto } from './dto/create-horario.dto.js';
import { PermisoM3 } from './enums/permiso-m3.enum.js';
import { GruposService } from './grupos.service.js';
import { M3AutorizacionGuard } from './guards/m3-autorizacion.guard.js';

/**
 * Controlador de Grupos (HU-3.1, HU-3.2 y HU-3.4).
 * Expone API-M3-01 en GET /api/v1/grupos y API-M3-04 en GET /api/v1/grupos/{id}/estudiantes.
 */
@Controller(['api/v1/grupos', 'v1/grupos', 'grupos'])
@UseGuards(M3AutorizacionGuard)
export class GruposController {
  constructor(private readonly gruposService: GruposService) {}

  /** API-M3-01: Listar grupos configurados con su aforo máximo, ocupados y alerta90 */
  @Get()
  findAll(
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
  ) {
    return this.gruposService.findAll(authorization, cookie);
  }

  /** Catálogos de dependencias DEP-M2-01, DEP-M2-02 y DEP-G4-01 */
  @Get('catalogos')
  obtenerCatalogos(
    @Headers('authorization') authorization?: string,
    @Headers('cookie') cookie?: string,
  ) {
    return this.gruposService.obtenerCatalogosConfiguracion(
      authorization,
      cookie,
    );
  }

  /** HU-3.4: Lista los perfiles de estudiantes y acudientes para selección/cambio de grupo */
  @Get('autogestion/perfiles')
  listarPerfilesAutogestion() {
    return this.gruposService.listarPerfilesAutogestionHU34();
  }

  /** HU-3.4: Consulta filtrada de grupos elegibles y estado actual del estudiante */
  @Get('autogestion/:estudianteId')
  obtenerContextoAutogestion(
    @Param('estudianteId') estudianteId: string,
    @Query('actorRol') actorRol?: 'ESTUDIANTE' | 'ACUDIENTE',
    @Query('acudienteId') acudienteId?: string,
  ) {
    return this.gruposService.obtenerContextoAutogestionGrupo(
      estudianteId,
      actorRol ?? 'ACUDIENTE',
      acudienteId,
    );
  }

  /** HU-3.4: Inscribir o cambiar de grupo validando menor de edad, póliza, cartera y cupo atómico */
  @Post('autogestion/cambiar')
  @RequierePermiso(PermisoM3.GRUPO_CAMBIAR, PermisoM3.GRUPO_GESTIONAR)
  inscribirOCambiarGrupo(@Body() dto: InscribirCambiarGrupoDto) {
    return this.gruposService.inscribirOCambiarGrupoEstudiante(dto);
  }

  /**
   * API-M3-04: GET /api/v1/grupos/{id}/estudiantes
   * Consultar la lista de estudiantes inscritos en un grupo y su estado.
   */
  @Get(':id/estudiantes')
  obtenerEstudiantesDeGrupo(@Param('id') id: string) {
    return this.gruposService.obtenerEstudiantesDeGrupo(id);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.gruposService.findOne(id);
  }

  @Post()
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  create(@Body() createGrupoDto: CreateGrupoDto) {
    return this.gruposService.create(createGrupoDto);
  }

  @Patch(':id')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  actualizar(@Param('id') id: string, @Body() updateGrupoDto: UpdateGrupoDto) {
    return this.gruposService.actualizar(id, updateGrupoDto);
  }

  @Patch(':id/estado')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  cambiarEstado(
    @Param('id') id: string,
    @Body() dto: CambiarEstadoGrupoDto,
  ) {
    return this.gruposService.cambiarEstado(id, dto.activo);
  }

  @Post(':id/inscribir')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  registrarInscripcion(@Param('id') id: string) {
    return this.gruposService.registrarInscripcionEnGrupo(id);
  }

  /** HU-3.2: Asignar un profesor individual a un grupo */
  @Patch(':id/profesor')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  asignarProfesor(
    @Param('id') id: string,
    @Body() asignarProfesorDto: AsignarProfesorDto,
  ) {
    return this.gruposService.asignarProfesor(id, asignarProfesorDto);
  }

  /** HU-3.2: Asignar uno o varios profesores a un grupo con validación de traslape */
  @Post(':id/profesores')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  asignarProfesoresMultiple(
    @Param('id') id: string,
    @Body() dto: AsignarProfesoresMultipleDto,
  ) {
    return this.gruposService.asignarProfesoresMultiple(id, dto);
  }

  /** HU-3.2: Quitar (desasignar) un profesor de un grupo */
  @Delete(':id/profesores/:profesorId')
  @RequierePermiso(PermisoM3.GRUPO_GESTIONAR)
  desasignarProfesor(
    @Param('id') id: string,
    @Param('profesorId') profesorId: string,
  ) {
    return this.gruposService.desasignarProfesor(id, profesorId);
  }

  @Post(':id/horarios')
  @RequierePermiso(PermisoM3.HORARIO_GESTIONAR, PermisoM3.GRUPO_GESTIONAR)
  agregarHorario(
    @Param('id') id: string,
    @Body() createHorarioDto: CreateHorarioDto,
  ) {
    return this.gruposService.agregarHorario(id, createHorarioDto);
  }
}
