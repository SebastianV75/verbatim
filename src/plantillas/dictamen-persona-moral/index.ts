import type { Plantilla } from "@/motor/tipos";
import { generarAlertas } from "./alertas";
import { generarDocx } from "./docx";
import { Extraccion, ResultadoDictamen, type FuentesExternas } from "./esquema";
import { consultarFuentes } from "./fuentes";
import { instrucciones } from "./instrucciones";

type Extr = Extraccion;

export const dictamenPersonaMoral: Plantilla<Extr, FuentesExternas> = {
  id: "dictamen-persona-moral",
  nombre: "Dictamen Legal de Persona Moral",
  descripcion:
    "Dictamen legal de una sociedad mercantil a partir de su expediente corporativo (acta constitutiva, reformas y poderes), con la fuente de cada dato, cruce con fuentes externas y alertas.",
  entradas: [
    { id: "razonSocial", etiqueta: "Razón social", requerido: true },
    { id: "rfc", etiqueta: "RFC", requerido: true },
  ],
  esquema: Extraccion,
  esquemaResultado: ResultadoDictamen,
  instrucciones,
  resolverEntradas: (entradas, extraccion) => ({
    ...entradas,
    razonSocial:
      entradas.razonSocial || extraccion.datosGenerales.denominacion.valor || "",
    rfc: (entradas.rfc || extraccion.datosGenerales.rfc.valor || "").toUpperCase(),
  }),
  consultarFuentes,
  generarAlertas,
  generarDocx,
  nombreArchivo: (r, revision) => {
    const vigente = revision.correcciones["datosGenerales.rfc"]?.trim() || r.entradas.rfc || "";
    const rfc = vigente.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 13);
    return `dictamen-${rfc || "legal"}.docx`;
  },
  demos: [
    {
      slug: "empresa-limpia",
      nombre: "Empresa limpia",
      entradas: { razonSocial: "Comercializadora Valle Norte, S.A. de C.V.", rfc: "CVN190315AB1" },
    },
    {
      slug: "empresa-con-problemas",
      nombre: "Empresa con problemas",
      entradas: { razonSocial: "Grupo Industrial Sierra Alta, S.A. de C.V.", rfc: "GIS180622KX4" },
    },
    {
      slug: "empresa-en-lista",
      nombre: "Empresa en lista",
      entradas: { razonSocial: "Logística Desierto Dorado, S.A. de C.V.", rfc: "LDD170908QZ5" },
    },
  ],
};
