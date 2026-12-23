import type { Alerta, ContextoAlertas, DatoVerificado } from "@/motor/tipos";
import { normalizarTexto } from "@/motor/citas";
import { alertasDeRespaldo, fuenteDato, fuenteDatos, hayDato as hay } from "@/motor/verificacion";
import type { ExtraccionVerificada, FuentesExternas } from "./esquema";

const n = (s: string | null | undefined) => normalizarTexto(s ?? "");
// El revisor escribe texto libre: "Sin revocación" no es un sí y "Ninguna" es un no, pero "Ninguna limitación" no lo es.
const esNo = (d: DatoVerificado) => /^(no|carece)\b|^ningun[ao]?\b(?! (limita|restric))|^sin (facultad|poder)/.test(n(d.valor));
const estaRevocado = (d: DatoVerificado) =>
  /^si\b|^(?:(?!\b(?:no|sin|nunca|ningun[ao]?)\b).)*\brevoca(?:d[ao]|cion)\b(?!\W*no\b)/.test(n(d.valor));
const soloClave = (s: string) => s.toUpperCase().replace(/[^A-ZÑ&0-9]/g, "");

const FORMAS =
  "S\\.? ?A\\.? ?P\\.? ?I\\.? de C\\.? ?V\\.?|S\\.? de R\\.? ?L\\.? de C\\.? ?V\\.?|S\\.? de R\\.? ?L\\.?|S\\.? ?A\\.? de C\\.? ?V\\.?|S\\.? ?A\\.? ?S\\.?|S\\.? ?A\\.?";

/** De dónde sale un valor, para no atribuir al expediente lo que escribió el revisor. */
const origen = (d: DatoVerificado, delExpediente: string, delRevisor: string) => 
  d.revisado === "corregido" ? delRevisor : delExpediente;

/** Denominación vigente y el dato que la da: la última reforma que declara un cambio de denominación. */
function denominacionVigente(e: ExtraccionVerificada): { vigente: string | null; dato: DatoVerificado } {
  let vigente = e.datosGenerales.denominacion.valor;
  let dato: DatoVerificado = e.datosGenerales.denominacion;
  for (const r of e.reformas) {
    const desc = r.descripcion.valor ?? "";
    const m =
      new RegExp(`denominaci[oó]n(?: social)?\\s+a\\s+(.+?(?:${FORMAS}))`, "i").exec(desc) ??
      /denominaci[oó]n(?: social)?\s+a\s+(.+?)(?:\s+y\s+|;|\.|$)/i.exec(desc);
    if (m) {
      vigente = m[1].trim();
      dato = r.descripcion;
    }
  }
  return { vigente, dato };
}

/** Cruza extracción y fuentes externas y genera alertas (reglas deterministas). */
export function generarAlertas(
  ctx: ContextoAlertas<ExtraccionVerificada, FuentesExternas>,
): Alerta[] {
  const { extraccion: e, fuentes } = ctx;
  const razonSocialCapturada = ctx.entradas.razonSocial || undefined;
  const rfcCapturado = ctx.entradas.rfc ? ctx.entradas.rfc.toUpperCase() : undefined;
  const out: Alerta[] = [];
  const g = e.datosGenerales;
  const sf = fuentes ? `SIGER 2.0 (simulado), consulta ${fuentes.fechaConsulta}` : undefined;

  // 1. Campos obligatorios faltantes
  const req: [string, DatoVerificado][] = [
    ["denominación", g.denominacion],
    ["fecha de constitución", g.fechaConstitucion],
    ["notario", g.notario],
    ["folio mercantil", g.folioMercantil],
    ["domicilio social", g.domicilioSocial],
    ["objeto social", e.objetoSocial],
    ["capital social", e.capitalSocial.capitalTotal],
    ["administración", e.administracion.tipo],
  ];
  for (const [nombre, d] of req) {
    if (!hay(d)) {
      out.push({
        nivel: "alta",
        tipo: "faltante",
        mensaje: `No se encontró ${nombre} en el expediente.`,
      });
    }
  }
  if (!e.apoderados.some((a) => hay(a.nombre))) {
    out.push({
      nivel: "alta",
      tipo: "faltante",
      mensaje: "No se encontró ningún apoderado en el expediente.",
    });
  }

  // 2. Consistencia de datos capturados
  const { vigente, dato: datoVigente } = denominacionVigente(e);
  if (razonSocialCapturada) {
    const cap = n(razonSocialCapturada);
    // También vale la denominación inscrita en SIGER: la discrepancia con la vigente ya se alerta aparte.
    const candidatas = [g.denominacion.valor, vigente, fuentes?.siger.denominacion]
      .filter(Boolean)
      .map((x) => n(x));
    if (candidatas.length && !candidatas.includes(cap)) {
      out.push({
        nivel: "alta",
        tipo: "inconsistencia",
        mensaje: `La razón social capturada ("${razonSocialCapturada}") no coincide con la ${origen(datoVigente, "extraída del expediente", "corregida por el revisor")} ("${vigente ?? g.denominacion.valor}").`,
        fuente: fuenteDato(datoVigente.revisado ? datoVigente : g.denominacion),
      });
    }
  }
  if (rfcCapturado && g.rfc.valor && soloClave(rfcCapturado) !== soloClave(g.rfc.valor)) {
    out.push({
      nivel: "alta",
      tipo: "inconsistencia",
      mensaje: `El RFC capturado (${rfcCapturado}) no coincide con el ${origen(g.rfc, "extraído del expediente", "corregido por el revisor")} (${g.rfc.valor}).`,
      fuente: fuenteDato(g.rfc),
    });
  }

  // 3. SIGER vs expediente
  if (fuentes && vigente && n(fuentes.siger.denominacion) !== n(vigente)) {
    out.push({
      nivel: "alta",
      tipo: "inconsistencia",
      mensaje: `La denominación vigente ${origen(datoVigente, "según el expediente", "según la corrección del revisor")} ("${vigente}") no coincide con la inscrita en SIGER ("${fuentes.siger.denominacion}"): posible reforma no inscrita.`,
      fuente: sf,
    });
  }
  if (
    fuentes &&
    g.folioMercantil.valor &&
    n(fuentes.siger.folioMercantil) !== n(g.folioMercantil.valor)
  ) {
    out.push({
      nivel: "alta",
      tipo: "inconsistencia",
      mensaje: `El folio mercantil ${origen(g.folioMercantil, "del expediente", "corregido por el revisor")} (${g.folioMercantil.valor}) difiere del consultado en SIGER (${fuentes.siger.folioMercantil}).`,
      fuente: sf,
    });
  }

  // 4. Reformas que afectan administración o denominación
  for (const r of e.reformas) {
    const desc = n(r.descripcion.valor);
    if (/denominacion|administrador|administracion|consejo/.test(desc)) {
      out.push({
        nivel: "media",
        tipo: "facultades",
        mensaje: `La reforma ${r.escritura.valor ?? ""} modifica denominación o administración: los poderes otorgados antes de esa fecha (${r.fecha.valor ?? "s/f"}) pueden requerir revisión.`,
        fuente: fuenteDatos(r.descripcion.revisado === "corregido" ? [] : [r.descripcion], [r.descripcion, r.escritura, r.fecha]),
      });
    }
  }

  // 5. Apoderados
  for (const a of e.apoderados) {
    const nombre = a.nombre.valor ?? "(sin nombre)";
    const f = a.facultades;
    const faltan: string[] = [];
    const negadas = [f.titulosCredito, f.actosDominio].filter(esNo);
    if (esNo(f.titulosCredito)) faltan.push("títulos de crédito");
    if (esNo(f.actosDominio)) faltan.push("actos de dominio");
    if (faltan.length) {
      out.push({
        nivel: "media",
        tipo: "facultades",
        mensaje: `El apoderado ${nombre} no cuenta con facultades para ${faltan.join(" ni ")}.`,
        fuente: fuenteDatos(
          negadas.every((d) => d.revisado === "corregido") ? [] : [a.nombre, ...negadas, a.escritura],
          [...negadas, a.nombre],
        ),
      });
    }
    if (estaRevocado(a.revocado)) {
      out.push({
        nivel: "alta",
        tipo: "facultades",
        mensaje: `El poder del apoderado ${nombre} aparece revocado.`,
        fuente: fuenteDatos(a.revocado.revisado === "corregido" ? [] : [a.revocado, a.nombre, a.escritura], [a.revocado, a.nombre]),
      });
    }
  }

  // 6. Fuentes externas
  if (fuentes) {
    for (const i of fuentes.ine) {
      if (!i.vigente) {
        out.push({
          nivel: "alta",
          tipo: "vigencia",
          mensaje: `La identificación oficial (INE) de ${i.nombre} no está vigente (venció el ${i.vigenciaHasta}).`,
          fuente: `INE (simulado), consulta ${fuentes.fechaConsulta}`,
        });
      }
    }
    for (const l of fuentes.listas) {
      if (l.similitud >= 0.85) {
        out.push({
          nivel: "alta",
          tipo: "lista",
          mensaje: `Posible coincidencia en ${l.lista}: "${l.nombreBuscado}" con "${l.nombreEncontrado}" (similitud ${Math.round(l.similitud * 100)}%). Es una coincidencia posible; el abogado decide si corresponde a la misma persona.`,
          fuente: `${l.lista} (simulado), consulta ${fuentes.fechaConsulta}`,
        });
      }
    }
    for (const j of fuentes.juicios) {
      if (n(j.estado).includes("tramite")) {
        out.push({
          nivel: "media",
          tipo: "inconsistencia",
          mensaje: `Juicio en trámite: ${j.tipo}, expediente ${j.expediente}, ${j.juzgado}.`,
          fuente: `Consulta de juicios (simulada), ${fuentes.fechaConsulta}`,
        });
      }
    }
    if (!fuentes.maps.coincideConGiro) {
      out.push({
        nivel: "media",
        tipo: "domicilio",
        mensaje: `El domicilio (${fuentes.maps.domicilio}) corresponde a "${fuentes.maps.tipoLugar}", lo cual no coincide con el giro de la sociedad.`,
        fuente: `Mapas (simulado), consulta ${fuentes.fechaConsulta}`,
      });
    }
  }

  // 7. Calidad de respaldo documental (genérica del motor)
  out.push(...alertasDeRespaldo(e));

  const orden = { alta: 0, media: 1, baja: 2 } as const;
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}
