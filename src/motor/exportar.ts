import { slugArchivo } from "./archivo";
import type { Plantilla, ResultadoConsulta, Revision, Sello } from "./tipos";
import { aplicarRevision } from "./verificacion";

/**
 * Word y nombre de archivo de un resultado ya revisado. Las alertas se vuelven a calcular con
 * los valores del revisor; las fuentes externas no se consultan otra vez.
 */
export async function exportar(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  plantilla: Plantilla<any, any>,
  resultado: ResultadoConsulta,
  revision: Revision,
  sello?: Sello,
): Promise<{ nombre: string; archivo: Buffer }> {
  const alertas = plantilla.generarAlertas({
    extraccion: aplicarRevision(resultado.extraccion, revision.correcciones),
    fuentes: resultado.fuentes,
    entradas: resultado.entradas,
    generadoEn: resultado.generadoEn,
  });
  const nombre =
    (plantilla.nombreArchivo?.(resultado, revision) ?? "").replace(/[^A-Za-z0-9._-]/g, "") ||
    `${slugArchivo(plantilla.id) || "documento"}.docx`;
  return { nombre, archivo: await plantilla.generarDocx({ ...resultado, alertas }, revision, sello) };
}
