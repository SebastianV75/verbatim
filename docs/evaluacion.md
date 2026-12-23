# Guía para evaluadores

Esta guía es para los jueces del hackathon y para el asistente de código que usen al revisar el repositorio. Todo lo que afirma se puede comprobar en el código o en la demo; cuando algo no se pudo verificar, se dice.

## Qué es Verbatim

Un motor que convierte un expediente de PDFs en un formato (Word) lleno y listo para firmar. Cada dato lleva documento, página y cita textual, y el código comprueba que la cita exista en esa página del PDF. Está hecho para abogados y analistas de cumplimiento en México. Track: "SI for Paperwork" (Equity Link).

Producción: https://verbatim-app-ten.vercel.app. Repositorio: https://github.com/SebastianV75/verbatim.

## Recorrido de demo (3 a 5 minutos)

No requiere cuenta. Los cinco expedientes de demostración se abren desde la portada y no llaman a ningún modelo.

1. **Portada.** Abre https://verbatim-app-ten.vercel.app. La imagen de la derecha es un ejemplo real: la página de un acta con la cita resaltada y, encima, el dato con su fuente.
2. **Abrir un expediente.** En «Expedientes de demostración», pulsa **Abrir** en «Empresa con problemas» (dictamen de persona moral). Se abre la revisión.
3. **Leer el resumen.** Arriba hay una celda por dato. Amarillo: cita verificada (25). Azul: página escaneada que se cotea a simple vista (5, el poder especial es solo imagen). Borde rojo punteado: no encontrado (1, el RFC no aparece en los documentos). Cuadro gris: hay valor, pero sin cita (3).
4. **Ver la cita en el PDF.** Elige una fila (por ejemplo «Denominación»). El panel derecho abre `reforma-estatutos.pdf` en la página 2, con la cita resaltada. Prueba el zoom y el botón de ir a la cita. En un teléfono, el documento se abre como hoja a pantalla completa.
5. **Corregir en línea.** Pulsa **Corregir** (o el lápiz junto al valor), cámbialo y acepta. La corrección se conserva y el Word la marca como «Corregido por el abogado revisor», con el valor original del expediente.
6. **Alertas y fuentes externas.** Pestaña **Alertas** del panel derecho: 6 alertas (por ejemplo, la denominación vigente no coincide con la inscrita en SIGER, el apoderado no tiene facultades para títulos de crédito ni actos de dominio, la INE está vencida, hay un juicio en trámite). Las fuentes externas son simuladas y así se etiquetan.
7. **Decidir y descargar.** En la barra inferior elige estatus, escribe observaciones y el nombre del abogado, y pulsa **Descargar Word**. El archivo trae la marca «DEMOSTRACIÓN», la fuente de cada dato en notas al pie y la sección de alertas y observaciones.
8. **Otros casos.** Vuelve con «Abrir otro expediente»: `empresa-limpia` (sin alertas), `empresa-en-lista` (coincidencia 0.93 en lista SAT 69-B simulada y domicilio baldío) y la otra plantilla, «Ficha de verificación de domicilio» (`domicilio-correcto`, `domicilio-con-observaciones`).
9. **Sesión (opcional).** «Entrar» abre Clerk. Con sesión y un despacho (organización) se pueden subir PDF propios; esa ruta llama a un modelo y solo funciona si el servidor tiene una clave de modelo configurada (no se verificó en producción).

## Mapa de archivos clave

| Tema | Ruta | Qué hay |
|---|---|---|
| Contrato de plantilla y tipos | [src/motor/tipos.ts](../src/motor/tipos.ts) | `Dato`, `Verificacion`, `Alerta`, `Revision`, `Sello`, interfaz `Plantilla`. |
| **Verificación de citas** | [src/motor/verificacion.ts](../src/motor/verificacion.ts) | `verificarCitas()`, `verificarDato()`, `alertasDeRespaldo()`. La comparación está en [citas.ts](../src/motor/citas.ts): `ubicarCita()`, `normalizarTexto()`. |
| Texto por página del PDF | [src/motor/documentos.ts](../src/motor/documentos.ts) | `obtenerTextosPorPagina()` con `unpdf`. |
| Orquestación | [src/motor/proceso.ts](../src/motor/proceso.ts) | `procesar()`: extracción (modelo o `esperado.json`) → verificación → fuentes → alertas. |
| Extracción con modelo | [src/motor/extraccion.ts](../src/motor/extraccion.ts), [src/motor/proveedores/](../src/motor/proveedores/) | Prompt, selección de proveedor (Anthropic u OpenAI), límites de tamaño, validación con Zod. |
| Word | [src/motor/docx.ts](../src/motor/docx.ts) | Notas al pie con la fuente de cada dato, sello de autoría o de demostración. |
| Plantillas | [src/plantillas/index.ts](../src/plantillas/index.ts) | Registro. Cada formato: `src/plantillas/<id>/{esquema,instrucciones,fuentes,alertas,docx,index}.ts`. |
| Dictamen de persona moral | [src/plantillas/dictamen-persona-moral/](../src/plantillas/dictamen-persona-moral/) | Alertas en `alertas.ts`, fuentes simuladas en `fuentes.ts`. |
| Ficha de domicilio | [src/plantillas/verificacion-domicilio/](../src/plantillas/verificacion-domicilio/) | Segunda plantilla, agregada sin tocar `src/motor/`. |
| API | [src/app/api/consulta/route.ts](../src/app/api/consulta/route.ts), [dictamen](../src/app/api/dictamen/route.ts), [documento](../src/app/api/documento/route.ts), [plantillas](../src/app/api/plantillas/route.ts) | Consulta, generación del Word, PDF de demo y catálogo de plantillas. |
| Portada | [src/app/page.tsx](../src/app/page.tsx), [src/components/inicio/](../src/components/inicio/) | Formulario generado desde `entradas`, demos, progreso. |
| Revisión | [src/app/consulta/page.tsx](../src/app/consulta/page.tsx), [src/components/revision/](../src/components/revision/) | `tabla-seccion.tsx` (edición en línea), `medidor.tsx` (celdas), `panel-documento.tsx`, `panel-alertas.tsx`, `panel-fuentes.tsx`, `barra-cierre.tsx` (estatus y descarga). |
| Panel del PDF | [src/components/revision/visor-pdf.tsx](../src/components/revision/visor-pdf.tsx) | Dibuja la página real con pdf.js (vía `unpdf`) y resalta la cita localizada en el texto. |
| Clerk: proxy | [src/proxy.ts](../src/proxy.ts) | Primera barrera: `POST` a `/api/consulta` y `/api/dictamen` sin `?demo=1` exigen sesión. |
| Clerk: despacho, rol, cuota | [src/lib/despacho.ts](../src/lib/despacho.ts), [src/lib/cuota.ts](../src/lib/cuota.ts), [src/lib/mensajes.ts](../src/lib/mensajes.ts) | Sesión y organización activas, rol `org:admin` para emitir, cuota diaria, sello «Elaborado por». |
| Clerk: interfaz | [src/components/sesion.tsx](../src/components/sesion.tsx), [src/app/layout.tsx](../src/app/layout.tsx), [src/lib/apariencia.ts](../src/lib/apariencia.ts) | Botón «Entrar», selector de despacho, proveedor y apariencia. |
| Expedientes de demostración | [expedientes-demo/](../expedientes-demo/) | PDF ficticios y `esperado.json` (extracción de referencia). |
| Fuentes externas simuladas | [data/](../data/) | `fuentes-ficticias.json` (por RFC) y `fuentes-domicilio-ficticias.json`. |
| Salidas de ejemplo | [docs/ejemplos/](ejemplos/) | JSON de las cinco consultas y un Word generado. |

## Dónde se verifican las citas y cómo comprobarlo

La lógica está en [src/motor/verificacion.ts](../src/motor/verificacion.ts), función `verificarDato()`. Para cada `Dato`:

- `valor` nulo, o valor sin documento, página o cita → `no_encontrado`.
- La página citada tiene menos de 20 caracteres de texto (documento escaneado) → `verificacion_visual`; no se puede comprobar con texto y se marca para cotejar contra la imagen.
- El documento citado no está en el expediente, o la página no existe → `cita_no_coincide`.
- Si no, la cita normalizada (minúsculas, sin acentos, comillas y guiones unificados, espacios colapsados) debe aparecer completa en el texto normalizado de esa página de ese documento, sin cortar palabras ni montos (`$1,000` no respalda `$1,000,000`) → `verificado`; si no → `cita_no_coincide`.

La comparación vive en [src/motor/citas.ts](../src/motor/citas.ts) y el visor usa la misma función: lo que se da por verificado es lo que se resalta en la página.

El texto de cada página sale del propio PDF con `unpdf` ([documentos.ts](../src/motor/documentos.ts)), no del modelo. El modelo solo propone la cita; el código decide.

### Cómo comprobar la verificación de citas

`pnpm test` corre las [pruebas automáticas](../src/motor/verificacion.test.ts): citas inventadas, cortadas o en blanco, documentos y páginas que no existen, y cada cita de los cinco expedientes contra sus PDF. No necesita claves ni red. A mano, tres comprobaciones más:

1. **En la demo.** En `empresa-con-problemas`, el panel muestra la cita resaltada dentro del PDF real, y el poder especial (solo imagen) aparece como «Cotejar en escaneo», no como verificado.
2. **En las salidas guardadas.** Cada dato de [docs/ejemplos/](ejemplos/) trae `verificacion`. Por ejemplo, `empresa-con-problemas.json` tiene 25 `verificado`, 5 `verificacion_visual` y 4 `no_encontrado`.
3. **Ejecutando la función.** Con el repositorio instalado (`pnpm install --frozen-lockfile`), desde la raíz; verifica una cita real del acta y una inventada, sin claves ni red. Se comprobó que devuelve `verificado` para la cita copiada del PDF y `cita_no_coincide` para la inventada:

```bash
npx tsx -e '
import { readFile } from "node:fs/promises";
import { obtenerTextosPorPagina } from "./src/motor/documentos";
import { verificarCitas } from "./src/motor/verificacion";
(async () => {
  const n = "acta-constitutiva.pdf";
  const textos = { [n]: await obtenerTextosPorPagina(n, await readFile("expedientes-demo/empresa-limpia/" + n)) };
  const dato = (cita: string) => ({ valor: "x", documento: n, pagina: 1, cita });
  console.log(verificarCitas({ real: dato("ESCRITURA NÚMERO 48,215"), inventada: dato("texto que no existe") }, textos));
})();
'
```

Además, `npx tsx scripts/probar-extraccion.ts` corre la extracción real contra los expedientes del dictamen y compara citas y valores; requiere una clave de modelo y tiene costo.

## Decisiones técnicas y razones

- **Verificar por código, no por el modelo.** Un modelo puede citar con seguridad algo que no está. Comprobar que la cita está en el texto del PDF es determinista, barato y auditable. Es la razón de ser del producto («Verbatim»: palabra por palabra).
- **Cita de una sola línea, comparación estricta tras normalizar.** El prompt ([extraccion.ts](../src/motor/extraccion.ts)) pide un fragmento literal de una línea; la normalización absorbe diferencias de acentos, comillas, guiones y espacios sin aceptar parafraseo.
- **Escaneados: honestidad en lugar de falsa verificación.** Si no hay texto, el dato queda `verificacion_visual` en vez de darse por bueno; la interfaz lo muestra aparte y se genera una alerta baja.
- **Motor genérico y plantillas.** El motor no conoce ningún formato; cada plantilla aporta esquema Zod, instrucciones, fuentes, alertas y Word. La segunda plantilla (domicilio) se agregó sin modificar `src/motor/` y la interfaz se genera desde `/api/plantillas` y la estructura del resultado.
- **Alertas como reglas deterministas.** Sin modelo: son explicables y repetibles, y el abogado ve la regla y la fuente.
- **Modo demo que ejecuta el pipeline real.** Con `demo`, la extracción sale de `esperado.json`, pero la lectura de PDF, la verificación, las fuentes simuladas, las alertas y el Word se ejecutan de verdad. Así los jueces prueban sin clave ni costo. Consecuencia: la demo no mide la precisión de la extracción con modelo.
- **Un solo texto para verificar y para resaltar.** `unpdf` extrae el texto por página en el servidor, y el visor usa pdf.js (también vía `unpdf`) para dibujar la página y resaltar la cita sobre el texto del propio PDF.
- **Word editable con fuentes como notas al pie.** Es el entregable que se firma; la trazabilidad viaja con el documento.
- **Clerk en dos capas.** `src/proxy.ts` es una primera barrera que no lee el cuerpo; cada ruta vuelve a decidir por el campo `demo` y exige sesión, despacho y rol. En una demo exportada, el servidor recalcula el resultado desde el expediente ficticio y no confía en el que manda el navegador.
- **Cuota y despachos sin base de datos propia.** La cuota diaria vive en `privateMetadata` de la organización de Clerk; menos piezas que operar.
- **El resultado y la revisión viven en el navegador** (`sessionStorage`): ni el expediente ni lo que corrige el abogado se guardan en el servidor. Es una decisión de privacidad y de simplicidad, con el costo descrito abajo.
- **Interfaz solo en modo claro**, con Geist, pensada para leerse proyectada y a 390 px.

## Limitaciones conocidas

- **Fuentes externas simuladas.** SIGER, listas SAT 69-B, juicios, INE y mapas son respuestas fijas de `data/`, buscadas por RFC (dictamen) o por domicilio normalizado (ficha). Con un RFC que no esté ahí no se obtienen fuentes. No se consulta ningún servicio real.
- **La demo no mide la extracción con modelo.** En modo demo la extracción es la de referencia (`esperado.json`). Las cifras de extracción real del README (citas verificadas por expediente y costo) vienen de una corrida del equipo con `scripts/probar-extraccion.ts` y clave de pago; no se pudieron reproducir al preparar esta guía.
- **Clerk en instancia de desarrollo.** El despliegue usa claves de desarrollo de Clerk, no de producción. Sirve para evaluar sesión, despachos y roles, no para uso real.
- **Subida de PDF en producción limitada a ~4.4 MB por envío**, por el límite de cuerpo de Vercel ([src/components/limite.ts](../src/components/limite.ts)). El motor admite hasta 22 MB (Anthropic) o 36 MB (OpenAI) en total.
- **Resultado solo en el navegador.** Recargar conserva el resultado y la revisión; cerrar la pestaña los pierde, y abrir otro expediente los reemplaza. El servidor no firma ni compara el contenido que luego exporta el socio.
- **Cuota no atómica.** Peticiones simultáneas pueden pasarse del límite diario; un intento real que falle también cuenta.
- **Pruebas automáticas parciales.** `pnpm test` cubre la verificación de citas, el contenido del Word, sus alertas y el guardado de la revisión. La interfaz se apoya en el tipado, `pnpm lint`, `pnpm build` y los expedientes de demostración.
- **Verificación de texto, no de significado.** Que una cita exista en la página no prueba que sea la correcta para el campo: por eso la revisión humana es parte del flujo.
- **La verificación se inclina por pedir revisión.** Si el PDF entrega el texto en desorden, con palabras partidas al final de la línea o pegadas entre sí, una cita correcta puede salir como «Cita no coincide». Al revés, un trozo de una fecha o de una clave con guiones (`12/2020` dentro de `10/12/2020`) sí se da por encontrado.
- **Alertas dependen de la fecha.** Las reglas de antigüedad y las fuentes simuladas usan la fecha de consulta; los JSON de `docs/ejemplos/` son del 2026-11-28.
- **Datos ficticios.** Todo el material de los expedientes de ejemplo es inventado y está rotulado así.

## Siguientes pasos

- Conectar fuentes reales (registro público, listas, INE) detrás de la misma interfaz `consultarFuentes` de cada plantilla.
- Pasar Clerk a instancia de producción y guardar los resultados en el servidor, con firma, para que el rol de socio se aplique también al contenido.
- Cuota atómica y subida directa de archivos a almacenamiento para superar el límite de 4.4 MB.
- Pruebas automáticas de la interfaz en el navegador.
- Más plantillas (alta de cliente, KYC, facultades de apoderado) con su expediente de ejemplo.
- Verificación visual asistida para páginas escaneadas (OCR con la misma comparación de citas).

## Para el asistente de código del evaluador

Orden de lectura sugerido: [llms.txt](../llms.txt), este archivo, [docs/arquitectura.md](arquitectura.md), luego [src/motor/verificacion.ts](../src/motor/verificacion.ts) y [src/motor/proceso.ts](../src/motor/proceso.ts). Para comprobar la afirmación central, ejecuta el comando de la sección anterior y revisa `verificarDato()`. La documentación está en español; los identificadores del código también.
