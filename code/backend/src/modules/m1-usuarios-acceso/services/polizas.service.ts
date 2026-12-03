import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditoriaRepository } from '../../../common/auditoria/auditoria.repository.js';
import {
  Rol,
  type UsuarioAutenticado,
} from '../../../common/auth/usuario-autenticado.js';
import {
  BaseDatosService,
  type Consultor,
} from '../../../common/database/base-datos.service.js';
import type { RegistrarPolizaDto } from '../dto/registrar-poliza.dto.js';
import {
  AutorizacionesRepository,
  type PatinadorConAutorizacion,
} from '../repositories/autorizaciones.repository.js';
import {
  PolizasRepository,
  type PolizaEscuelaRegistrada,
  type PolizaRegistrada,
} from '../repositories/polizas.repository.js';
import {
  AlmacenPolizas,
  nombreDescargaPoliza,
  validarArchivoPoliza,
  type ArchivoGuardado,
  type ArchivoSubido,
} from '../utils/archivo-poliza.js';
import {
  MENSAJE_POLIZA_DUPLICADA,
  MENSAJE_POLIZA_PATINADOR_INACTIVO,
  MENSAJE_POLIZA_SIN_ACUDIENTE,
  MENSAJE_POLIZA_SOLO_MENOR,
  MENSAJE_SOLO_ADMIN_ESCUELA,
  validarConsultaPoliza,
  validarDatosPoliza,
  validarRegistroPoliza,
} from '../validators/poliza.validator.js';

/** Card «Póliza médica» (HU-M1-10): póliza actual, historial y acciones. */
export interface DetallePoliza extends PatinadorConAutorizacion {
  polizaActual: PolizaRegistrada | null;
  historial: PolizaRegistrada[];
  /** Póliza global vigente que cubre al patinador cuando no tiene una personal. */
  coberturaEscuela: PolizaEscuelaRegistrada | null;
  puedeRegistrar: boolean;
  motivoNoRegistra: string | null;
}

/** Póliza global de la escuela: actual e historial de reemplazos. */
export interface DetallePolizaEscuela {
  polizaActual: PolizaEscuelaRegistrada | null;
  historial: PolizaEscuelaRegistrada[];
}

export interface ArchivoDescargable {
  contenido: Buffer;
  tipo: string;
  nombre: string;
}

/**
 * HU-M1-10 · Gestión de póliza del patinador (RF-M1-10).
 *
 * El Acudiente registra la póliza de sus patinadores menores y el
 * Administrador puede hacerlo en su nombre. Cada registro guarda una fila
 * nueva: «reemplazar» no borra la anterior y conserva el historial. La
 * vigencia se calcula al consultar (CA-03), no con un proceso programado.
 *
 * No hay flujo de revisión del Fisioterapeuta (REQUIREMENTS §7, punto 4); por
 * eso la póliza registrada queda APROBADA y M4-07 la puede validar.
 */
@Injectable()
export class PolizasService {
  constructor(
    private readonly baseDatos: BaseDatosService,
    private readonly autorizaciones: AutorizacionesRepository,
    private readonly polizas: PolizasRepository,
    private readonly almacen: AlmacenPolizas,
    private readonly auditoria: AuditoriaRepository,
  ) {}

  /** CA-03 y CA-04: póliza actual, historial y estado del perfil del menor. */
  async detalle(
    usuario: UsuarioAutenticado,
    patinadorId: number,
  ): Promise<DetallePoliza> {
    const patinador = await this.autorizaciones.obtenerDetalle(
      this.baseDatos.consultor,
      patinadorId,
    );
    validarConsultaPoliza(usuario, patinador);
    const [historial, coberturaEscuela] = await Promise.all([
      this.polizas.listar(this.baseDatos.consultor, patinadorId),
      this.coberturaEscuela(this.baseDatos.consultor),
    ]);
    return this.conAcciones(patinador, historial, coberturaEscuela);
  }

  /**
   * CA-01, CA-02 y CA-05: valida el archivo y las fechas, guarda el adjunto en
   * el almacenamiento privado y registra la póliza en una transacción. Si algo
   * falla, el archivo recién guardado se elimina.
   */
  async registrar(
    usuario: UsuarioAutenticado,
    patinadorId: number,
    dto: RegistrarPolizaDto,
    archivo: ArchivoSubido | undefined,
  ): Promise<DetallePoliza> {
    validarArchivoPoliza(archivo);
    const datos = validarDatosPoliza(dto);
    // No se escribe nada al disco hasta comprobar permisos y datos del patinador.
    const estado: { guardado: ArchivoGuardado | null } = { guardado: null };

    try {
      return await this.baseDatos.transaccion(async (consultor) => {
        await this.autorizaciones.bloquear(consultor, patinadorId);
        const patinador = await this.autorizaciones.obtenerDetalle(
          consultor,
          patinadorId,
        );
        validarRegistroPoliza(usuario, patinador);
        estado.guardado = await this.almacen.guardar(archivo);
        const guardado = estado.guardado;

        const polizaId = await this.polizas.crear(consultor, {
          patinadorId,
          ...datos,
          archivo: guardado,
          registradoPor: usuario.id,
        });

        await this.auditoria.registrar(consultor, {
          modulo: 'M1',
          tabla: 'poliza',
          registroId: polizaId,
          accion: 'REGISTRAR_POLIZA',
          valorNuevo: {
            patinadorId,
            aseguradora: datos.aseguradora,
            numeroPoliza: datos.numeroPoliza,
            vigenteDesde: datos.vigenteDesde,
            vigenteHasta: datos.vigenteHasta,
            archivo: {
              nombre: guardado.nombre,
              tipo: guardado.tipo,
              tamano: guardado.tamano,
            },
          },
          usuarioId: usuario.id,
        });

        const [historial, coberturaEscuela] = await Promise.all([
          this.polizas.listar(consultor, patinadorId),
          this.coberturaEscuela(consultor),
        ]);
        const actualizado = await this.autorizaciones.obtenerDetalle(
          consultor,
          patinadorId,
        );
        if (!actualizado) throw new NotFoundException('El patinador no existe.');
        return this.conAcciones(actualizado, historial, coberturaEscuela);
      });
    } catch (error) {
      if (estado.guardado) await this.almacen.eliminar(estado.guardado.clave);
      if (esViolacionUnica(error)) {
        throw new ConflictException(MENSAJE_POLIZA_DUPLICADA);
      }
      throw error;
    }
  }

  /** Descarga autenticada del adjunto; el archivo nunca se expone como estático. */
  async obtenerArchivo(
    usuario: UsuarioAutenticado,
    patinadorId: number,
    polizaId: number,
  ): Promise<ArchivoDescargable> {
    const patinador = await this.autorizaciones.obtenerDetalle(
      this.baseDatos.consultor,
      patinadorId,
    );
    validarConsultaPoliza(usuario, patinador);

    const poliza = await this.polizas.obtenerArchivo(
      this.baseDatos.consultor,
      patinadorId,
      polizaId,
    );
    if (!poliza) throw new NotFoundException('La póliza no existe.');
    if (!poliza.archivoUrl) {
      throw new NotFoundException('La póliza no tiene un archivo adjunto.');
    }

    let contenido: Buffer;
    try {
      contenido = await this.almacen.leer(poliza.archivoUrl);
    } catch {
      throw new NotFoundException(
        'No se encontró el archivo de la póliza. Vuelve a registrarla.',
      );
    }

    return {
      contenido,
      tipo: poliza.archivoTipo ?? 'application/octet-stream',
      nombre: nombreDescargaPoliza(
        poliza.archivoNombre,
        poliza.numeroPoliza,
        poliza.archivoTipo ?? '',
      ),
    };
  }

  /** Póliza global vigente (o la más reciente) que cubre a toda la escuela. */
  async detalleEscuela(
    usuario: UsuarioAutenticado,
  ): Promise<DetallePolizaEscuela> {
    asegurarAdministrador(usuario);
    const historial = await this.polizas.listarEscuela(
      this.baseDatos.consultor,
    );
    return this.conAccionesEscuela(historial);
  }

  /**
   * Registra o reemplaza la póliza global. Al quedar vigente, el estado de
   * todos los estudiantes sin póliza personal se actualiza porque
   * v_perfil_patinador la consulta directamente.
   */
  async registrarEscuela(
    usuario: UsuarioAutenticado,
    dto: RegistrarPolizaDto,
    archivo: ArchivoSubido | undefined,
  ): Promise<DetallePolizaEscuela> {
    asegurarAdministrador(usuario);
    validarArchivoPoliza(archivo);
    const datos = validarDatosPoliza(dto);
    const estado: { guardado: ArchivoGuardado | null } = { guardado: null };

    try {
      return await this.baseDatos.transaccion(async (consultor) => {
        estado.guardado = await this.almacen.guardar(archivo);
        const guardado = estado.guardado;

        const polizaId = await this.polizas.crearEscuela(consultor, {
          ...datos,
          archivo: guardado,
          registradoPor: usuario.id,
        });

        await this.auditoria.registrar(consultor, {
          modulo: 'M1',
          tabla: 'poliza_escuela',
          registroId: polizaId,
          accion: 'REGISTRAR_POLIZA_ESCUELA',
          valorNuevo: {
            aseguradora: datos.aseguradora,
            numeroPoliza: datos.numeroPoliza,
            vigenteDesde: datos.vigenteDesde,
            vigenteHasta: datos.vigenteHasta,
            archivo: {
              nombre: guardado.nombre,
              tipo: guardado.tipo,
              tamano: guardado.tamano,
            },
          },
          usuarioId: usuario.id,
        });

        const historial = await this.polizas.listarEscuela(consultor);
        return this.conAccionesEscuela(historial);
      });
    } catch (error) {
      if (estado.guardado) await this.almacen.eliminar(estado.guardado.clave);
      throw error;
    }
  }

  /** Descarga privada de la póliza global; solo el Administrador. */
  async obtenerArchivoEscuela(
    usuario: UsuarioAutenticado,
    polizaId: number,
  ): Promise<ArchivoDescargable> {
    asegurarAdministrador(usuario);

    const poliza = await this.polizas.obtenerArchivoEscuela(
      this.baseDatos.consultor,
      polizaId,
    );
    if (!poliza) throw new NotFoundException('La póliza no existe.');
    if (!poliza.archivoUrl) {
      throw new NotFoundException('La póliza no tiene un archivo adjunto.');
    }

    let contenido: Buffer;
    try {
      contenido = await this.almacen.leer(poliza.archivoUrl);
    } catch {
      throw new NotFoundException(
        'No se encontró el archivo de la póliza. Vuelve a registrarla.',
      );
    }

    return {
      contenido,
      tipo: poliza.archivoTipo ?? 'application/octet-stream',
      nombre: nombreDescargaPoliza(
        poliza.archivoNombre,
        poliza.numeroPoliza,
        poliza.archivoTipo ?? '',
      ),
    };
  }

  private conAcciones(
    patinador: PatinadorConAutorizacion,
    historial: PolizaRegistrada[],
    coberturaEscuela: PolizaEscuelaRegistrada | null,
  ): DetallePoliza {
    const motivoNoRegistra = motivoParaNoRegistrar(patinador);
    return {
      ...patinador,
      polizaActual:
        historial.find((poliza) => poliza.estadoRevision !== 'RECHAZADA') ??
        null,
      historial,
      coberturaEscuela,
      puedeRegistrar: motivoNoRegistra === null,
      motivoNoRegistra,
    };
  }

  private conAccionesEscuela(
    historial: PolizaEscuelaRegistrada[],
  ): DetallePolizaEscuela {
    return {
      polizaActual:
        historial.find((poliza) => poliza.estado === 'VIGENTE') ??
        historial[0] ??
        null,
      historial,
    };
  }

  private async coberturaEscuela(
    consultor: Consultor,
  ): Promise<PolizaEscuelaRegistrada | null> {
    const historial = await this.polizas.listarEscuela(consultor);
    return historial.find((poliza) => poliza.estado === 'VIGENTE') ?? null;
  }
}

/** La póliza global la registra únicamente el Administrador. */
function asegurarAdministrador(usuario: UsuarioAutenticado): void {
  if (!usuario.roles.includes(Rol.ADMINISTRADOR)) {
    throw new ForbiddenException(MENSAJE_SOLO_ADMIN_ESCUELA);
  }
}

/** Explica por qué no se muestra el botón de registro (CA-04 y privacidad). */
function motivoParaNoRegistrar(
  patinador: PatinadorConAutorizacion,
): string | null {
  if (!patinador.activo) return MENSAJE_POLIZA_PATINADOR_INACTIVO;
  if (!patinador.esMenor) return MENSAJE_POLIZA_SOLO_MENOR;
  if (patinador.acudientes.length === 0) return MENSAJE_POLIZA_SIN_ACUDIENTE;
  return null;
}

/** Código 23505 de PostgreSQL: la póliza ya existe para ese patinador. */
function esViolacionUnica(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}
