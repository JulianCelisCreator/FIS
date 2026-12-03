import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AutenticacionGuard } from '../../../common/auth/autenticacion.guard.js';
import { UsuarioActual } from '../../../common/auth/decoradores.js';
import type { UsuarioAutenticado } from '../../../common/auth/usuario-autenticado.js';
import { RegistrarPolizaDto } from '../dto/registrar-poliza.dto.js';
import { PolizasService } from '../services/polizas.service.js';
import type { ArchivoSubido } from '../utils/archivo-poliza.js';
import {
  FiltroTamanoPoliza,
  OPCIONES_ARCHIVO,
} from './polizas.controller.js';

@Controller('m1/poliza-escuela')
@UseGuards(AutenticacionGuard)
export class PolizaEscuelaController {
  constructor(private readonly polizasService: PolizasService) {}

  /** Póliza global actual e historial; solo el Administrador. */
  @Get()
  detalle(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.polizasService.detalleEscuela(usuario);
  }

  /** Descarga privada del adjunto de la póliza global. */
  @Get('archivo/:polizaId')
  archivo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('polizaId', ParseIntPipe) polizaId: number,
  ) {
    return this.polizasService
      .obtenerArchivoEscuela(usuario, polizaId)
      .then(
        (archivo) =>
          new StreamableFile(archivo.contenido, {
            type: archivo.tipo,
            disposition: `inline; filename="${archivo.nombre}"`,
            length: archivo.contenido.length,
          }),
      );
  }

  /** Registra o reemplaza la póliza global con su documento adjunto. */
  @Post()
  @UseFilters(FiltroTamanoPoliza)
  @UseInterceptors(FileInterceptor('archivo', OPCIONES_ARCHIVO))
  registrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: RegistrarPolizaDto,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ) {
    return this.polizasService.registrarEscuela(usuario, dto, archivo);
  }
}
