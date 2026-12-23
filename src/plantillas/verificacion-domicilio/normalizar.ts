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

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/**
 * Fecha AAAA-MM-DD de un texto que ya la trae así (extracción) o como la escribe una persona:
 * "1 de enero de 2026", "1 ene 2026" o "01/01/2026" (día primero). `null` si no es una fecha.
 */
export function fechaISO(texto: string): string | null {
  const s = normalizarTexto(texto);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const numeros = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  const palabras = /^(\d{1,2}) (?:de )?([a-z]{3})[a-z]*\.? (?:del? )?(\d{4})$/.exec(s);
  const [a, m, d] = iso
    ? [iso[1], iso[2], iso[3]]
    : numeros
      ? [numeros[3], numeros[2], numeros[1]]
      : palabras
        ? [palabras[3], String(MESES.indexOf(palabras[2]) + 1), palabras[1]]
        : [];
  if (!a || !m || !d) return null;
  const fecha = `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const t = Date.parse(`${fecha}T00:00:00Z`);
  // Date admite 2026-02-31 como 3 de marzo: solo vale si regresa la misma fecha.
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === fecha ? fecha : null;
}

/** Clave de data/fuentes-domicilio-ficticias.json: "calle número colonia cp" normalizado. */
export const claveDomicilio = (calleNumero: string, colonia: string, cp: string) =>
  limpiarDireccion(`${calleNumero} ${colonia} ${cp}`);
