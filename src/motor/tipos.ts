import { z, type ZodType } from "zod";

/** Un dato extraído, con su fuente: documento, página (base 1) y cita literal. */
export const Dato = z.object({
  valor: z.string().nullable(),
  documento: z.string().nullable(),
  pagina: z.number().nullable(),
  cita: z.string().nullable(),
});
export type Dato = z.infer<typeof Dato>;

export const Verificacion = z.enum([
  "verificado",
  "verificacion_visual",
  "no_encontrado",
  "cita_no_coincide",
]);
export type Verificacion = z.infer<typeof Verificacion>;

export const DatoVerificado = Dato.extend({
  verificacion: Verificacion,
  /** El revisor escribió otro valor o confirmó el extraído. Lo asigna `aplicarRevision`; no viene de la extracción. */
  revisado: z.enum(["corregido", "confirmado"]).optional(),
});
export type DatoVerificado = z.infer<typeof DatoVerificado>;

/** Convierte recursivamente cada `Dato` de una extracción en `DatoVerificado`. */
export type Verificada<T> = T extends Dato
  ? DatoVerificado
  : T extends (infer U)[]
    ? Verificada<U>[]
    : T extends object
      ? { [K in keyof T]: Verificada<T[K]> }
      : T;

export const Alerta = z.object({
  nivel: z.enum(["alta", "media", "baja"]),
  tipo: z.enum([
    "faltante",
    "inconsistencia",
    "lista",
    "vigencia",
    "domicilio",
    "facultades",
  ]),
  mensaje: z.string(),
  fuente: z.string().optional(),
});
export type Alerta = z.infer<typeof Alerta>;

/** Estatus con el que el revisor cierra el documento. */
export const Estatus = z.enum([
  "procedente",
  "procedente_con_observaciones",
  "no_procedente",
]);
export type Estatus = z.infer<typeof Estatus>;
/** Nombre original, se mantiene por compatibilidad. */
export const EstatusDictamen = Estatus;
export type EstatusDictamen = Estatus;

/** Revisión del abogado: estatus, observaciones y correcciones por campo. */
export const Revision = z.object({
  estatus: Estatus,
  /** Nombre del abogado que revisó; aparece en la firma del Word. */
  abogado: z.string().trim().max(120).optional(),
  observaciones: z.string().default(""),
  correcciones: z.record(z.string(), z.string()).default({}),
  /** Rutas de los datos sin cita verificada cuyo valor extraído confirmó el revisor. */
  confirmados: z.array(z.string()).default([]),
});
export type Revision = z.infer<typeof Revision>;

/** Marcas que el servidor agrega al documento; nunca provienen de la petición. */
export type Sello = {
  /** Texto destacado en el encabezado de cada página. */
  encabezado?: string;
  /** Bloque al final del documento. */
  lineas: string[];
};

/**
 * Claves de `Revision.correcciones` y elementos de `Revision.confirmados`: ruta del dato en la extracción, p. ej.
 * "datosGenerales.denominacion", "capitalSocial.accionistas[0].nombre",
 * "apoderados[1].facultades.actosDominio", "objetoSocial".
 */
export type RutaDato = string;

/** Campos del resultado que no dependen de la plantilla. */
export const ResultadoBase = z.object({
  plantilla: z.string().default("dictamen-persona-moral"),
  /** Entradas ya resueltas (capturadas, completadas con lo extraído). */
  entradas: z.record(z.string(), z.string()).default({}),
  documentos: z.array(z.string()),
  alertas: z.array(Alerta),
  generadoEn: z.string(),
  modo: z.enum(["real", "demo"]),
  /** Solo en modo demo: carpeta de expedientes-demo/ (para /api/documento). */
  slug: z.string().optional(),
});

export type ResultadoConsulta<E = unknown, F = unknown> = z.infer<typeof ResultadoBase> & {
  extraccion: Verificada<E>;
  fuentes: F | null;
};

export type Archivo = { nombre: string; tipo: string; datos: Buffer };

export type Entrada = { id: string; etiqueta: string; requerido: boolean };

export type Demo = {
  slug: string;
  nombre: string;
  entradas: Record<string, string>;
};

export type ContextoAlertas<E, F> = {
  extraccion: Verificada<E>;
  fuentes: F | null;
  /** Entradas tal como las capturó el usuario (sin completar). */
  entradas: Record<string, string>;
  /** Fecha y hora del resultado (ISO); la fecha de consulta de las reglas de antigüedad. */
  generadoEn?: string;
};

/**
 * Una plantilla describe un formato a llenar: qué entradas pide, qué datos
 * extrae (con su fuente), cómo cruzarlos, qué alertas levanta y cómo se
 * entrega el documento final.
 */
export interface Plantilla<E = unknown, F = unknown> {
  id: string;
  nombre: string;
  descripcion: string;
  entradas: Entrada[];
  /** Esquema de la extracción; cada hoja es un `Dato`. */
  esquema: ZodType<E>;
  /** Esquema del resultado completo (validar lo que vuelve del cliente). */
  esquemaResultado: ZodType<ResultadoConsulta<E, F>, unknown>;
  /** Guía, campo por campo, para el modelo que extrae (español). */
  instrucciones: string;
  /** Completa las entradas con lo extraído (p. ej. razón social vacía). */
  resolverEntradas?(
    entradas: Record<string, string>,
    extraccion: E,
  ): Record<string, string>;
  consultarFuentes?(
    entradas: Record<string, string>,
    extraccion: E,
  ): Promise<F | null>;
  generarAlertas(ctx: ContextoAlertas<E, F>): Alerta[];
  generarDocx(resultado: ResultadoConsulta<E, F>, revision: Revision, sello?: Sello): Promise<Buffer>;
  /** Nombre del archivo de descarga, con las correcciones del revisor; si falta se usa `<id>.docx`. */
  nombreArchivo?(resultado: ResultadoConsulta<E, F>, revision: Revision): string;
  demos: Demo[];
}
