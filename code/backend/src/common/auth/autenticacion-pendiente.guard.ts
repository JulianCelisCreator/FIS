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

export const MENSAJE_SIN_ACTIVACION_PENDIENTE =
  'No hay una activación pendiente. Ingresa de nuevo con tu contraseña.';

/**
 * Sesión de una cuenta «Por registrar» para completar la activación del
 * profesor (HU-M1-12). Es la única puerta que se abre antes de que la cuenta
 * esté ACTIVA, y solo la usan las rutas de activación.
 */
@Injectable()
export class AutenticacionPendienteGuard implements CanActivate {
  constructor(private readonly baseDatos: BaseDatosService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const http = contexto.switchToHttp();
    const solicitud = http.getRequest<SolicitudAutenticada>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');

    const usuario = await usuarioDeSesion(this.baseDatos, solicitud, ['POR_REGISTRAR']);
    if (!usuario) throw new UnauthorizedException(MENSAJE_SIN_ACTIVACION_PENDIENTE);

    solicitud.usuario = usuario;
    return true;
  }
}
