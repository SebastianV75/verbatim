/**
 * Comparación de una cita con el texto de su página. La usan el verificador (servidor) y el
 * visor de PDF (navegador): lo que se da por verificado es exactamente lo que se resalta.
 */

/** Texto normalizado y, por cada carácter, su posición en el texto original. */
function aplanar(s: string): { plano: string; origen: number[] } {
  let plano = "";
  const origen: number[] = [];
  let espacio = true; // el último fue espacio; también al inicio, para no empezar con uno
  let i = 0;
  for (const c of s) {
    const n = c
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[‘’‚‛`´«»“”„‟"']/g, "'")
      .replace(/[‐‑‒–—―−]/g, "-")
      .replace(/\s+/g, " ");
    if (n && !(n === " " && espacio)) {
      plano += n;
      for (let k = 0; k < n.length; k++) origen.push(i);
      espacio = n === " ";
    }
    i += c.length;
  }
  if (espacio) plano = plano.slice(0, -1);
  return { plano, origen };
}

/** Minúsculas, sin acentos, comillas/guiones unificados y espacios colapsados. */
export const normalizarTexto = (s: string): string => aplanar(s).plano;

const MIN_CARACTERES_PAGINA = 20;

/** La página casi no trae texto (escaneo): no hay contra qué comparar la cita. */
export const paginaSinTexto = (texto: string) => texto.replace(/\s/g, "").length < MIN_CARACTERES_PAGINA;

/** Caracteres a cada lado del corte que bastan para decidir. */
const VENTANA = 24;

/** `corte` cae dentro de una palabra o de una cifra ("$1,000" dentro de "$1,000,000"). */
function parteUnaPalabra(texto: string, corte: number): boolean {
  const antes = texto.slice(Math.max(0, corte - VENTANA), corte);
  const despues = texto.slice(corte, corte + VENTANA);
  return (
    (/[\p{L}\p{N}]$/u.test(antes) && /^[\p{L}\p{N}]/u.test(despues)) ||
    (/\d$/.test(antes) && /^[.,']\d/.test(despues)) ||
    (/\d[.,']$/.test(antes) && /^\d/.test(despues))
  );
}

/**
 * Lo que sigue a la cita no cambia lo citado: centavos en cero ("$1,000" en "$1,000.00"), la
 * llamada de una nota al pie pegada a la palabra ("Quiroga1") o un ordinal ("artículo 5o"). Un
 * domicilio o una clave cortados sí cambian: "12" no es "12A", ni "Serie A" es "Serie A1".
 */
function colaInofensiva(texto: string, corte: number): boolean {
  const antes = texto.slice(Math.max(0, corte - VENTANA), corte);
  const despues = texto.slice(corte, corte + VENTANA);
  return (
    (/\d$/.test(antes) && /^\.00?(?![\p{L}\p{N}]|[.,']\d)/u.test(despues)) ||
    (/(^|[^\p{L}\p{N}])\p{L}{4,}$/u.test(antes) && /^\d{1,2}(?![\p{L}\p{N}]|[.,']\d)/u.test(despues)) ||
    (/(^|[^\p{L}\p{N}])\d+$/u.test(antes) && /^[ºª](?![\p{L}\p{N}])/u.test(despues)) ||
    (/(^|[^\p{L}\p{N}])art(\.|iculo) ?\d+$/u.test(antes) && /^o(?![\p{L}\p{N}])/u.test(despues))
  );
}

// Los datos de un expediente citan la misma página muchas veces: se guarda la última.
let ultima: { texto: string; plana: ReturnType<typeof aplanar> } | null = null;
function aplanarPagina(texto: string) {
  if (ultima?.texto !== texto) ultima = { texto, plana: aplanar(texto) };
  return ultima.plana;
}

/**
 * Tramo del texto original (`fin` excluido) donde aparece la cita completa, o `null` si no
 * aparece. Una cita vacía, de un solo carácter o que empieza o termina a media palabra o a media
 * cifra no respalda nada.
 */
export function ubicarCita(texto: string, cita: string): { ini: number; fin: number } | null {
  const buscada = normalizarTexto(cita);
  if (buscada.length < 2 || !/[\p{L}\p{N}]/u.test(buscada)) return null;
  const { plano, origen } = aplanarPagina(texto);
  for (let k = plano.indexOf(buscada); k >= 0; k = plano.indexOf(buscada, k + 1)) {
    const fin = k + buscada.length;
    if (!parteUnaPalabra(plano, k) && (!parteUnaPalabra(plano, fin) || colaInofensiva(plano, fin))) {
      const ultimo = origen[fin - 1];
      return { ini: origen[k], fin: ultimo + String.fromCodePoint(texto.codePointAt(ultimo)!).length };
    }
  }
  return null;
}
