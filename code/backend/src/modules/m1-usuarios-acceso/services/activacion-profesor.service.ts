import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditoriaRepository } from '../../../common/auditoria/auditoria.repository.js';
import { hashTokenSesion } from '../../../common/auth/token-sesion.js';
import { Rol, type EstadoCuentaSesion, type UsuarioAutenticado } from '../../../common/auth/usuario-autenticado.js';
import { BaseDatosService } from '../../../common/database/base-datos.service.js';
import type { ActivarCuentaDto } from '../dto/activar-cuenta.dto.js';
import { SesionesRepository } from '../repositories/sesiones.repository.js';
import { UsuariosRepository } from '../repositories/usuarios.repository.js';
import { hashContrasena, verificarContrasena } from '../utils/contrasena.js';
import { reglasIncumplidas } from '../utils/politica-contrasena.js';

export const MENSAJE_SOLO_PROFESOR = 'Solo las cuentas de Profesor se activan con este proceso.';
export const MENSAJE_CUENTA_NO_EXISTE = 'La cuenta no existe.';
export const MENSAJE_CUENTA_YA_ACTIVA = 'La cuenta ya está activa. Ingresa con tu contraseña.';
export const MENSAJE_CUENTA_NO_ACTIVABLE = 'La cuenta no se puede activar en este momento.';
export const MENSAJE_CONTRASENAS_DIFERENTES = 'La nueva contraseña y su confirmación no coinciden.';
export const MENSAJE_CONTRASENA_TEMPORAL =
  'La nueva contraseña debe ser distinta a la temporal que usaste para ingresar.';

/** Respuesta de activación: la misma forma que devuelve GET /sesion. */
export interface SesionActivada {
  id: number;
  nombre: string;
  roles: Rol[];
  permisos: string[];
  estado: EstadoCuentaSesion;
  debeCambiarContrasena: boolean;
}

/**
 * HU-M1-12 · Activación de la cuenta de Profesor. El primer ingreso con la
 * contraseña temporal solo abre esta operación; no permite gestión (CA-01).
 * Cambiar la contraseña y pasar a ACTIVA ocurre en una sola transacción
 * (CA-03), una sola vez (CA-04). Al reemplazar el hash, la temporal deja de
 * servir (CA-06).
 */
@Injectable()
export class ActivacionProfesorService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly usuarios: UsuariosRepository,
    private readonly sesiones: SesionesRepository,
    private readonly auditoria: AuditoriaRepository,
  ) {}

  async activar(
    usuario: UsuarioAutenticado,
    dto: ActivarCuentaDto,
    tokenSesion: string | null = null,
  ): Promise<SesionActivada> {
    if (!usuario.roles.includes(Rol.PROFESOR)) throw new ForbiddenException(MENSAJE_SOLO_PROFESOR);
    if (dto.contrasena !== dto.confirmarContrasena) throw new BadRequestException(MENSAJE_CONTRASENAS_DIFERENTES);

    // HU-M1-08 CA-04, reutilizado aquí: se devuelve cada condición que falta.
    const faltan = reglasIncumplidas(dto.contrasena);
    if (faltan.length > 0) throw new BadRequestException(faltan);

    // La cuenta ya está autenticada con la temporal; se reemplaza por una que
    // solo conoce el Profesor. Se calcula antes de bloquear la fila.
    const nuevoHash = await hashContrasena(dto.contrasena);

    return this.baseDatos.transaccion(async (consultor) => {
      const cuenta = await this.usuarios.buscarParaActivacion(consultor, usuario.id);
      if (!cuenta) throw new NotFoundException(MENSAJE_CUENTA_NO_EXISTE);
      if (!cuenta.roles.includes(Rol.PROFESOR)) throw new ForbiddenException(MENSAJE_SOLO_PROFESOR);
      if (cuenta.estado === 'ACTIVA') throw new ConflictException(MENSAJE_CUENTA_YA_ACTIVA);
      if (cuenta.estado !== 'POR_REGISTRAR') throw new ForbiddenException(MENSAJE_CUENTA_NO_ACTIVABLE);

      if (await verificarContrasena(dto.contrasena, cuenta.contrasenaHash)) {
        throw new BadRequestException(MENSAJE_CONTRASENA_TEMPORAL);
      }

      const activada = await this.usuarios.activarProfesor(consultor, cuenta.id, nuevoHash);
      if (!activada) throw new ConflictException(MENSAJE_CUENTA_YA_ACTIVA);

      // HU-M1-08 CA-05, aplicado aquí: la temporal ya no sirve, así que se
      // cierran las demás sesiones abiertas con ella y se conserva la actual.
      const sesionesCerradas = await this.sesiones.cerrarDeUsuario(
        consultor,
        cuenta.id,
        tokenSesion ? hashTokenSesion(tokenSesion) : null,
      );

      await this.auditoria.registrar(consultor, {
        modulo: 'M1',
        tabla: 'usuario',
        registroId: cuenta.id,
        accion: 'ACTIVAR',
        valorAnterior: { estado: 'POR_REGISTRAR' },
        valorNuevo: { estado: 'ACTIVA', activadoEn: true, sesionesCerradas },
        usuarioId: cuenta.id,
      });

      const { roles, permisos } = await this.usuarios.rolesYPermisos(consultor, cuenta.id);
      return {
        id: cuenta.id,
        nombre: cuenta.nombre,
        roles,
        permisos,
        estado: 'ACTIVA',
        debeCambiarContrasena: false,
      };
    });
  }
}
