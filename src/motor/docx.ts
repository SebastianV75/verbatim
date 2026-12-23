import {
  AlignmentType,
  BorderStyle,
  Document,
  FootnoteReferenceRun,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type ParagraphChild,
} from "docx";
import type { DatoVerificado, Revision, Sello } from "./tipos";
import { aplicarRevision, confirmable, esDato, sinRespaldo } from "./verificacion";

export type { ParagraphChild };
export { AlignmentType, Paragraph, Table };

export const NO_ENCONTRADO = "No encontrado en el expediente";
export const FUENTE = "Calibri";

type Footnotes = Record<number, { children: Paragraph[] }>;

/**
 * Construye los runs de cada dato con su nota al pie (fuente, página, cita y
 * fecha de consulta), aplica las correcciones y confirmaciones del revisor por ruta y marca los
 * datos no encontrados o por verificar visualmente.
 */
export class Constructor {
  footnotes: Footnotes = {};
  private n = 0;
  private correcciones: Record<string, string>;
  private confirmados: Set<string>;
  constructor(
    revision: Pick<Revision, "correcciones" | "confirmados">,
    private fechaConsulta: string,
  ) {
    this.correcciones = revision.correcciones;
    this.confirmados = new Set(revision.confirmados);
  }

  /** Valor vigente de un dato que se repite fuera de su campo (p. ej. en el título), sin nota. */
  vigente(ruta: string, valor: string): string {
    return this.correcciones[ruta]?.trim() || valor;
  }

  /** Nota al pie. */
  nota(texto: string): FootnoteReferenceRun {
    this.n += 1;
    this.footnotes[this.n] = {
      children: [new Paragraph({ children: [new TextRun({ text: texto, size: 16, font: FUENTE })] })],
    };
    return new FootnoteReferenceRun(this.n);
  }

  /** Dato extraído como runs de texto con nota al pie de la fuente. */
  dato(ruta: string, d: DatoVerificado): ParagraphChild[] {
    const corr = this.correcciones[ruta];
    if (corr !== undefined && corr.trim() !== "") {
      const orig =
        d.valor === null || d.verificacion === "cita_no_coincide"
          ? `Valor del expediente: ${NO_ENCONTRADO}`
          : d.verificacion === "no_encontrado"
            ? `Valor extraído, sin cita del expediente: ${d.valor}`
            : `Valor del expediente: ${d.valor}`;
      return [...lineas(corr.trim()), this.nota(`Corregido por el abogado revisor. ${orig}.`)];
    }
    if (d.valor === null) return [new TextRun({ text: NO_ENCONTRADO, italics: true, color: "9A3412", font: FUENTE })];
    if (this.confirmados.has(ruta) && confirmable(d)) {
      return [new TextRun({ text: d.valor, font: FUENTE }), this.nota(this.notaConfirmado(d))];
    }
    const falta = sinRespaldo(ruta, d);
    if (falta === "no_coincide") {
      return [
        new TextRun({ text: NO_ENCONTRADO, italics: true, color: "9A3412", font: FUENTE }),
        this.nota(
          `El dato extraído no pudo respaldarse con el texto de ${d.documento ?? "el documento"}${d.pagina ? `, p. ${d.pagina}` : ""}; fecha de consulta ${this.fechaConsulta}.`,
        ),
      ];
    }
    if (falta === "sin_cita") {
      return [
        new TextRun({ text: NO_ENCONTRADO, italics: true, color: "9A3412", font: FUENTE }),
        this.nota("Se extrajo un valor, pero sin una cita del expediente que lo respalde."),
      ];
    }
    if (d.verificacion === "no_encontrado" || !d.documento || !d.cita) return [new TextRun({ text: d.valor, font: FUENTE })];
    const runs: ParagraphChild[] = [new TextRun({ text: d.valor, font: FUENTE })];
    if (d.verificacion === "verificacion_visual") {
      runs.push(new TextRun({ text: " (verificar contra documento escaneado)", italics: true, color: "B45309", size: 18, font: FUENTE }));
    }
    runs.push(
      this.nota(
        `Fuente: ${d.documento}, p. ${d.pagina ?? "s/n"} — «${d.cita}» — fecha de consulta ${this.fechaConsulta}`,
      ),
    );
    return runs;
  }

  /** Nota de un valor confirmado: dice quién lo confirmó y por qué el código no lo verificó. */
  private notaConfirmado(d: DatoVerificado): string {
    const confirmo = "Confirmado por el abogado revisor.";
    if (d.verificacion === "no_encontrado" || !d.documento || !d.cita) return `${confirmo} El valor extraído no trae cita del expediente.`;
    const fuente = `${d.documento}, p. ${d.pagina ?? "s/n"} — «${d.cita}» — fecha de consulta ${this.fechaConsulta}`;
    return d.verificacion === "verificacion_visual"
      ? `${confirmo} Página escaneada, sin texto para comprobar la cita: ${fuente}`
      : `${confirmo} La cita extraída no se encontró en el texto del documento: ${fuente}`;
  }
}

export const t = (
  text: string,
  o: { bold?: boolean; italics?: boolean; size?: number; color?: string } = {},
) => new TextRun({ text, font: FUENTE, ...o });

/** Texto que escribió el revisor: un salto de línea suyo es un salto de línea en Word. */
export const lineas = (texto: string) =>
  texto.split(/\r\n?|\n/).map((text, i) => new TextRun({ text, font: FUENTE, break: i ? 1 : 0 }));

/** Debajo de las alertas de un documento con cambios del revisor: qué parte de ellas es anterior a la revisión. */
export function notaDeAlertas(extraccion: unknown, revision: Revision, hayConsultas: boolean): Paragraph[] {
  // Solo se nombra lo que de verdad cambió algún dato.
  const hechos = new Set<DatoVerificado["revisado"]>();
  const recorrer = (v: unknown) => {
    if (esDato(v)) hechos.add((v as DatoVerificado).revisado);
    else if (v && typeof v === "object") Object.values(v).forEach(recorrer);
  };
  recorrer(aplicarRevision(extraccion, revision));
  const que = [hechos.has("corregido") && "correcciones", hechos.has("confirmado") && "confirmaciones"].filter(Boolean);
  return que.length
    ? [
        new Paragraph({
          spacing: { before: 80, after: 80 },
          children: [
            t(
              `Las alertas toman en cuenta las ${que.join(" y ")} del abogado revisor.${hayConsultas ? " Las consultas externas se hicieron antes de la revisión, con los datos originales." : ""}`,
              { italics: true, size: 18 },
            ),
          ],
        }),
      ]
    : [];
}

export const h1 = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 120 },
    children: [new TextRun({ text, font: FUENTE, bold: true, size: 28, color: "1F3A5F" })],
  });

export const parrafo = (children: ParagraphChild[]) =>
  new Paragraph({ spacing: { after: 80 }, children });

export const campo = (etiqueta: string, valor: ParagraphChild[]) =>
  parrafo([t(`${etiqueta}: `, { bold: true }), ...valor]);

const borde = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };

function celda(children: ParagraphChild[], opts: { cabecera?: boolean; ancho?: number } = {}) {
  return new TableCell({
    borders: bordes,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    width: opts.ancho ? { size: opts.ancho, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.cabecera ? { type: ShadingType.CLEAR, fill: "E8EEF6", color: "auto" } : undefined,
    children: [new Paragraph({ children })],
  });
}

export function tabla(cabeceras: string[], filas: ParagraphChild[][][]) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: cabeceras.map((c) => celda([t(c, { bold: true, size: 18 })], { cabecera: true })),
      }),
      ...filas.map((f) => new TableRow({ children: f.map((c) => celda(c)) })),
    ],
  });
}

export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Ensambla el documento Word con encabezado, pie con paginación y notas al pie. */
export async function empaquetarDocx(opciones: {
  titulo: string;
  encabezado: string;
  hijos: (Paragraph | Table)[];
  footnotes: Footnotes;
  sello?: Sello;
}): Promise<Buffer> {
  const { sello } = opciones;
  const doc = new Document({
    creator: "Verbatim",
    title: opciones.titulo,
    styles: { default: { document: { run: { font: FUENTE, size: 21 } } } },
    footnotes: opciones.footnotes,
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              ...(sello?.encabezado
                ? [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [t(sello.encabezado, { bold: true, size: 24, color: "9A3412" })],
                    }),
                  ]
                : []),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [t(opciones.encabezado, { size: 16, color: "777777", italics: true })],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: ["Página ", PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES], size: 16, font: FUENTE }),
                ],
              }),
            ],
          }),
        },
        children: [
          ...opciones.hijos,
          ...(sello?.lineas ?? []).map(
            (linea, i) =>
              new Paragraph({
                spacing: { before: i === 0 ? 240 : 0 },
                children: [t(linea, { size: 18, color: "555555" })],
              }),
          ),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
