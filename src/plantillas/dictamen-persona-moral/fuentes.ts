import { readFile } from "node:fs/promises";
import path from "node:path";
import { diaDe } from "@/lib/cuota";
import { FuentesExternas, type Extraccion } from "./esquema";

/** Consulta fuentes externas (ficticias) por RFC en data/fuentes-ficticias.json. */
export async function consultarFuentes(
  entradas: Record<string, string>,
  extraccion: Extraccion,
): Promise<FuentesExternas | null> {
  const clave = (entradas.rfc || extraccion.datosGenerales.rfc.valor || "")
    .trim()
    .toUpperCase();
  if (!clave) return null;
  try {
    const raw = await readFile(
      path.join(process.cwd(), "data", "fuentes-ficticias.json"),
      "utf8",
    );
    const todas = JSON.parse(raw) as Record<string, unknown>;
    const fila = todas[clave];
    if (!fila || typeof fila !== "object") return null;
    const hoy = diaDe(new Date());
    const parsed = FuentesExternas.safeParse({
      fechaConsulta: hoy,
      ...(fila as object),
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
