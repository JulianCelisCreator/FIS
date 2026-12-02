import { IsString, MaxLength } from 'class-validator';
import { LONGITUD_MAXIMA } from '../utils/politica-contrasena.js';

/**
 * Entrada de HU-M1-12: la nueva contraseña del Profesor y su confirmación.
 * La política completa (HU-M1-08) se valida en el servicio para devolver cada
 * condición que falta, igual que en el cambio y la recuperación de contraseña.
 */
export class ActivarCuentaDto {
  @MaxLength(LONGITUD_MAXIMA, { message: `La contraseña no puede superar ${LONGITUD_MAXIMA} caracteres` })
  @IsString({ message: 'Escribe tu nueva contraseña' })
  contrasena: string;

  @MaxLength(LONGITUD_MAXIMA, { message: `La confirmación no puede superar ${LONGITUD_MAXIMA} caracteres` })
  @IsString({ message: 'Confirma tu nueva contraseña' })
  confirmarContrasena: string;
}
