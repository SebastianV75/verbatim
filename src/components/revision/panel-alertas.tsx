import type { Alerta } from "@/motor/tipos";
import { urlDocumento } from "../archivos";
import { banderaDe } from "../banderas";
import { fechasLegibles } from "../formato";
import { IconoAlerta, IconoInfo, IconoSello } from "../iconos";
import { ChipFuente } from "./fuente";

const NIVELES = {
  alta: { titulo: "Prioridad alta", color: "text-error", Icono: IconoAlerta },
  media: { titulo: "Prioridad media", color: "text-aviso", Icono: IconoAlerta },
  baja: { titulo: "Prioridad baja", color: "text-texto-2", Icono: IconoInfo },
} as const;
const ORDEN = ["alta", "media", "baja"] as const;

function Origen({
  fuente,
  slug,
  documentos,
  onAbrir,
}: {
  fuente: string;
  slug: string | undefined;
  documentos: string[];
  onAbrir: (documento: string, pagina: number) => void;
}) {
  const m = /^(.+?\.pdf)(?: p\. (\d+))?$/i.exec(fuente);
  if (!m) return <p className="mt-2 break-words text-xs text-texto-3">{fechasLegibles(fuente)}</p>;
  const pagina = m[2] ? Number(m[2]) : 1;
  return (
    <div className="mt-2">
      <ChipFuente
        documento={m[1]}
        pagina={m[2] ? pagina : null}
        color={banderaDe(documentos, m[1])}
        url={urlDocumento(slug, m[1], m[2] ? pagina : null)}
        onAbrir={() => onAbrir(m[1], pagina)}
      />
    </div>
  );
}

/** Tarjetas de alerta ordenadas por prioridad. */
export function ListaAlertas({
  alertas,
  slug,
  documentos,
  nombres,
  revisado,
  onAbrir,
}: {
  alertas: Alerta[];
  slug: string | undefined;
  documentos: string[];
  /** Ruta de dato -> nombre legible, para los mensajes que citan una ruta. */
  nombres: Map<string, string>;
  /** Hay correcciones o confirmaciones: estas alertas son anteriores a ellas. */
  revisado: boolean;
  onAbrir: (documento: string, pagina: number) => void;
}) {
  const legible = (m: string) =>
    fechasLegibles(m.replace(/\(([\w.[\]]+)\)/g, (todo, ruta) => (nombres.has(ruta) ? `(${nombres.get(ruta)})` : todo)));

  const aviso = revisado && (
    <p className="flex items-start gap-2 rounded-lg bg-superficie p-4 text-sm text-texto-2 shadow-suave">
      <IconoInfo className="mt-0.5 size-4 shrink-0" /> Las alertas de esta pantalla se calcularon antes de tus
      cambios. El Word las vuelve a calcular con los valores corregidos o confirmados.
    </p>
  );

  if (alertas.length === 0) {
    return aviso || (
      <p className="flex items-start gap-2 rounded-lg bg-superficie p-4 text-sm text-exito shadow-suave">
        <IconoSello className="mt-0.5 size-4 shrink-0" /> Sin alertas. Revisa los datos y elige el estatus.
      </p>
    );
  }
  const ordenadas = ORDEN.flatMap((n) => alertas.filter((a) => a.nivel === n));
  return (
    <div className="space-y-3">
      {aviso}
      <ol className="space-y-3">
        {ordenadas.map((a, i) => {
          const nv = NIVELES[a.nivel as keyof typeof NIVELES] ?? NIVELES.baja;
          return (
            <li key={i} className="rounded-lg bg-superficie p-4 shadow-suave">
              <p className={`flex items-center gap-1.5 text-xs font-semibold ${nv.color}`}>
                <nv.Icono className="size-4 shrink-0" />
                {nv.titulo}
              </p>
              <p className="mt-1.5 break-words text-[13.5px] leading-[1.5] text-texto">{legible(a.mensaje)}</p>
              {a.fuente && <Origen fuente={a.fuente} slug={slug} documentos={documentos} onAbrir={onAbrir} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
