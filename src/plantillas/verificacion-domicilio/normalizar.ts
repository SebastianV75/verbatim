import { normalizarTexto } from "@/motor/citas";

/** Texto comparable: sin acentos, mayúsculas ni puntuación. */
export const limpiar = (s: string | null | undefined) =>
  normalizarTexto(s ?? "")
    .replace(/\./g, "")
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();

/** Quita palabras de relleno de una dirección ("Calle", "No.", "Col.", etc.). */
export const limpiarDireccion = (s: string | null | undefined) =>
  limpiar(s)
    .replace(/\b(calle|numero|num|no|colonia|col|cp|codigo postal)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Clave de data/fuentes-domicilio-ficticias.json: "calle número colonia cp" normalizado. */
export const claveDomicilio = (calleNumero: string, colonia: string, cp: string) =>
  limpiarDireccion(`${calleNumero} ${colonia} ${cp}`);
