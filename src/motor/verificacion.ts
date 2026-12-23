import { paginaSinTexto, ubicarCita } from "./citas";
import type { Alerta, Dato, DatoVerificado, Revision, Verificada } from "./tipos";

export function esDato(v: unknown): v is Dato {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return "valor" in o && "cita" in o && "pagina" in o && "documento" in o;
}

const nombreBase = (ruta: string) => ruta.split("/").pop()!.normalize("NFC").toLowerCase();

/** Nombre, tal como está en el expediente, del documento citado; `undefined` si no está o es ambiguo. */
function resolverDocumento(textos: Record<string, string[]>, documento: string): string | undefined {
  if (Object.hasOwn(textos, documento)) return documento;
  const base = nombreBase(documento);
  const candidatos = Object.keys(textos).filter((k) => nombreBase(k) === base);
  return candidatos.length === 1 ? candidatos[0] : undefined;
}

function verificarDato(d: Dato, textos: Record<string, string[]>): DatoVerificado {
  if (d.valor === null || d.valor === undefined) return { ...d, verificacion: "no_encontrado" };
  // Valor sin documento ni cita (p. ej. facultad "no" por ausencia): nada que respalde.
  if (!d.documento || !d.cita?.trim() || !d.pagina) return { ...d, verificacion: "no_encontrado" };

  const documento = resolverDocumento(textos, d.documento);
  // La fuente citada no existe: no hay nada que cotejar a la vista.
  if (documento === undefined) return { ...d, verificacion: "cita_no_coincide" };
  const paginas = textos[documento];
  // Sin páginas: el archivo está en el expediente, pero no se pudo leer como texto.
  if (paginas.length === 0) return { ...d, documento, verificacion: "verificacion_visual" };
  const texto: string | undefined = paginas[d.pagina - 1];
  if (texto === undefined) return { ...d, documento, verificacion: "cita_no_coincide" };
  if (paginaSinTexto(texto)) return { ...d, documento, verificacion: "verificacion_visual" };
  return { ...d, documento, verificacion: ubicarCita(texto, d.cita) ? "verificado" : "cita_no_coincide" };
}

/**
 * Recorre cualquier extracción y verifica que cada cita exista en el texto
 * del documento y la página citados.
 */
export function verificarCitas<E>(
  extraccion: E,
  textosPorDocumento: Record<string, string[]>,
): Verificada<E> {
  const recorrer = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(recorrer);
    if (esDato(v)) return verificarDato(v, textosPorDocumento);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, recorrer(x)]),
      );
    }
    return v;
  };
  return recorrer(extraccion) as Verificada<E>;
}

/**
 * La extracción tal como queda después de la revisión: cada valor corregido sustituye al
 * extraído y deja de llevar la fuente del expediente, porque ya no sale de ahí. Un valor confirmado
 * conserva su fuente y su verificación: que lo confirme el revisor no verifica la cita.
 */
export function aplicarRevision<T>(
  extraccion: T,
  { correcciones, confirmados }: Pick<Revision, "correcciones" | "confirmados">,
): T {
  const recorrer = (v: unknown, ruta: string): unknown => {
    if (Array.isArray(v)) return v.map((x, i) => recorrer(x, `${ruta}[${i}]`));
    if (esDato(v)) {
      const valor = correcciones[ruta]?.trim();
      return valor
        ? { ...v, valor, documento: null, pagina: null, cita: null, revisado: "corregido" }
        : { ...v, revisado: confirmados.includes(ruta) && confirmable(v as DatoVerificado) ? "confirmado" : undefined };
    }
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, recorrer(x, ruta ? `${ruta}.${k}` : k)]));
    }
    return v;
  };
  return recorrer(extraccion, "") as T;
}

/** Hay un valor extraído que el código no pudo verificar: el revisor puede confirmarlo a mano. */
export const confirmable = (d: DatoVerificado) => !!d.valor?.trim() && d.verificacion !== "verificado";

// Un "No" suele salir de que el poder no menciona la facultad: ahí no hay cita que dar.
const ADMITE_SIN_CITA = /\.(facultades\.\w+|revocado)$/;

/** Por qué un valor extraído no llega al Word mientras el revisor no lo confirme o lo corrija; null si llega. */
export function sinRespaldo(ruta: string, d: DatoVerificado): "no_coincide" | "sin_cita" | null {
  if (d.valor === null) return null;
  if (d.verificacion === "cita_no_coincide") return "no_coincide";
  const falta = d.verificacion === "no_encontrado" || !d.documento || !d.cita;
  return falta && !ADMITE_SIN_CITA.test(ruta) ? "sin_cita" : null;
}

/** El dato tiene un valor del expediente o del revisor. */
export const hayDato = (d: DatoVerificado) => d.valor !== null && (!!d.revisado || d.verificacion !== "no_encontrado");

const pagina = (d: DatoVerificado) => (d.documento ? `${d.documento}${d.pagina ? ` p. ${d.pagina}` : ""}` : undefined);

/** Texto "documento p. N" de la fuente de un dato, si la tiene, o que lo puso el revisor. */
export function fuenteDato(d: DatoVerificado): string | undefined {
  if (d.revisado === "corregido") return "Corregido por el abogado revisor";
  const fuente = pagina(d);
  if (d.revisado !== "confirmado") return fuente;
  return fuente ? `${fuente} (confirmado por el abogado revisor)` : "Confirmado por el abogado revisor";
}

/**
 * Fuente de una alerta que se apoya en varios datos: el documento del primero de `base` que siga
 * saliendo del expediente y, si el revisor corrigió alguno de los `mostrados`, también se dice.
 * No menciona las confirmaciones: pueden ser de solo una parte de lo que dice la alerta.
 */
export function fuenteDatos(base: DatoVerificado[], mostrados: DatoVerificado[]): string | undefined {
  const delExpediente = base.find((d) => d.revisado !== "corregido" && d.documento);
  const corregido = mostrados.find((d) => d.revisado === "corregido");
  if (!delExpediente) return corregido && fuenteDato(corregido);
  return `${pagina(delExpediente)}${corregido ? "; con valores corregidos por el abogado revisor" : ""}`;
}

/**
 * Alertas genéricas de calidad de respaldo: citas que no aparecen en el texto
 * y documentos escaneados que requieren verificación visual.
 */
export function alertasDeRespaldo(extraccion: unknown): Alerta[] {
  const out: Alerta[] = [];
  const visuales = new Map<string, number>();
  const recorrer = (v: unknown, ruta: string) => {
    if (Array.isArray(v)) return v.forEach((x, i) => recorrer(x, `${ruta}[${i}]`));
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if ("verificacion" in o && "cita" in o) {
      const d = o as DatoVerificado;
      if (d.revisado) return;
      if (d.verificacion === "cita_no_coincide") {
        out.push({
          nivel: "media",
          tipo: "inconsistencia",
          mensaje: `Dato sin respaldo en el documento (${ruta}): la cita no se encontró en el texto.`,
          fuente: fuenteDato(d),
        });
      } else if (d.verificacion === "verificacion_visual") {
        const clave = d.documento ?? "(sin documento)";
        visuales.set(clave, (visuales.get(clave) ?? 0) + 1);
      }
      return;
    }
    for (const [k, x] of Object.entries(o)) recorrer(x, ruta ? `${ruta}.${k}` : k);
  };
  recorrer(extraccion, "");
  for (const [doc, cuantos] of visuales) {
    out.push({
      nivel: "baja",
      tipo: "inconsistencia",
      mensaje: `Revisar contra el documento escaneado: ${cuantos} dato(s) de ${doc} no se pudieron verificar con texto.`,
      fuente: doc,
    });
  }
  return out;
}
