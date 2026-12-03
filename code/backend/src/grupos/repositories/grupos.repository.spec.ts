import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { COOKIE_SESION, hashTokenSesion } from '../../common/auth/token-sesion.js';
import type { BaseDatosService } from '../../common/database/base-datos.service.js';
import { PermisoM3 } from '../enums/permiso-m3.enum.js';
import { M3AutorizacionGuard } from '../guards/m3-autorizacion.guard.js';
import { GruposRepository } from './grupos.repository.js';

describe('GruposRepository (persistencia real PostgreSQL de M3)', () => {
  it('carga grupos completos con profesores y horarios desde grupo, sede, grupo_profesor y horario', async () => {
    const consultar = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: 1,
          nombre: 'Iniciación Norte A',
          sedeId: 1,
          sedeNombre: 'Norte',
          pista: 'Pista 1 · Norte',
          aforoMaximoFisico: 25,
          nivelId: 1,
          nivelNombre: 'Iniciación',
          categoriaId: 2,
          categoriaNombre: 'Infantil',
          frecuenciaSemanal: 2,
          cupoMaximo: 20,
          inscritos: 18,
          activo: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          grupoId: 1,
          profesorId: 15,
          nombreCompleto: 'Carlos Mendoza',
          esTitular: true,
          asignadoEn: new Date('2026-10-01T12:00:00Z'),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 10,
          grupoId: 1,
          diaSemana: 1,
          horaInicio: '14:00',
          horaFin: '16:00',
          vigenteHasta: null,
        },
      ]);

    const repo = new GruposRepository({ consultar } as unknown as BaseDatosService);
    const grupos = await repo.cargarGruposCompletos();

    expect(grupos).toHaveLength(1);
    expect(grupos?.[0]).toMatchObject({
      grupoId: '1',
      nombre: 'Iniciación Norte A',
      ocupados: 18,
      aforoMax: 20,
      alerta90: true,
      estadoCupo: 'alerta-90',
      profesorId: '15',
      profesorNombre: 'Carlos Mendoza',
    });
    expect(grupos?.[0].horarios).toHaveLength(1);
    expect(grupos?.[0].horarios[0].diaSemana).toBe('Lunes');
  });

  it('ejecuta el cambio de grupo del patinador de forma atómica en transacción PostgreSQL con FOR UPDATE', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    const transaccion = vi.fn(
      async (trabajo: (cliente: { query: typeof query }) => Promise<void>) =>
        trabajo({ query }),
    );
    const repo = new GruposRepository({
      transaccion,
    } as unknown as BaseDatosService);

    const ok = await repo.cambiarGrupoPatinadorAtomico({
      patinadorId: '108',
      grupoDestinoId: '5',
      solicitadoPor: '42',
    });

    expect(ok).toBe(true);
    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('FOR UPDATE'),
      [5],
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('UPDATE patinador_grupo'),
      [108, 'Cambio de grupo M3'],
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO patinador_grupo'),
      [108, 5, null, 42],
    );
  });

  it('persiste la creación de un grupo en tabla grupo cuando sedeId es numérico', async () => {
    const consultar = vi.fn().mockResolvedValue([{ id: 77 }]);
    const repo = new GruposRepository({ consultar } as unknown as BaseDatosService);

    const idCreado = await repo.crearGrupo({
      nombre: 'Velocidad Elite',
      sedeId: '1',
      nivelId: '4',
      categoriaId: '3',
      frecuenciaSemanal: 4,
      cupoMaximo: 15,
    });

    expect(idCreado).toBe('77');
    expect(consultar).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO grupo'),
      ['Velocidad Elite', 1, 4, 3, 4, 15],
    );
  });

  it('asigna varios profesores en una sola transacción', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    const transaccion = vi.fn(
      async (trabajo: (cliente: { query: typeof query }) => Promise<void>) =>
        trabajo({ query }),
    );
    const repo = new GruposRepository({
      transaccion,
    } as unknown as BaseDatosService);

    await expect(
      repo.asignarProfesoresAtomico('5', [
        { profesorId: '15', rolDocente: 'TITULAR' },
        { profesorId: '16', rolDocente: 'ASISTENTE' },
      ]),
    ).resolves.toBe(true);

    expect(transaccion).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('INSERT INTO grupo_profesor'),
      [5, 15, true],
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('INSERT INTO grupo_profesor'),
      [5, 16, false],
    );
  });
});

describe('M3AutorizacionGuard (sesión real M1 + permisos M3)', () => {
  function crearContexto(cookie?: string): ExecutionContext {
    const req = { headers: { cookie } };
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => req,
      }),
    } as unknown as ExecutionContext;
  }

  it('autoriza una petición con cookie real velora_sesion que tiene el permiso M3 requerido', async () => {
    const token = 'sesion-real-admin-xyz';
    const consultar = vi.fn().mockResolvedValue([
      {
        id: 1,
        roles: ['ADMINISTRADOR'],
        permisos: [PermisoM3.GRUPO_GESTIONAR],
      },
    ]);
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([PermisoM3.GRUPO_GESTIONAR]),
    } as unknown as Reflector;

    const guard = new M3AutorizacionGuard(
      reflector,
      { consultar } as unknown as BaseDatosService,
    );

    const permitido = await guard.canActivate(
      crearContexto(`${COOKIE_SESION}=${token}`),
    );
    expect(permitido).toBe(true);
    expect(consultar).toHaveBeenCalledWith(
      expect.stringContaining('FROM sesion s'),
      [hashTokenSesion(token)],
    );
  });

  it('lanza ForbiddenException cuando un usuario autenticado intenta gestionar grupos sin permiso M3_GRUPO_GESTIONAR', async () => {
    const consultar = vi.fn().mockResolvedValue([
      {
        id: 20,
        roles: ['PATINADOR'],
        permisos: [PermisoM3.CALENDARIO_CONSULTAR],
      },
    ]);
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([PermisoM3.GRUPO_GESTIONAR]),
    } as unknown as Reflector;

    const guard = new M3AutorizacionGuard(
      reflector,
      { consultar } as unknown as BaseDatosService,
    );

    await expect(
      guard.canActivate(crearContexto(`${COOKIE_SESION}=token-patinador`)),
    ).rejects.toThrow(ForbiddenException);
  });

  it('lanza UnauthorizedException cuando la cookie velora_sesion no corresponde a una sesión válida en BD', async () => {
    const consultar = vi.fn().mockResolvedValue([]);
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([PermisoM3.GRUPO_GESTIONAR]),
    } as unknown as Reflector;

    const guard = new M3AutorizacionGuard(
      reflector,
      { consultar } as unknown as BaseDatosService,
    );

    await expect(
      guard.canActivate(crearContexto(`${COOKIE_SESION}=token-expirado`)),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('exige sesión por defecto cuando PostgreSQL está configurado', async () => {
    vi.stubEnv('M3_ESTRICTA_AUTENTICACION', '');
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([PermisoM3.GRUPO_GESTIONAR]),
    } as unknown as Reflector;
    const guard = new M3AutorizacionGuard(
      reflector,
      { consultar: vi.fn() } as unknown as BaseDatosService,
    );

    try {
      await expect(guard.canActivate(crearContexto())).rejects.toThrow(
        UnauthorizedException,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('permite acceso anónimo de demo solo cuando se desactiva explícitamente la autenticación estricta', async () => {
    vi.stubEnv('M3_ESTRICTA_AUTENTICACION', 'false');
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue([PermisoM3.GRUPO_GESTIONAR]),
    } as unknown as Reflector;
    const guard = new M3AutorizacionGuard(
      reflector,
      { consultar: vi.fn() } as unknown as BaseDatosService,
    );

    try {
      await expect(guard.canActivate(crearContexto())).resolves.toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
