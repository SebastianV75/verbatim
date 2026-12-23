/** Lógica de la cuota diaria de consultas reales por despacho (sin dependencias). */

export const LIMITE_POR_DEFECTO = 20;
export const ZONA_HORARIA = "America/Mexico_City";

export type Consumo = { dia: string; usadas: number };

/** Entero mayor o igual a 0; si falta o no es válido, el valor por defecto. */
export function limiteDiario(valor: string | undefined): number {
  const texto = valor?.trim() ?? "";
  return /^\d+$/.test(texto) ? Number(texto) : LIMITE_POR_DEFECTO;
}

/** Fecha AAAA-MM-DD en México: la de la cuota y la de los documentos (en UTC, por la tarde ya es mañana). */
export function diaDe(fecha: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_HORARIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(fecha);
}

/** Nuevo consumo tras sumar una consulta, o null si el límite del día ya se alcanzó. */
export function sumarConsulta(guardado: unknown, limite: number, dia: string): Consumo | null {
  const previo = guardado as Partial<Consumo> | null | undefined;
  const usadas = previo?.dia === dia && typeof previo.usadas === "number" ? previo.usadas : 0;
  return usadas < limite ? { dia, usadas: usadas + 1 } : null;
}
