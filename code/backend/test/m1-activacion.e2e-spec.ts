import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configurarAplicacion } from './../src/configurar-aplicacion.js';
import { BaseDatosService } from './../src/common/database/base-datos.service.js';
import { Rol } from './../src/common/auth/usuario-autenticado.js';
import { ActivacionProfesorService } from './../src/modules/m1-usuarios-acceso/services/activacion-profesor.service.js';

const COOKIE = 'velora_sesion=token-pendiente';

describe('M1 · Activación de Profesor (e2e, HU-M1-12)', () => {
  let app: INestApplication<App>;
  let consultar: ReturnType<typeof vi.spyOn>;
  let activacion: ActivacionProfesorService;

  beforeEach(async () => {
    const modulo: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configurarAplicacion(modulo.createNestApplication());
    await app.init();
    consultar = vi.spyOn(app.get(BaseDatosService), 'consultar');
    activacion = app.get(ActivacionProfesorService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('exige una sesión de activación pendiente', async () => {
    const activar = vi.spyOn(activacion, 'activar');

    await request(app.getHttpServer())
      .post('/m1/acceso/activar')
      .send({ contrasena: 'NuevaClave2026', confirmarContrasena: 'NuevaClave2026' })
      .expect(401);

    expect(activar).not.toHaveBeenCalled();
  });

  it('valida el tamaño máximo de la contraseña en la frontera del API', async () => {
    consultar.mockResolvedValue([
      { id: 9, estado: 'POR_REGISTRAR', roles: [Rol.PROFESOR], permisos: [] },
    ]);
    const activar = vi.spyOn(activacion, 'activar');
    const demasiadoLarga = 'A1'.repeat(65); // 130 caracteres

    const respuesta = await request(app.getHttpServer())
      .post('/m1/acceso/activar')
      .set('Cookie', COOKIE)
      .send({ contrasena: demasiadoLarga, confirmarContrasena: demasiadoLarga })
      .expect(400);

    expect(JSON.stringify(respuesta.body.message)).toContain('128');
    expect(activar).not.toHaveBeenCalled();
  });

  it('activa la cuenta y devuelve la sesión habilitada', async () => {
    consultar.mockResolvedValue([
      { id: 9, estado: 'POR_REGISTRAR', roles: [Rol.PROFESOR], permisos: [] },
    ]);
    const activar = vi.spyOn(activacion, 'activar').mockResolvedValue({
      id: 9,
      nombre: 'Andrés Torres',
      roles: [Rol.PROFESOR],
      permisos: [],
      estado: 'ACTIVA',
      debeCambiarContrasena: false,
    });

    const respuesta = await request(app.getHttpServer())
      .post('/m1/acceso/activar')
      .set('Cookie', COOKIE)
      .send({ contrasena: 'NuevaClave2026', confirmarContrasena: 'NuevaClave2026' })
      .expect(200);

    expect(respuesta.body).toMatchObject({ estado: 'ACTIVA', debeCambiarContrasena: false });
    expect(activar).toHaveBeenCalledOnce();
  });
});
