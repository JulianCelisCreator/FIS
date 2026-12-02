import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditoriaRepository } from '../../../common/auditoria/auditoria.repository.js';
import { BaseDatosService } from '../../../common/database/base-datos.service.js';
import type { ActivarConEnlaceDto, ActivarCuentaDto } from '../dto/activar-cuenta.dto.js';
import { type TokenEncontrado, TokensRepository } from '../repositories/tokens.repository.js';
import { UsuariosRepository } from '../repositories/usuarios.repository.js';
import { hashContrasena, verificarContrasena } from '../utils/contrasena.js';
import { reglasIncumplidas } from '../utils/politica-contrasena.js';
import { type ContextoIngreso, IngresoService, MENSAJE_CUENTA_DESACTIVADA, type SesionIniciada } from './ingreso.service.js';
import { hashToken } from './recuperacion.service.js';
import { MENSAJE_ENLACE_NO_VALIDO, MENSAJE_ENLACE_VENCIDO } from './verificacion.service.js';

export const MENSAJE_YA_ACTIVA = 'Tu cuenta ya está activa. Ingresa con tu contraseña.';
export const MENSAJE_IGUAL_A_TEMPORAL = 'La nueva contraseña debe ser distinta de la temporal.';
export const MENSAJE_ENLACE_YA_USADO = 'Este enlace ya se usó o se envió otro después. Usa el más reciente o pide uno nuevo.';

/** El enlace de activación usa el token de verificación: abrirlo también prueba que el correo es suyo. */
const TIPO = 'VERIFICACION_CORREO' as const;

/** Qué debe hacer la pantalla con el enlace: activar, solo verificar el correo, o llevar al ingreso. */
export interface EnlaceActivacion {
  estado: 'POR_ACTIVAR' | 'POR_VERIFICAR' | 'YA_ACTIVA';
  correo: string;
}

/**
 * HU-M1-12 · Activación de la cuenta en el primer ingreso. Decisión del equipo:
 * aplica a todos los roles (toda cuenta nueva nace «Por registrar», HU-M1-01) y
 * la activación exige reemplazar la contraseña temporal.
 *
 * - CA-02: con la contraseña temporal correcta, pide una nueva.
 * - CA-03: al guardarla, la cuenta pasa a «Activa» y queda con la sesión abierta.
 * - CA-04: una cuenta ya activa no se vuelve a activar.
 * - CA-06: la temporal deja de servir porque se reemplaza su hash.
 * El cambio de contraseña y de estado van en la misma sentencia (atómico).
 */
@Injectable()
export class ActivacionService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly usuarios: UsuariosRepository,
    private readonly ingreso: IngresoService,
    private readonly auditoria: AuditoriaRepository,
    private readonly tokens: TokensRepository,
  ) {}

  async activar(dto: ActivarCuentaDto, contexto: ContextoIngreso): Promise<SesionIniciada> {
    // Mismas reglas que el ingreso: no revela si el correo existe.
    const usuario = await this.ingreso.verificarCredenciales(dto.correo, dto.contrasenaTemporal);
    if (usuario.estado === 'DESACTIVADA') throw new ForbiddenException(MENSAJE_CUENTA_DESACTIVADA);
    if (usuario.estado === 'ACTIVA') throw new ConflictException(MENSAJE_YA_ACTIVA); // CA-04

    const faltan = reglasIncumplidas(dto.contrasenaNueva);
    if (faltan.length > 0) throw new BadRequestException(faltan);
    if (dto.contrasenaNueva === dto.contrasenaTemporal) throw new BadRequestException(MENSAJE_IGUAL_A_TEMPORAL);

    const nuevoHash = await hashContrasena(dto.contrasenaNueva);
    return this.baseDatos.transaccion(async (cliente) => {
      // Si otra solicitud la activó entre la verificación y aquí, no se repite (CA-04).
      if (!(await this.usuarios.activar(cliente, usuario.id, nuevoHash))) {
        throw new ConflictException(MENSAJE_YA_ACTIVA);
      }
      await this.auditoria.registrar(cliente, {
        modulo: 'M1',
        tabla: 'usuario',
        registroId: usuario.id,
        accion: 'ACTIVAR_CUENTA',
        valorAnterior: { estado: 'POR_REGISTRAR' },
        valorNuevo: { estado: 'ACTIVA' },
        usuarioId: usuario.id,
      });
      return this.ingreso.abrirSesion(cliente, usuario, contexto);
    });
  }

  /** Revisa el enlace del correo sin gastarlo. */
  async consultarEnlace(token: string): Promise<EnlaceActivacion> {
    const enlace = await this.tokens.buscarPorHash(this.baseDatos.consultor, hashToken(token), TIPO);
    if (!enlace) throw new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
    const usuario = await this.usuarios.buscarParaVerificacion(this.baseDatos.consultor, { id: enlace.usuarioId });
    if (!usuario) throw new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
    if (usuario.estado === 'DESACTIVADA') throw new ForbiddenException(MENSAJE_CUENTA_DESACTIVADA);
    if (usuario.estado === 'ACTIVA') {
      // Se activó con la temporal: el enlace vigente todavía sirve para verificar el correo.
      const sirve = !enlace.usado && !enlace.vencido && !usuario.correoVerificado;
      return { estado: sirve ? 'POR_VERIFICAR' : 'YA_ACTIVA', correo: usuario.correo };
    }
    exigirVigente(enlace);
    return { estado: 'POR_ACTIVAR', correo: usuario.correo };
  }

  /**
   * Activa la cuenta con el enlace del correo, sin la contraseña temporal. En
   * una sola transacción gasta el enlace, activa la cuenta y verifica el correo.
   */
  async activarConEnlace(dto: ActivarConEnlaceDto, contexto: ContextoIngreso): Promise<SesionIniciada> {
    const faltan = reglasIncumplidas(dto.contrasenaNueva);
    if (faltan.length > 0) throw new BadRequestException(faltan);

    return this.baseDatos.transaccion(async (cliente) => {
      const enlace = await this.tokens.buscarPorHash(cliente, hashToken(dto.token), TIPO);
      if (!enlace) throw new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
      const usuario = await this.usuarios.buscarParaVerificacion(cliente, { id: enlace.usuarioId });
      if (!usuario) throw new BadRequestException(MENSAJE_ENLACE_NO_VALIDO);
      if (usuario.estado === 'DESACTIVADA') throw new ForbiddenException(MENSAJE_CUENTA_DESACTIVADA);
      if (usuario.estado === 'ACTIVA') throw new ConflictException(MENSAJE_YA_ACTIVA); // CA-04
      exigirVigente(enlace);

      // CA-06: la temporal no puede quedar como contraseña definitiva.
      const hashTemporal = await this.usuarios.obtenerContrasenaHash(cliente, usuario.id);
      if (hashTemporal && (await verificarContrasena(dto.contrasenaNueva, hashTemporal))) {
        throw new BadRequestException(MENSAJE_IGUAL_A_TEMPORAL);
      }
      if (!(await this.usuarios.activar(cliente, usuario.id, await hashContrasena(dto.contrasenaNueva)))) {
        throw new ConflictException(MENSAJE_YA_ACTIVA);
      }
      await this.tokens.marcarUsado(cliente, enlace.id);
      await this.tokens.anularPendientes(cliente, usuario.id, TIPO);
      await this.usuarios.marcarCorreoVerificado(cliente, usuario.id);
      await this.auditoria.registrar(cliente, {
        modulo: 'M1',
        tabla: 'usuario',
        registroId: usuario.id,
        accion: 'ACTIVAR_CUENTA',
        valorAnterior: { estado: 'POR_REGISTRAR' },
        valorNuevo: { estado: 'ACTIVA', medio: 'ENLACE', correoVerificado: true },
        usuarioId: usuario.id,
      });
      return this.ingreso.abrirSesion(cliente, usuario, contexto);
    });
  }
}

function exigirVigente(enlace: TokenEncontrado): void {
  if (enlace.usado) throw new BadRequestException(MENSAJE_ENLACE_YA_USADO);
  if (enlace.vencido) throw new BadRequestException(MENSAJE_ENLACE_VENCIDO);
}
