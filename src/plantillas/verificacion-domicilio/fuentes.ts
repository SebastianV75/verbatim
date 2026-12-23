import { readFile } from "node:fs/promises";
import path from "node:path";
import { diaDe } from "@/lib/cuota";
import { FuentesDomicilio, type Extraccion } from "./esquema";
import { claveDomicilio } from "./normalizar";

/** Consulta simulada de mapas (ficticia) por el domicilio del comprobante. */
export async function consultarFuentes(
  _entradas: Record<string, string>,
  extraccion: Extraccion,
): Promise<FuentesDomicilio | null> {
  const { calleNumero, colonia, codigoPostal } = extraccion.domicilio;
  if (!calleNumero.valor || !colonia.valor || !codigoPostal.valor) return null;
  try {
    const raw = await readFile(
      path.join(process.cwd(), "data", "fuentes-domicilio-ficticias.json"),
      "utf8",
    );
    const todas = JSON.parse(raw) as Record<string, object>;
    const fila = todas[claveDomicilio(calleNumero.valor, colonia.valor, codigoPostal.valor)];
    if (!fila) return null;
    const parsed = FuentesDomicilio.safeParse({
      fechaConsulta: diaDe(new Date()),
      ...fila,
    });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
