import {
  AlignmentType,
  Constructor,
  Paragraph,
  Table,
  cap,
  empaquetarDocx,
  lineas,
  notaDeAlertas,
  parrafo,
  t,
  tabla,
} from "@/motor/docx";
import { diaDe } from "@/lib/cuota";
import type { DatoVerificado, Estatus, ResultadoConsulta, Revision, Sello } from "@/motor/tipos";
import type { ExtraccionVerificada, FuentesDomicilio } from "./esquema";

/** El motor fija los valores de estatus; aquí solo cambian sus etiquetas. */
const ESTATUS: Record<Estatus, string> = {
  procedente: "DOMICILIO VERIFICADO",
  procedente_con_observaciones: "DOMICILIO CON OBSERVACIONES",
  no_procedente: "DOMICILIO NO VERIFICADO",
};

const seccion = (texto: string) =>
  new Paragraph({
    spacing: { before: 200, after: 80 },
    children: [t(texto, { bold: true, size: 24, color: "1F3A5F" })],
  });

/** Genera la Ficha de verificación de domicilio (una página, editable). */
export async function generarDocx(
  resultado: ResultadoConsulta<ExtraccionVerificada, FuentesDomicilio>,
  revision: Revision,
  sello?: Sello,
): Promise<Buffer> {
  const e = resultado.extraccion;
  const fechaConsulta = diaDe(new Date(resultado.generadoEn));
  const c = new Constructor(revision.correcciones ?? {}, fechaConsulta);
  const nombre = resultado.entradas.nombre ?? "";
  const abogado = revision.abogado?.trim() ?? "";
  const declarado = resultado.entradas.domicilioDeclarado ?? "";

  const filas: [string, string, DatoVerificado][] = [
    ["Titular", "titular", e.titular],
    ["Calle y número", "domicilio.calleNumero", e.domicilio.calleNumero],
    ["Colonia", "domicilio.colonia", e.domicilio.colonia],
    ["Código postal", "domicilio.codigoPostal", e.domicilio.codigoPostal],
    ["Municipio", "domicilio.municipio", e.domicilio.municipio],
    ["Estado", "domicilio.estado", e.domicilio.estado],
    ["Emisor", "emisor", e.emisor],
    ["Tipo de comprobante", "tipoComprobante", e.tipoComprobante],
    ["Número de servicio o cuenta", "numeroServicio", e.numeroServicio],
    ["Fecha de emisión", "fechaEmision", e.fechaEmision],
    ["Periodo facturado", "periodoFacturado", e.periodoFacturado],
  ];

  const hijos: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [t("Ficha de verificación de domicilio", { bold: true, size: 32, color: "1F3A5F" })],
    }),
    parrafo([t("Titular declarado: ", { bold: true }), t(nombre || "No capturado")]),
    parrafo([t("Domicilio declarado: ", { bold: true }), t(declarado || "No capturado")]),
    parrafo([t("Fecha de consulta: ", { bold: true }), t(fechaConsulta)]),
    seccion("Datos del comprobante"),
    tabla(
      ["Dato", "Valor"],
      filas.map(([etiqueta, ruta, d]) => [[t(etiqueta, { bold: true })], c.dato(ruta, d)]),
    ),
  ];

  const maps = resultado.fuentes?.maps;
  hijos.push(
    parrafo([
      t("Mapas (simulado): ", { bold: true }),
      t(
        maps
          ? `${maps.existe ? "domicilio localizado" : "domicilio no localizado"}; tipo de lugar: ${maps.tipoLugar} — fecha de consulta ${resultado.fuentes?.fechaConsulta}`
          : "sin registro para este domicilio.",
      ),
    ]),
    seccion("Alertas"),
  );

  if (resultado.alertas.length) {
    for (const a of resultado.alertas) {
      hijos.push(
        parrafo([
          t(`${cap(a.nivel)}: `, { bold: true, size: 18 }),
          t(`${a.mensaje}${a.fuente ? ` (${a.fuente})` : ""}`, { size: 18 }),
        ]),
      );
    }
  } else hijos.push(parrafo([t("No se generaron alertas.")]));
  hijos.push(...notaDeAlertas(revision.correcciones, resultado.fuentes !== null));

  hijos.push(
    seccion("Conclusión"),
    parrafo([t(ESTATUS[revision.estatus], { bold: true, color: "1F3A5F" })]),
    parrafo([
      t("Observaciones del revisor: ", { bold: true }),
      ...lineas(revision.observaciones.trim() || "Sin observaciones adicionales."),
    ]),
    new Paragraph({
      spacing: { before: 360 },
      children: [t("______________________________________")],
    }),
    parrafo([t(abogado ? `Revisó: ${abogado}` : "Revisó: ______________________________")]),
    parrafo([t(`Fecha: ${fechaConsulta}`)]),
  );

  return empaquetarDocx({
    titulo: `Ficha de verificación de domicilio — ${nombre || e.titular.valor || ""}`,
    encabezado: "Verbatim — borrador para revisión",
    hijos,
    footnotes: c.footnotes,
    sello,
  });
}
