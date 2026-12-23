import { z } from "zod";
import { Estatus } from "@/motor/tipos";

/** Todo lo que el revisor hizo sobre un expediente, en forma que se puede guardar. */
const Trabajo = z.object({
  correcciones: z.record(z.string(), z.string()),
  aceptados: z.array(z.string()),
  estatus: Estatus.nullable(),
  observaciones: z.string(),
  abogado: z.string(),
});
export type Trabajo = z.infer<typeof Trabajo>;
export type Cierre = Pick<Trabajo, "estatus" | "observaciones" | "abogado">;

export const SIN_TRABAJO: Trabajo = { correcciones: {}, aceptados: [], estatus: null, observaciones: "", abogado: "" };

const Guardado = z.object({
  /** Resultado al que pertenece: la revisión de otro expediente no se mezcla con este. */
  generadoEn: z.string(),
  trabajo: Trabajo,
  /** Huella del trabajo que ya está en un Word descargado, o que el revisor aceptó perder. */
  descargado: z.string().nullable(),
});

/** Clave de `sessionStorage`, junto a la de `resultado`: nada de esto sale del navegador. */
export const CLAVE_REVISION = "revision";

/** Igual para el mismo trabajo, sin importar en qué orden se hizo. */
export const huella = (t: Trabajo) =>
  JSON.stringify([Object.entries(t.correcciones).sort(), [...t.aceptados].sort(), t.estatus, t.observaciones, t.abogado]);

/** Hay algo que se perdería al abrir otro expediente. */
export const sinDescargar = (t: Trabajo, descargado: string | null) =>
  huella(t) !== huella(SIN_TRABAJO) && huella(t) !== descargado;

export function leerRevision(almacen: Pick<Storage, "getItem">, generadoEn: string) {
  try {
    const g = Guardado.parse(JSON.parse(almacen.getItem(CLAVE_REVISION) ?? "null"));
    if (g.generadoEn === generadoEn) return { trabajo: g.trabajo, descargado: g.descargado };
  } catch {}
  return { trabajo: SIN_TRABAJO, descargado: null };
}

/** El expediente guardado tiene trabajo que se perdería si otro resultado ocupa su lugar. */
export function hayTrabajoGuardado(almacen: Pick<Storage, "getItem">): boolean {
  try {
    const { generadoEn } = JSON.parse(almacen.getItem("resultado") ?? "null");
    const { trabajo, descargado } = leerRevision(almacen, generadoEn);
    return sinDescargar(trabajo, descargado);
  } catch {
    return false;
  }
}

export function guardarRevision(
  almacen: Pick<Storage, "setItem">,
  generadoEn: string,
  trabajo: Trabajo,
  descargado: string | null,
) {
  try {
    almacen.setItem(CLAVE_REVISION, JSON.stringify({ generadoEn, trabajo, descargado } satisfies z.infer<typeof Guardado>));
  } catch {}
}
