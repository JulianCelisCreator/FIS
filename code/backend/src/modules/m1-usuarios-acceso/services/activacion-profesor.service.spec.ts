import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { AuditoriaRepository } from '../../../common/auditoria/auditoria.repository.js';
import { hashTokenSesion } from '../../../common/auth/token-sesion.js';
import { Rol, type UsuarioAutenticado } from '../../../common/auth/usuario-autenticado.js';
import type { BaseDatosService, Consultor } from '../../../common/database/base-datos.service.js';
import type { ActivarCuentaDto } from '../dto/activar-cuenta.dto.js';
import type { SesionesRepository } from '../repositories/sesiones.repository.js';
import type { UsuarioParaActivacion, UsuariosRepository } from '../repositories/usuarios.repository.js';
import { hashContrasena, verificarContrasena } from '../utils/contrasena.js';
import {
  ActivacionProfesorService,
  MENSAJE_CONTRASENA_TEMPORAL,
  MENSAJE_CONTRASENAS_DIFERENTES,
  MENSAJE_CUENTA_YA_ACTIVA,
  MENSAJE_SOLO_PROFESOR,
} from './activacion-profesor.service.js';

const consultor = {} as Consultor;
const baseDatos = {
  transaccion: <T>(trabajo: (c: Consultor) => Promise<T>) => trabajo(consultor),
} as unknown as BaseDatosService;

const profesor: UsuarioAutenticado = {
  id: 9,
  roles: [Rol.PROFESOR],
  permisos: ['M2_ENTRENAMIENTO_CONSULTAR'],
  estado: 'POR_REGISTRAR',
};

const dto: ActivarCuentaDto = {
  contrasena: 'NuevaClave2026',
  confirmarContrasena: 'NuevaClave2026',
};

let temporalHash: string;

beforeAll(async () => {
  temporalHash = await hashContrasena('Temporal2026');
});

function crearServicio(
  opciones: {
    cuenta?: Partial<UsuarioParaActivacion> | null;
    activada?: boolean;
    sesionesCerradas?: number;
  } = {},
) {
  const actualizaciones: { id: number; hash: string }[] = [];
  const usuarios = {
    buscarParaActivacion: vi.fn().mockResolvedValue(
      opciones.cuenta === null
        ? null
        : {
            id: 9,
            nombre: 'Andrés Torres',
            estado: 'POR_REGISTRAR',
            contrasenaHash: temporalHash,
            roles: [Rol.PROFESOR],
            ...opciones.cuenta,
          },
    ),
    activarProfesor: vi.fn((_c: Consultor, id: number, hash: string) => {
      actualizaciones.push({ id, hash });
      return Promise.resolve(opciones.activada ?? true);
    }),
    rolesYPermisos: vi.fn().mockResolvedValue({
      roles: [Rol.PROFESOR],
      permisos: ['M2_ENTRENAMIENTO_CONSULTAR'],
    }),
  } as unknown as UsuariosRepository;
  const registrar = vi.fn().mockResolvedValue(undefined);
  const auditoria = { registrar } as unknown as AuditoriaRepository;
  const cerrarSesiones = vi.fn().mockResolvedValue(opciones.sesionesCerradas ?? 0);
  const sesiones = { cerrarDeUsuario: cerrarSesiones } as unknown as SesionesRepository;
  return {
    servicio: new ActivacionProfesorService(baseDatos, usuarios, sesiones, auditoria),
    actualizaciones,
    registrar,
    cerrarSesiones,
  };
}

describe('ActivacionProfesorService.activar (HU-M1-12)', () => {
  it('CA-02 y CA-03: reemplaza la temporal, activa la cuenta y devuelve la sesión habilitada', async () => {
    const { servicio, actualizaciones, registrar } = crearServicio();

    const sesion = await servicio.activar(profesor, dto);

    expect(sesion).toEqual({
      id: 9,
      nombre: 'Andrés Torres',
      roles: [Rol.PROFESOR],
      permisos: ['M2_ENTRENAMIENTO_CONSULTAR'],
      estado: 'ACTIVA',
      debeCambiarContrasena: false,
    });
    expect(actualizaciones).toHaveLength(1);
    expect(actualizaciones[0].id).toBe(9);
    await expect(verificarContrasena('NuevaClave2026', actualizaciones[0].hash)).resolves.toBe(true);
    await expect(verificarContrasena('Temporal2026', actualizaciones[0].hash)).resolves.toBe(false);
    expect(registrar).toHaveBeenCalledWith(
      consultor,
      expect.objectContaining({
        modulo: 'M1',
        tabla: 'usuario',
        accion: 'ACTIVAR',
        registroId: 9,
        valorAnterior: { estado: 'POR_REGISTRAR' },
        valorNuevo: { estado: 'ACTIVA', activadoEn: true, sesionesCerradas: 0 },
      }),
    );
  });

  it('cierra las demás sesiones abiertas con la temporal y conserva la actual', async () => {
    const { servicio, cerrarSesiones } = crearServicio({ sesionesCerradas: 1 });

    await servicio.activar(profesor, dto, 'token-actual');

    expect(cerrarSesiones).toHaveBeenCalledWith(consultor, 9, hashTokenSesion('token-actual'));
  });

  it('CA-04: una cuenta ya activa no se vuelve a activar', async () => {
    const { servicio, actualizaciones } = crearServicio({ cuenta: { estado: 'ACTIVA' } });

    await expect(servicio.activar(profesor, dto)).rejects.toThrow(new ConflictException(MENSAJE_CUENTA_YA_ACTIVA));
    expect(actualizaciones).toHaveLength(0);
  });

  it('CA-06: rechaza la misma contraseña temporal', async () => {
    const { servicio, actualizaciones } = crearServicio();
    const temporal = { contrasena: 'Temporal2026', confirmarContrasena: 'Temporal2026' };

    await expect(servicio.activar(profesor, temporal)).rejects.toThrow(
      new BadRequestException(MENSAJE_CONTRASENA_TEMPORAL),
    );
    expect(actualizaciones).toHaveLength(0);
  });

  it('exige que la confirmación coincida', async () => {
    const { servicio, actualizaciones } = crearServicio();

    await expect(
      servicio.activar(profesor, { contrasena: dto.contrasena, confirmarContrasena: 'OtraClave2026' }),
    ).rejects.toThrow(new BadRequestException(MENSAJE_CONTRASENAS_DIFERENTES));
    expect(actualizaciones).toHaveLength(0);
  });

  it('aplica la política de contraseñas de HU-M1-08', async () => {
    const { servicio, actualizaciones } = crearServicio();

    await expect(
      servicio.activar(profesor, { contrasena: 'nuevaclave', confirmarContrasena: 'nuevaclave' }),
    ).rejects.toThrow(BadRequestException);
    expect(actualizaciones).toHaveLength(0);
  });

  it('solo activa cuentas con rol Profesor', async () => {
    const { servicio, actualizaciones } = crearServicio({ cuenta: { roles: [Rol.CONTADOR] } });

    await expect(servicio.activar(profesor, dto)).rejects.toThrow(new ForbiddenException(MENSAJE_SOLO_PROFESOR));
    expect(actualizaciones).toHaveLength(0);
  });

  it('si otra solicitud activó la cuenta entre la lectura y el UPDATE, no duplica la activación', async () => {
    const { servicio, registrar } = crearServicio({ activada: false });

    await expect(servicio.activar(profesor, dto)).rejects.toThrow(new ConflictException(MENSAJE_CUENTA_YA_ACTIVA));
    expect(registrar).not.toHaveBeenCalled();
  });
});
