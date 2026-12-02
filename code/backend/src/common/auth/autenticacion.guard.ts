import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { BaseDatosService } from '../database/base-datos.service.js';
import { usuarioDeSesion } from './sesion-autenticada.js';
import type { SolicitudAutenticada } from './usuario-autenticado.js';

export const MENSAJE_SIN_SESION = 'Tu sesión no es válida o ya terminó. Ingresa de nuevo.';

/**
 * Autenticación por sesión (HU-M1-02). Lee la cookie httpOnly, busca la sesión
 * abierta y vigente por el hash del token y comprueba que la cuenta siga
 * activa. Carga los roles de la cuenta y sus permisos, así que los
 * controladores siguen recibiendo el mismo UsuarioAutenticado de siempre.
 */
@Injectable()
export class AutenticacionGuard implements CanActivate {
  constructor(private readonly baseDatos: BaseDatosService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const http = contexto.switchToHttp();
    const solicitud = http.getRequest<SolicitudAutenticada>();
    // HU-M1-03 CA-02: lo privado nunca queda en caché, así que tras cerrar
    // sesión el botón «atrás» no puede volver a mostrar datos de la cuenta.
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    const usuario = await usuarioDeSesion(this.baseDatos, solicitud, ['ACTIVA']);

    // Sin fila: token desconocido, sesión cerrada o vencida, o cuenta que ya no está activa.
    if (!usuario) throw new UnauthorizedException(MENSAJE_SIN_SESION);

    solicitud.usuario = usuario;
    return true;
  }
}
