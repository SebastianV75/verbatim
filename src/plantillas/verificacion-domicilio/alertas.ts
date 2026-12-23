import { diaDe } from "@/lib/cuota";
import type { Alerta, ContextoAlertas, DatoVerificado } from "@/motor/tipos";
import { alertasDeRespaldo, fuenteDato, hayDato as hay } from "@/motor/verificacion";
import type { ExtraccionVerificada, FuentesDomicilio } from "./esquema";
import { fechaISO, limpiar, limpiarDireccion } from "./normalizar";

export const MESES_VIGENCIA = 3;

/** De dónde sale el valor de un dato, para no atribuir al comprobante lo que escribió el revisor. */
const origen = (d: DatoVerificado) => (d.revisado === "corregido" ? "según la corrección del revisor" : "del comprobante");

/** Fecha límite: la de consulta menos los meses de vigencia (AAAA-MM-DD). */
function fechaLimite(fechaConsulta: string): string {
  const [a, m, d] = fechaConsulta.split("-").map(Number);
  const mes = m - 1 - MESES_VIGENCIA;
  const ultimoDia = new Date(Date.UTC(a, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, mes, Math.min(d, ultimoDia))).toISOString().slice(0, 10);
}

/** Cruza el comprobante con lo declarado (reglas deterministas). */
export function generarAlertas(
  ctx: ContextoAlertas<ExtraccionVerificada, FuentesDomicilio>,
): Alerta[] {
  const { extraccion: e, fuentes, entradas, generadoEn } = ctx;
  const out: Alerta[] = [];
  const dom = e.domicilio;
  // Fecha de consulta del resultado: la misma con la que se emitió (generadoEn).
  const hoy = diaDe(generadoEn ? new Date(generadoEn) : new Date());

  // 1. Faltantes
  const requeridos: [string, DatoVerificado, Alerta["nivel"]][] = [
    ["el titular", e.titular, "alta"],
    ["la calle y número", dom.calleNumero, "alta"],
    ["la colonia", dom.colonia, "media"],
    ["el código postal", dom.codigoPostal, "alta"],
    ["el municipio", dom.municipio, "media"],
    ["el estado", dom.estado, "media"],
    ["el emisor del comprobante", e.emisor, "alta"],
    ["el tipo de comprobante", e.tipoComprobante, "media"],
    ["el número de servicio o cuenta", e.numeroServicio, "media"],
    ["la fecha de emisión", e.fechaEmision, "alta"],
    ["el periodo facturado", e.periodoFacturado, "baja"],
  ];
  for (const [nombre, d, nivel] of requeridos) {
    if (!hay(d)) {
      out.push({ nivel, tipo: "faltante", mensaje: `No se encontró ${nombre} en el comprobante.` });
    }
  }

  // 2. Antigüedad
  const escrita = e.fechaEmision.valor;
  if (hay(e.fechaEmision) && escrita) {
    const emision = fechaISO(escrita);
    const fuente = fuenteDato(e.fechaEmision);
    if (!emision) {
      out.push({
        nivel: "media",
        tipo: "vigencia",
        mensaje: `No se pudo interpretar la fecha de emisión ("${escrita}"); revisar la antigüedad a mano.`,
        fuente,
      });
    } else if (emision > hoy) {
      out.push({
        nivel: "alta",
        tipo: "inconsistencia",
        mensaje: `La fecha de emisión (${emision}) es posterior a la fecha de consulta (${hoy}).`,
        fuente,
      });
    } else if (emision < fechaLimite(hoy)) {
      out.push({
        nivel: "alta",
        tipo: "vigencia",
        mensaje: `El comprobante tiene más de ${MESES_VIGENCIA} meses de antigüedad: emitido el ${emision}, consultado el ${hoy}.`,
        fuente,
      });
    }
  }

  // 3. Titular declarado
  if (entradas.nombre && e.titular.valor && limpiar(entradas.nombre) !== limpiar(e.titular.valor)) {
    out.push({
      nivel: "alta",
      tipo: "inconsistencia",
      mensaje: `El titular ${origen(e.titular)} ("${e.titular.valor}") no coincide con el declarado ("${entradas.nombre}").`,
      fuente: fuenteDato(e.titular),
    });
  }

  // 4. Domicilio declarado
  if (entradas.domicilioDeclarado) {
    const declarado = ` ${limpiarDireccion(entradas.domicilioDeclarado)} `;
    const contiene = (v: string) => declarado.includes(` ${limpiarDireccion(v)} `);
    const cpDeclarado = entradas.domicilioDeclarado.match(/\b\d{5}\b/g)?.at(-1);
    const cp = dom.codigoPostal.valor?.match(/\b\d{5}\b/)?.[0] ?? dom.codigoPostal.valor?.trim();
    if (cp && cpDeclarado && cp !== cpDeclarado) {
      out.push({
        nivel: "alta",
        tipo: "domicilio",
        mensaje: `El código postal ${origen(dom.codigoPostal)} (${cp}) no coincide con el declarado (${cpDeclarado}).`,
        fuente: fuenteDato(dom.codigoPostal),
      });
    }
    const partes: [string, DatoVerificado][] = [
      ["La calle y número", dom.calleNumero],
      ["La colonia", dom.colonia],
    ];
    for (const [nombre, d] of partes) {
      if (d.valor && !contiene(d.valor)) {
        out.push({
          nivel: "alta",
          tipo: "domicilio",
          mensaje: `${nombre} ${origen(d)} ("${d.valor}") no coincide con el domicilio declarado.`,
          fuente: fuenteDato(d),
        });
      }
    }
  }

  // 5. Mapas (simulado)
  if (fuentes && (!fuentes.maps.existe || !fuentes.maps.esHabitacionOLocal)) {
    out.push({
      nivel: "media",
      tipo: "domicilio",
      mensaje: fuentes.maps.existe
        ? `El domicilio corresponde a "${fuentes.maps.tipoLugar}", que no es habitación ni local.`
        : "El domicilio no se localizó en mapas.",
      fuente: `Mapas (simulado), consulta ${fuentes.fechaConsulta}`,
    });
  }

  // 6. Calidad de respaldo documental (genérica del motor)
  out.push(...alertasDeRespaldo(e));

  const orden = { alta: 0, media: 1, baja: 2 } as const;
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}
