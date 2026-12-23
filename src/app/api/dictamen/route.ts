import { NextResponse } from "next/server";
import { exigirDespacho, selloDeAutoria } from "@/lib/despacho";
import { exportar } from "@/motor/exportar";
import { procesar } from "@/motor/proceso";
import { Revision, type Sello } from "@/motor/tipos";
import { obtenerPlantilla, PLANTILLA_POR_DEFECTO } from "@/plantillas";

const SELLO_DEMO: Sello = {
  encabezado: "DEMOSTRACIÓN: datos ficticios, sin validez",
  lineas: ["Documento de demostración generado a partir de un expediente ficticio. No tiene validez."],
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    // El navegador no es fuente de confianza para saber si un resultado es demo: con
    // `demo` se descarta el resultado que envíe y se recalcula desde el expediente
    // ficticio. Cualquier otra cosa es real y solo la exporta el socio del despacho.
    const demo = String(body.demo ?? "").trim();
    const despacho = demo ? null : await exigirDespacho({ soloSocio: true });
    if (despacho?.rechazo) return despacho.rechazo;
    const idPlantilla = String(body.plantilla ?? body.resultado?.plantilla ?? PLANTILLA_POR_DEFECTO);
    const plantilla = obtenerPlantilla(idPlantilla);
    if (!plantilla) {
      return NextResponse.json({ error: `Plantilla desconocida: "${idPlantilla}".` }, { status: 404 });
    }
    const ejemplo = plantilla.demos.find((d) => d.slug === demo);
    if (demo && !ejemplo) {
      return NextResponse.json({ error: `No se encontró el expediente demo "${demo}".` }, { status: 404 });
    }
    const resultado = ejemplo
      ? await procesar({ plantilla, entradas: ejemplo.entradas, archivos: [], demo: ejemplo.slug })
      : plantilla.esquemaResultado.parse(body.resultado);
    const revision = Revision.parse(body.revision);
    const sello = despacho ? await selloDeAutoria(despacho.orgId) : SELLO_DEMO;
    const { nombre, archivo } = await exportar(plantilla, resultado, revision, sello);
    return new NextResponse(new Uint8Array(archivo), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${nombre}"`,
      },
    });
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : "Solicitud inválida";
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }
}
