import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { AuditoriaRepository, EntradaAuditoria } from '../../../common/auditoria/auditoria.repository.js';
import { Rol } from '../../../common/auth/usuario-autenticado.js';
import type { BaseDatosService, Consultor } from '../../../common/database/base-datos.service.js';
import type { SesionesRepository } from '../repositories/sesiones.repository.js';
import type { TokenEncontrado, TokensRepository } from '../repositories/tokens.repository.js';
import type { UsuarioParaIngreso, UsuarioParaVerificacion, UsuariosRepository } from '../repositories/usuarios.repository.js';
import { hashContrasena, verificarContrasena } from '../utils/contrasena.js';
import { ActivacionService, MENSAJE_ENLACE_YA_USADO, MENSAJE_IGUAL_A_TEMPORAL, MENSAJE_YA_ACTIVA } from './activacion.service.js';
import { IngresoService, MENSAJE_CREDENCIALES, MENSAJE_CUENTA_DESACTIVADA } from './ingreso.service.js';
import { MENSAJE_ENLACE_NO_VALIDO, MENSAJE_ENLACE_VENCIDO } from './verificacion.service.js';

const consultor = {} as Consultor;
const baseDatos = {
  consultor,
  transaccion: <T>(trabajo: (c: Consultor) => Promise<T>) => trabajo(consultor),
} as unknown as BaseDatosService;

const contexto = { ip: '127.0.0.1', userAgent: 'vitest' };
const TEMPORAL = 'k7Pq2mZx9aBc';
const NUEVA = 'Patines2026';
let hashTemporal: string;

beforeAll(async () => {
  hashTemporal = await hashContrasena(TEMPORAL);
});

function crearServicio(usuario: Partial<UsuarioParaIngreso> | null, { activada = true } = {}) {
  const activar = vi.fn().mockResolvedValue(activada);
  const usuarios = {
    buscarParaIngreso: vi.fn().mockResolvedValue(
      usuario && { id: 7, nombre: 'Diego Rincón', estado: 'POR_REGISTRAR', contrasenaHash: hashTemporal, ...usuario },
    ),
    activar,
    registrarIngreso: vi.fn().mockResolvedValue(undefined),
    rolesYPermisos: vi.fn().mockResolvedValue({ roles: [Rol.PROFESOR], permisos: [] }),
  } as unknown as UsuariosRepository;
  const crearSesion = vi.fn().mockResolvedValue(undefined);
  const sesiones = { crear: crearSesion } as unknown as SesionesRepository;
  const auditorias: EntradaAuditoria[] = [];
  const auditoria = {
    registrar: vi.fn((_c: Consultor, entrada: EntradaAuditoria) => {
      auditorias.push(entrada);
      return Promise.resolve();
    }),
  } as unknown as AuditoriaRepository;
  const ingreso = new IngresoService(baseDatos, usuarios, sesiones);
  return { servicio: new ActivacionService(baseDatos, usuarios, ingreso, auditoria, {} as TokensRepository), activar, crearSesion, auditorias };
}

const datos = { correo: 'diego.rincon@example.com', contrasenaTemporal: TEMPORAL, contrasenaNueva: NUEVA };

describe('ActivacionService.activar (HU-M1-12)', () => {
  it('CA-03: reemplaza la temporal, activa la cuenta, lo audita y deja la sesión abierta', async () => {
    const { servicio, activar, crearSesion, auditorias } = crearServicio({});

    const resultado = await servicio.activar(datos, contexto);

    expect(activar).toHaveBeenCalledOnce();
    const [, usuarioId, nuevoHash] = activar.mock.calls[0] as [Consultor, number, string];
    expect(usuarioId).toBe(7);
    expect(await verificarContrasena(NUEVA, nuevoHash)).toBe(true);
    expect(await verificarContrasena(TEMPORAL, nuevoHash)).toBe(false); // CA-06
    expect(auditorias).toEqual([expect.objectContaining({ accion: 'ACTIVAR_CUENTA', registroId: 7, usuarioId: 7 })]);
    expect(crearSesion).toHaveBeenCalledOnce();
    expect(resultado.sesion).toEqual({ id: 7, nombre: 'Diego Rincón', roles: [Rol.PROFESOR], permisos: [] });
  });

  it('aplica a cualquier rol: no depende de que la cuenta sea de un Profesor', async () => {
    const { servicio, activar } = crearServicio({ nombre: 'Laura Cubillos' });
    await servicio.activar({ ...datos, correo: 'laura.cubillos@example.com' }, contexto);
    expect(activar).toHaveBeenCalledOnce();
  });

  it('con una temporal equivocada o un correo sin cuenta da el mensaje del ingreso y no activa nada', async () => {
    const claveMala = crearServicio({});
    const sinCuenta = crearServicio(null);

    await expect(claveMala.servicio.activar({ ...datos, contrasenaTemporal: 'otra' }, contexto)).rejects.toThrow(
      new UnauthorizedException(MENSAJE_CREDENCIALES),
    );
    await expect(sinCuenta.servicio.activar(datos, contexto)).rejects.toThrow(
      new UnauthorizedException(MENSAJE_CREDENCIALES),
    );
    expect(claveMala.activar).not.toHaveBeenCalled();
  });

  it('CA-04: una cuenta ya activa no se vuelve a activar', async () => {
    const { servicio, activar } = crearServicio({ estado: 'ACTIVA' });
    await expect(servicio.activar(datos, contexto)).rejects.toThrow(new ConflictException(MENSAJE_YA_ACTIVA));
    expect(activar).not.toHaveBeenCalled();
  });

  it('CA-04: si otra solicitud la activó primero, no abre una segunda sesión', async () => {
    const { servicio, crearSesion, auditorias } = crearServicio({}, { activada: false });
    await expect(servicio.activar(datos, contexto)).rejects.toThrow(new ConflictException(MENSAJE_YA_ACTIVA));
    expect(crearSesion).not.toHaveBeenCalled();
    expect(auditorias).toHaveLength(0);
  });

  it('una cuenta desactivada no se puede activar', async () => {
    const { servicio, activar } = crearServicio({ estado: 'DESACTIVADA' });
    await expect(servicio.activar(datos, contexto)).rejects.toThrow(new ForbiddenException(MENSAJE_CUENTA_DESACTIVADA));
    expect(activar).not.toHaveBeenCalled();
  });

  it('rechaza una contraseña nueva que no cumple la política e indica qué falta', async () => {
    const { servicio, activar } = crearServicio({});
    const error = await servicio.activar({ ...datos, contrasenaNueva: 'corta' }, contexto).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({ message: expect.arrayContaining([expect.any(String)]) });
    expect(activar).not.toHaveBeenCalled();
  });

  it('rechaza reutilizar la contraseña temporal como la nueva', async () => {
    const temporalValida = 'Temporal2026';
    const { servicio, activar } = crearServicio({ contrasenaHash: await hashContrasena(temporalValida) });
    await expect(
      servicio.activar({ ...datos, contrasenaTemporal: temporalValida, contrasenaNueva: temporalValida }, contexto),
    ).rejects.toThrow(new BadRequestException(MENSAJE_IGUAL_A_TEMPORAL));
    expect(activar).not.toHaveBeenCalled();
  });
});

describe('Activación con el enlace del correo', () => {
  interface Opciones {
    token?: Partial<TokenEncontrado> | null;
    cuenta?: Partial<UsuarioParaVerificacion>;
    activada?: boolean;
    hash?: string;
  }
  function crear({ token = {}, cuenta = {}, activada = true, hash = hashTemporal }: Opciones = {}) {
    const activar = vi.fn().mockResolvedValue(activada);
    const marcarCorreoVerificado = vi.fn().mockResolvedValue(undefined);
    const marcarUsado = vi.fn().mockResolvedValue(undefined);
    const crearSesion = vi.fn().mockResolvedValue(undefined);
    const usuarios = {
      buscarParaVerificacion: vi.fn().mockResolvedValue({
        id: 7,
        nombre: 'Diego Rincón',
        correo: datos.correo,
        estado: 'POR_REGISTRAR',
        correoVerificado: false,
        ...cuenta,
      }),
      obtenerContrasenaHash: vi.fn().mockResolvedValue(hash),
      activar,
      marcarCorreoVerificado,
      registrarIngreso: vi.fn().mockResolvedValue(undefined),
      rolesYPermisos: vi.fn().mockResolvedValue({ roles: [Rol.PROFESOR], permisos: [] }),
    } as unknown as UsuariosRepository;
    const tokens = {
      buscarPorHash: vi.fn().mockResolvedValue(token && { id: 30, usuarioId: 7, usado: false, vencido: false, ...token }),
      marcarUsado,
      anularPendientes: vi.fn().mockResolvedValue(undefined),
    } as unknown as TokensRepository;
    const registrar = vi.fn().mockResolvedValue(undefined);
    const ingreso = new IngresoService(baseDatos, usuarios, { crear: crearSesion } as unknown as SesionesRepository);
    const servicio = new ActivacionService(baseDatos, usuarios, ingreso, { registrar } as unknown as AuditoriaRepository, tokens);
    return { servicio, activar, marcarCorreoVerificado, marcarUsado, crearSesion, registrar };
  }
  const entrada = { token: 'x'.repeat(43), contrasenaNueva: NUEVA };

  it('activa la cuenta, verifica el correo, gasta el enlace y abre la sesión', async () => {
    const s = crear();
    const { sesion } = await s.servicio.activarConEnlace(entrada, contexto);
    expect(sesion.id).toBe(7);
    expect(await verificarContrasena(NUEVA, (s.activar.mock.calls[0] as [Consultor, number, string])[2])).toBe(true);
    expect(s.marcarUsado).toHaveBeenCalledWith(consultor, 30);
    expect(s.marcarCorreoVerificado).toHaveBeenCalledWith(consultor, 7);
    expect(s.registrar).toHaveBeenCalledWith(consultor, expect.objectContaining({ accion: 'ACTIVAR_CUENTA' }));
    expect(s.crearSesion).toHaveBeenCalledOnce();
  });

  const rechazos: [string, Opciones, string][] = [
    ['no existe', { token: null }, MENSAJE_ENLACE_NO_VALIDO],
    ['ya se usó', { token: { usado: true } }, MENSAJE_ENLACE_YA_USADO],
    ['venció', { token: { vencido: true } }, MENSAJE_ENLACE_VENCIDO],
    ['es de una cuenta desactivada', { cuenta: { estado: 'DESACTIVADA' } }, MENSAJE_CUENTA_DESACTIVADA],
    ['es de una cuenta ya activa', { cuenta: { estado: 'ACTIVA' } }, MENSAJE_YA_ACTIVA],
  ];
  it.each(rechazos)('si el enlace %s, no activa nada', async (_caso, opciones, mensaje) => {
    const s = crear(opciones);
    await expect(s.servicio.activarConEnlace(entrada, contexto)).rejects.toThrow(mensaje);
    expect(s.activar).not.toHaveBeenCalled();
    expect(s.crearSesion).not.toHaveBeenCalled();
  });

  it('no acepta la temporal como contraseña nueva ni una débil', async () => {
    const s = crear({ hash: await hashContrasena(NUEVA) });
    await expect(s.servicio.activarConEnlace(entrada, contexto)).rejects.toThrow(MENSAJE_IGUAL_A_TEMPORAL);
    await expect(s.servicio.activarConEnlace({ ...entrada, contrasenaNueva: 'corta' }, contexto)).rejects.toThrow(BadRequestException);
    expect(s.activar).not.toHaveBeenCalled();
  });

  it('si otra solicitud la activó primero, no abre sesión', async () => {
    const s = crear({ activada: false });
    await expect(s.servicio.activarConEnlace(entrada, contexto)).rejects.toThrow(MENSAJE_YA_ACTIVA);
    expect(s.crearSesion).not.toHaveBeenCalled();
  });

  const consultas: [string, Opciones, string][] = [
    ['por activar', {}, 'POR_ACTIVAR'],
    ['activada con la temporal y sin verificar', { cuenta: { estado: 'ACTIVA' } }, 'POR_VERIFICAR'],
    ['ya activada con el enlace', { token: { usado: true }, cuenta: { estado: 'ACTIVA', correoVerificado: true } }, 'YA_ACTIVA'],
  ];
  it.each(consultas)('consultar el enlace de una cuenta %s no lo gasta', async (_caso, opciones, estado) => {
    const s = crear(opciones);
    await expect(s.servicio.consultarEnlace(entrada.token)).resolves.toEqual({ estado, correo: datos.correo });
    expect(s.marcarUsado).not.toHaveBeenCalled();
  });
});
