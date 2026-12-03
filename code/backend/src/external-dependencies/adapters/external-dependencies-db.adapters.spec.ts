import { describe, expect, it, vi } from 'vitest';
import { COOKIE_SESION, hashTokenSesion } from '../../common/auth/token-sesion.js';
import type { CorreoService } from '../../common/correo/correo.service.js';
import type { BaseDatosService } from '../../common/database/base-datos.service.js';
import type { NivelesRepository } from '../../modules/m2-gestion-deportiva/repositories/niveles.repository.js';
import { G4SedesCarteraDbAdapter } from './g4-sedes-cartera.db.adapter.js';
import { G4SedesCarteraMockAdapter } from './g4-sedes-cartera.mock.adapter.js';
import { M1UsuariosDbAdapter } from './m1-usuarios.db.adapter.js';
import { M1UsuariosMockAdapter } from './m1-usuarios.mock.adapter.js';
import { M2DeportivoDbAdapter } from './m2-deportivo.db.adapter.js';
import { M2DeportivoMockAdapter } from './m2-deportivo.mock.adapter.js';
import { M4CompetenciasDbAdapter } from './m4-competencias.db.adapter.js';
import { M4CompetenciasMockAdapter } from './m4-competencias.mock.adapter.js';
import { M6PersonalDbAdapter } from './m6-personal.db.adapter.js';
import { M6PersonalMockAdapter } from './m6-personal.mock.adapter.js';

describe('Adaptadores reales de las 12 dependencias (M1, M2, M4, M5/G4 y M6)', () => {
  describe('M1UsuariosDbAdapter (DEP-M1-01 a DEP-M1-05)', () => {
    it('DEP-M1-01: valida sesión real mediante cookie httpOnly velora_sesion y hash SHA-256 en tabla sesion', async () => {
      const tokenReal = 'token-real-m1-demo-123';
      const consultar = vi.fn().mockResolvedValue([
        {
          usuarioId: 42,
          nombreCompleto: 'María Acudiente Real',
          estado: 'ACTIVA',
          roles: ['ACUDIENTE'],
          patinadorPropioId: null,
          patinadorAcudidoId: 108,
        },
      ]);
      const baseDatos = { consultar } as unknown as BaseDatosService;
      const adapter = new M1UsuariosDbAdapter(
        baseDatos,
        undefined,
        new M1UsuariosMockAdapter(),
      );

      const sesion = await adapter.validarSesion(
        undefined,
        `${COOKIE_SESION}=${tokenReal}`,
      );

      expect(consultar).toHaveBeenCalledWith(
        expect.stringContaining('FROM sesion s'),
        [hashTokenSesion(tokenReal)],
      );
      expect(sesion).toEqual({
        userId: '42',
        rol: 'ACUDIENTE',
        activo: true,
        nombreCompleto: 'María Acudiente Real',
        estudianteVinculadoId: '108',
      });
    });

    it('DEP-M1-02: lista profesores activos reales desde usuario + usuario_rol + rol', async () => {
      const consultar = vi.fn().mockResolvedValue([
        { id: 15, nombreCompleto: 'Sofía Entrenadora', estado: 'ACTIVA' },
      ]);
      const adapter = new M1UsuariosDbAdapter(
        { consultar } as unknown as BaseDatosService,
        undefined,
        new M1UsuariosMockAdapter(),
      );

      const profesores = await adapter.listarProfesoresActivos();
      expect(profesores).toHaveLength(1);
      expect(profesores[0]).toMatchObject({
        profesorId: '15',
        nombreCompleto: 'Sofía Entrenadora',
        estado: 'ACTIVO',
      });
    });

    it('DEP-M1-02: no ofrece profesores de ejemplo cuando la consulta real no encuentra ninguno', async () => {
      const consultar = vi.fn().mockResolvedValue([]);
      const adapter = new M1UsuariosDbAdapter(
        { consultar } as unknown as BaseDatosService,
        undefined,
        new M1UsuariosMockAdapter(),
      );

      await expect(adapter.listarProfesoresActivos()).resolves.toEqual([]);
    });

    it('DEP-M1-03 y DEP-M1-04: consulta v_perfil_patinador, acudiente_patinador y poliza para patinadores reales', async () => {
      const consultar = vi
        .fn()
        .mockResolvedValueOnce([
          {
            patinadorId: 108,
            nombreEstudiante: 'Mateo Real',
            edad: 13,
            esMenor: true,
            tieneAutorizacion: true,
            acudienteId: 42,
            nombreAcudiente: 'María Acudiente Real',
          },
        ])
        .mockResolvedValueOnce([
          {
            patinadorId: 108,
            tienePolizaVigente: true,
            numeroPoliza: 'POL-REAL-999',
            vigenteHasta: '2027-06-30',
          },
        ]);

      const adapter = new M1UsuariosDbAdapter(
        { consultar } as unknown as BaseDatosService,
        undefined,
        new M1UsuariosMockAdapter(),
      );

      const menor = await adapter.validarMenorYAcudiente('108');
      expect(menor).toEqual({
        estudianteId: '108',
        nombreEstudiante: 'Mateo Real',
        edad: 13,
        esMenorEdad: true,
        acudienteId: '42',
        nombreAcudiente: 'María Acudiente Real',
        tieneAutorizacion: true,
      });

      const poliza = await adapter.validarPolizaVigente('108');
      expect(poliza).toEqual({
        estudianteId: '108',
        polizaVigente: true,
        fechaVencimiento: '2027-06-30T23:59:59Z',
        numeroPoliza: 'POL-REAL-999',
      });
    });

    it('DEP-M1-05: persiste notificación en tabla notificacion (modulo M3) y envía correo vía CorreoService', async () => {
      const consultar = vi
        .fn()
        .mockResolvedValueOnce([{ id: 15, correo: 'profe@velora.local' }])
        .mockResolvedValueOnce([{ id: 501 }]);
      const enviar = vi.fn().mockResolvedValue(undefined);
      const adapter = new M1UsuariosDbAdapter(
        { consultar } as unknown as BaseDatosService,
        { enviar } as unknown as CorreoService,
        new M1UsuariosMockAdapter(),
      );

      const registro = await adapter.enviarNotificacion({
        destinatariosIds: ['15'],
        asunto: 'Reprogramación de entrenamiento',
        mensaje: 'Se movió al martes 16:00',
      });

      expect(registro.notificacionId).toBe('NOTIF-DB-501');
      expect(enviar).toHaveBeenCalledWith(
        expect.objectContaining({
          para: 'profe@velora.local',
          asunto: 'Reprogramación de entrenamiento',
        }),
      );
    });
  });

  describe('M2DeportivoDbAdapter (DEP-M2-01 a DEP-M2-03)', () => {
    it('DEP-M2-01, DEP-M2-02 y DEP-M2-03: consulta NivelesRepository, tabla categoria y perfil deportivo vigente', async () => {
      const listarNiveles = vi.fn().mockResolvedValue([
        {
          id: 1,
          nombre: 'Fundamentos',
          descripcion: 'Base técnica',
          orden: 1,
          activo: true,
          patinadoresAsignados: 4,
          actualizadoEn: new Date(),
        },
        {
          id: 2,
          nombre: 'Archivado',
          descripcion: null,
          orden: 2,
          activo: false,
          patinadoresAsignados: 0,
          actualizadoEn: new Date(),
        },
      ]);
      const consultar = vi
        .fn()
        .mockResolvedValueOnce([
          { id: 3, nombre: 'Prejuvenil', edadMin: 11, edadMax: 13 },
        ])
        .mockResolvedValueOnce([
          {
            patinadorId: 108,
            nombreCompleto: 'Mateo Real',
            nivelId: 1,
            categoriaId: 3,
            activo: true,
          },
        ]);

      const adapter = new M2DeportivoDbAdapter(
        { consultar, consultor: {} } as unknown as BaseDatosService,
        { listar: listarNiveles } as unknown as NivelesRepository,
        new M2DeportivoMockAdapter(),
      );

      const niveles = await adapter.listarNivelesTecnicosActivos();
      expect(niveles).toEqual([
        {
          nivelId: '1',
          nombre: 'Fundamentos',
          descripcion: 'Base técnica',
          activo: true,
        },
      ]);

      const categorias = await adapter.listarCategorias();
      expect(categorias).toEqual([
        { categoriaId: '3', nombre: 'Prejuvenil', edadMin: 11, edadMax: 13 },
      ]);

      const perfil = await adapter.obtenerPerfilDeportivo('108');
      expect(perfil).toEqual({
        estudianteId: '108',
        nombreCompleto: 'Mateo Real',
        nivelId: '1',
        categoriaId: '3',
        estadoDeportivo: 'ACTIVO',
      });
    });

    it('DEP-M2-03: no ofrece patinadores de ejemplo cuando la consulta real no encuentra ninguno', async () => {
      const consultar = vi.fn().mockResolvedValue([]);
      const adapter = new M2DeportivoDbAdapter(
        { consultar, consultor: {} } as unknown as BaseDatosService,
        undefined,
        new M2DeportivoMockAdapter(),
      );

      await expect(adapter.listarPerfilesDeportivos()).resolves.toEqual([]);
    });

    it('no sustituye catálogos vacíos de PostgreSQL por datos de ejemplo', async () => {
      const consultar = vi.fn().mockResolvedValue([]);
      const adapter = new M2DeportivoDbAdapter(
        { consultar, consultor: {} } as unknown as BaseDatosService,
        { listar: vi.fn().mockResolvedValue([]) } as unknown as NivelesRepository,
        new M2DeportivoMockAdapter(),
      );

      await expect(adapter.listarNivelesTecnicosActivos()).resolves.toEqual([]);
      await expect(adapter.listarCategorias()).resolves.toEqual([]);
    });

    it('hace fallback controlado al mock cuando falla la conexión a PostgreSQL', async () => {
      const consultar = vi
        .fn()
        .mockRejectedValue(new Error('connect ECONNREFUSED'));
      const adapter = new M2DeportivoDbAdapter(
        { consultar, consultor: {} } as unknown as BaseDatosService,
        undefined,
        new M2DeportivoMockAdapter(),
      );

      const niveles = await adapter.listarNivelesTecnicosActivos();
      expect(niveles.length).toBeGreaterThanOrEqual(4);
      expect(niveles[0].nivelId).toBe('NIV-01');
    });
  });

  describe('M6PersonalDbAdapter (DEP-M6-01)', () => {
    it('consulta ficha laboral real en personal y horarios vigentes en grupo_profesor + horario', async () => {
      const consultar = vi.fn().mockResolvedValue([
        {
          id: 7,
          usuarioId: 15,
          cargo: 'PROFESOR',
          estado: 'ACTIVO',
          bloques: [
            {
              diaSemana: 'Lunes',
              horaInicio: '14:00',
              horaFin: '16:00',
              motivo: 'Avanzado Norte',
            },
          ],
        },
      ]);

      const adapter = new M6PersonalDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new M6PersonalMockAdapter(),
      );

      const disponibilidad = await adapter.obtenerDisponibilidadDocente('15');
      expect(consultar).toHaveBeenCalledWith(
        expect.stringContaining('gp.desasignado_en IS NULL'),
        [15],
      );
      expect(disponibilidad).toMatchObject({
        personalId: '15',
        cargo: 'PROFESOR',
        estadoContrato: 'ACTIVO',
        bloquesOcupadosExternos: [
          {
            diaSemana: 'Lunes',
            horaInicio: '14:00',
            horaFin: '16:00',
            motivo: 'Avanzado Norte',
          },
        ],
      });
    });

    it('mapea un docente INACTIVO en personal a estadoContrato FINALIZADO', async () => {
      const consultar = vi.fn().mockResolvedValue([
        {
          id: 9,
          usuarioId: 22,
          cargo: 'PROFESOR',
          estado: 'INACTIVO',
          bloques: [],
        },
      ]);

      const adapter = new M6PersonalDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new M6PersonalMockAdapter(),
      );

      const disponibilidad = await adapter.obtenerDisponibilidadDocente('22');
      expect(disponibilidad?.estadoContrato).toBe('FINALIZADO');
    });

    it('no inventa disponibilidad cuando la consulta laboral real no encuentra docentes', async () => {
      const consultar = vi.fn().mockResolvedValue([]);
      const adapter = new M6PersonalDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new M6PersonalMockAdapter(),
      );

      await expect(adapter.obtenerDisponibilidadDocente('15')).resolves.toBeUndefined();
      await expect(adapter.listarDisponibilidadesDocentes()).resolves.toEqual([]);
    });
  });

  describe('M4CompetenciasDbAdapter (DEP-M4-01)', () => {
    it('lista competencias publicadas reales con sus categorías y fechas ISO 8601', async () => {
      const consultar = vi.fn().mockResolvedValue([
        {
          id: 30,
          nombre: 'Copa Nacional de Velocidad',
          fechaHora: new Date('2026-10-18T13:00:00.000Z'),
          lugar: 'Patinódromo El Salitre',
          tipo: 'FEDERADA',
          categorias: ['Juvenil', 'Prejuvenil'],
        },
      ]);

      const adapter = new M4CompetenciasDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new M4CompetenciasMockAdapter(),
      );

      const competencias = await adapter.listarCompetenciasPublicadas();
      expect(consultar).toHaveBeenCalledWith(
        expect.stringContaining("WHERE c.estado = 'PUBLICADA'"),
        [null, null],
      );
      expect(competencias).toEqual([
        {
          competenciaId: '30',
          titulo: 'Copa Nacional de Velocidad',
          fechaInicio: '2026-10-18T13:00:00Z',
          fechaFin: '2026-10-18T17:00:00Z',
          sedeId: 'Patinódromo El Salitre',
          categorias: ['Juvenil', 'Prejuvenil'],
          tipoEvento: 'COMPETENCIA',
        },
      ]);
    });
  });

  describe('G4SedesCarteraDbAdapter (DEP-G4-01 y DEP-G4-02)', () => {
    it('DEP-G4-01: consulta sedes activas con pista y aforo_maximo_fisico y soporta BD previa a migración', async () => {
      const consultar = vi
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error('column "pista" does not exist'), {
            code: '42703',
          }),
        )
        .mockResolvedValueOnce([{ id: 1, nombre: 'Sede Norte' }]);

      const adapter = new G4SedesCarteraDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new G4SedesCarteraMockAdapter(),
      );

      const sedes = await adapter.listarSedesYPistas();
      expect(sedes).toEqual([
        {
          sedeId: '1',
          nombreSede: 'Sede Norte',
          pista: 'Pista principal · Sede Norte',
          aforoMaximoFisico: 25,
        },
      ]);
    });

    it('no ofrece sedes de ejemplo cuando la consulta real no encuentra sedes', async () => {
      const consultar = vi.fn().mockResolvedValue([]);
      const adapter = new G4SedesCarteraDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new G4SedesCarteraMockAdapter(),
      );

      await expect(adapter.listarSedesYPistas()).resolves.toEqual([]);
      await expect(adapter.obtenerSedePorId('SEDE-NORTE-P1')).resolves.toBeUndefined();
    });

    it('DEP-G4-02: consulta v_estado_cartera, asignacion_plan y plan de M5 bloqueando solo cuando está VENCIDO o sin plan activo', async () => {
      const consultar = vi
        .fn()
        .mockResolvedValueOnce([
          {
            patinadorId: 108,
            estadoCartera: 'AL_DIA',
            planId: 2,
            nombrePlan: 'Formación 3 días',
            planEstado: 'ACTIVO',
            diasPorSemana: 3,
          },
        ])
        .mockResolvedValueOnce([
          {
            patinadorId: 109,
            estadoCartera: 'VENCIDO',
            planId: 2,
            nombrePlan: 'Formación 3 días',
            planEstado: 'ACTIVO',
            diasPorSemana: 3,
          },
        ]);

      const adapter = new G4SedesCarteraDbAdapter(
        { consultar } as unknown as BaseDatosService,
        new G4SedesCarteraMockAdapter(),
      );

      const alDia = await adapter.obtenerEstadoPlanYCartera('108');
      expect(alDia).toEqual({
        estudianteId: '108',
        nombrePlan: 'Formación 3 días',
        planActivo: true,
        alDiaEnPagos: true,
        estadoCartera: 'AL_DIA',
        limiteClasesSemanales: 3,
      });

      const vencido = await adapter.obtenerEstadoPlanYCartera('109');
      expect(vencido).toEqual({
        estudianteId: '109',
        nombrePlan: 'Formación 3 días',
        planActivo: true,
        alDiaEnPagos: false,
        estadoCartera: 'VENCIDO',
        limiteClasesSemanales: 3,
      });
    });
  });
});
