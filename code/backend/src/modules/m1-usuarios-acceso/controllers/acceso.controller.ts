import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AutenticacionPendienteGuard } from '../../../common/auth/autenticacion-pendiente.guard.js';
import { UsuarioActual } from '../../../common/auth/decoradores.js';
import {
  COOKIE_SESION,
  leerCookie,
  opcionesCookieSesion,
} from '../../../common/auth/token-sesion.js';
import type { UsuarioAutenticado } from '../../../common/auth/usuario-autenticado.js';
import { ActivarCuentaDto } from '../dto/activar-cuenta.dto.js';
import { IniciarSesionDto } from '../dto/iniciar-sesion.dto.js';
import { RestablecerContrasenaDto, SolicitarRecuperacionDto, TokenRecuperacionDto } from '../dto/recuperacion.dto.js';
import { ReenviarVerificacionDto, TokenVerificacionDto } from '../dto/verificacion.dto.js';
import { ActivacionProfesorService } from '../services/activacion-profesor.service.js';
import { CierreSesionService } from '../services/cierre-sesion.service.js';
import { IngresoService } from '../services/ingreso.service.js';
import { RecuperacionService } from '../services/recuperacion.service.js';
import { VerificacionService } from '../services/verificacion.service.js';

/** Pantalla pública de ingreso: no exige sesión. */
@Controller('m1/acceso')
export class AccesoController {
  constructor(
    private readonly ingresoService: IngresoService,
    private readonly activacionProfesorService: ActivacionProfesorService,
    private readonly cierreSesionService: CierreSesionService,
    private readonly recuperacionService: RecuperacionService,
    private readonly verificacionService: VerificacionService,
  ) {}

  /** HU-M1-04 CA-02 y CA-03: usar el enlace de verificación (pantalla pública). */
  @Post('verificacion/confirmar')
  @HttpCode(HttpStatus.OK)
  confirmarVerificacion(@Body() dto: TokenVerificacionDto) {
    return this.verificacionService.confirmar(dto.token);
  }

  /** HU-M1-04 CA-03: pedir otro enlace desde la pantalla de fallo. Responde igual exista o no la cuenta. */
  @Post('verificacion/reenviar')
  @HttpCode(HttpStatus.OK)
  reenviarVerificacion(@Body() dto: ReenviarVerificacionDto) {
    return this.verificacionService.reenviarPorCorreo(dto.correo);
  }

  /**
   * HU-M1-02: ingresar con correo y contraseña. El token viaja solo en una
   * cookie httpOnly; la respuesta trae el usuario, sus roles y sus permisos.
   */
  @Post('ingreso')
  @HttpCode(HttpStatus.OK)
  async ingresar(
    @Body() dto: IniciarSesionDto,
    @Req() solicitud: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const { token, expiraEn, sesion } = await this.ingresoService.iniciar(dto, {
      ip: solicitud.ip ?? null,
      userAgent: solicitud.get('user-agent') ?? null,
    });
    respuesta.cookie(COOKIE_SESION, token, { ...opcionesCookieSesion(), expires: expiraEn });
    return sesion;
  }

  /**
   * HU-M1-12: el Profesor «Por registrar» define su contraseña personal.
   * La sesión temporal solo sirve para esta ruta; al terminar, la cuenta pasa
   * a ACTIVA y la respuesta trae la sesión ya habilitada para su rol.
   */
  @Post('activar')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AutenticacionPendienteGuard)
  activar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: ActivarCuentaDto,
    @Req() solicitud: Request,
  ) {
    return this.activacionProfesorService.activar(usuario, dto, leerCookie(solicitud.headers.cookie, COOKIE_SESION));
  }

  /**
   * HU-M1-03: cerrar la sesión. Invalida la sesión en la base de datos y borra
   * la cookie. No usa el guard a propósito: si la sesión ya venció, la persona
   * igual debe poder salir y limpiar su navegador. Es idempotente.
   */
  @Post('salida')
  @HttpCode(HttpStatus.NO_CONTENT)
  async salir(@Req() solicitud: Request, @Res({ passthrough: true }) respuesta: Response) {
    await this.cierreSesionService.cerrar(leerCookie(solicitud.headers.cookie, COOKIE_SESION));
    respuesta.clearCookie(COOKIE_SESION, opcionesCookieSesion());
  }

  /** HU-M1-08 CA-01: pedir el enlace. Responde lo mismo exista o no la cuenta. */
  @Post('recuperacion')
  @HttpCode(HttpStatus.OK)
  solicitarRecuperacion(@Body() dto: SolicitarRecuperacionDto) {
    return this.recuperacionService.solicitar(dto.correo);
  }

  /** HU-M1-08 CA-02: ¿el enlace sigue sirviendo? El token va en el cuerpo, no en la URL. */
  @Post('recuperacion/validar')
  @HttpCode(HttpStatus.OK)
  validarRecuperacion(@Body() dto: TokenRecuperacionDto) {
    return this.recuperacionService.validar(dto.token);
  }

  /** HU-M1-08 CA-03, CA-04 y CA-06: definir la nueva contraseña con el enlace. */
  @Post('recuperacion/restablecer')
  @HttpCode(HttpStatus.OK)
  restablecer(@Body() dto: RestablecerContrasenaDto) {
    return this.recuperacionService.restablecer(dto.token, dto.contrasena);
  }
}
