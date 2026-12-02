import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { BaseDatosService } from '../database/base-datos.service.js';
import { MENSAJE_SIN_SESION } from './autenticacion.guard.js';
import { usuarioDeSesion } from './sesion-autenticada.js';
import type { SolicitudAutenticada } from './usuario-autenticado.js';

/**
 * Sesión para la pantalla de activación (HU-M1-12). Acepta cuentas ACTIVA y
 * POR_REGISTRAR, pero solo se usa en GET /sesion y en el cambio de contraseña
 * inicial; nunca en las rutas de gestión.
 */
@Injectable()
export class AutenticacionSesionGuard implements CanActivate {
  constructor(private readonly baseDatos: BaseDatosService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const http = contexto.switchToHttp();
    const solicitud = http.getRequest<SolicitudAutenticada>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');

    const usuario = await usuarioDeSesion(this.baseDatos, solicitud, ['ACTIVA', 'POR_REGISTRAR']);
    if (!usuario) throw new UnauthorizedException(MENSAJE_SIN_SESION);

    solicitud.usuario = usuario;
    return true;
  }
}
