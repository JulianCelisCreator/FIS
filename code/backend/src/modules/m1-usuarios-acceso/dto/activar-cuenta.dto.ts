import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Entrada de HU-M1-12: la nueva contraseña del Profesor y su confirmación.
 * La política es la misma del cambio de contraseña de HU-M1-08: mínimo 8
 * caracteres. El servicio comprueba que coincidan y que no sea la temporal.
 */
export class ActivarCuentaDto {
  @MaxLength(128, { message: 'La contraseña no puede superar 128 caracteres' })
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @Matches(/\S/, { message: 'Escribe una contraseña válida' })
  @IsString({ message: 'Escribe tu nueva contraseña' })
  contrasena: string;

  @MaxLength(128, { message: 'La confirmación no puede superar 128 caracteres' })
  @MinLength(1, { message: 'Confirma tu nueva contraseña' })
  @IsString({ message: 'Confirma tu nueva contraseña' })
  confirmarContrasena: string;
}
