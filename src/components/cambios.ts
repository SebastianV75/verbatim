import type { DatoVerificado } from "@/motor/tipos";
import { confirmable } from "@/motor/verificacion";

/** Lo que el revisor cambió en los datos: valores corregidos y datos aceptados, por ruta. */
export type Cambios = { correcciones: Record<string, string>; aceptados: Set<string> };

export const SIN_CAMBIOS: Cambios = { correcciones: {}, aceptados: new Set() };

/**
 * Guarda lo escrito en un dato. Dejar el valor extraído quita la corrección; si además se pulsó
 * Enter y el código no pudo verificar ese valor, el revisor lo está confirmando: queda aceptado.
 */
export function corregir(c: Cambios, ruta: string, dato: DatoVerificado, escrito: string, enter: boolean): Cambios {
  const valor = escrito.trim();
  const correcciones = { ...c.correcciones };
  if (valor && valor !== dato.valor?.trim()) {
    correcciones[ruta] = valor;
    return { ...c, correcciones };
  }
  const aceptados = new Set(c.aceptados);
  if (valor && enter && confirmable(dato)) aceptados.add(ruta);
  // Lo que se había aceptado era la corrección, no el valor extraído.
  else if (ruta in correcciones) aceptados.delete(ruta);
  delete correcciones[ruta];
  return { correcciones, aceptados };
}

export function alternarAceptado(c: Cambios, ruta: string): Cambios {
  const aceptados = new Set(c.aceptados);
  if (!aceptados.delete(ruta)) aceptados.add(ruta);
  return { ...c, aceptados };
}

/** El revisor aceptó, sin corregirlo, un valor que el código no pudo verificar. */
export const estaConfirmado = (c: Cambios, ruta: string, dato: DatoVerificado) =>
  c.aceptados.has(ruta) && c.correcciones[ruta] === undefined && confirmable(dato);
