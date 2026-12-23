/**
 * Comparación de una cita con el texto de su página. La usan el verificador (servidor) y el
 * visor de PDF (navegador): lo que se da por verificado es exactamente lo que se resalta.
 */

/** Texto normalizado y, por cada carácter, su posición en el texto original. */
function aplanar(s: string): { plano: string; origen: number[] } {
  let plano = "";
  const origen: number[] = [];
  let i = 0;
  for (const c of s) {
    const n = c
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[‘’‚‛`´«»“”„‟"']/g, "'")
      .replace(/[‐‑‒–—―−]/g, "-")
      .replace(/\s+/g, " ");
    if (n !== " " || (plano && !plano.endsWith(" "))) {
      plano += n;
      for (let k = 0; k < n.length; k++) origen.push(i);
    }
    i += c.length;
  }
  if (plano.endsWith(" ")) plano = plano.slice(0, -1);
  return { plano, origen };
}

/** Minúsculas, sin acentos, comillas/guiones unificados y espacios colapsados. */
export const normalizarTexto = (s: string): string => aplanar(s).plano;

const MIN_CARACTERES_PAGINA = 20;

/** La página casi no trae texto (escaneo): no hay contra qué comparar la cita. */
export const paginaSinTexto = (texto: string) => texto.replace(/\s/g, "").length < MIN_CARACTERES_PAGINA;

/** `corte` cae dentro de una palabra o de una cifra ("1,000" dentro de "1,000,000"). */
function parteUnaPalabra(texto: string, corte: number): boolean {
  const antes = texto.slice(0, corte);
  const despues = texto.slice(corte);
  return (
    (/[\p{L}\p{N}]$/u.test(antes) && /^[\p{L}\p{N}]/u.test(despues)) ||
    (/\d$/.test(antes) && /^[.,]\d/.test(despues)) ||
    (/\d[.,]$/.test(antes) && /^\d/.test(despues))
  );
}

/**
 * Tramo del texto original (`fin` excluido) donde aparece la cita completa, o `null` si no
 * aparece. Una cita vacía, de un solo carácter o que empieza o termina a media palabra o a media
 * cifra no respalda nada.
 */
export function ubicarCita(texto: string, cita: string): { ini: number; fin: number } | null {
  const buscada = normalizarTexto(cita);
  if (buscada.length < 2 || !/[\p{L}\p{N}]/u.test(buscada)) return null;
  const { plano, origen } = aplanar(texto);
  for (let k = plano.indexOf(buscada); k >= 0; k = plano.indexOf(buscada, k + 1)) {
    const fin = k + buscada.length;
    if (!parteUnaPalabra(plano, k) && !parteUnaPalabra(plano, fin)) {
      return { ini: origen[k], fin: origen[fin - 1] + 1 };
    }
  }
  return null;
}
