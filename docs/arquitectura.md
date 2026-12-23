# Arquitectura

Verbatim es un motor que convierte cualquier expediente de documentos en un formato lleno y listo para firmar, con la fuente de cada dato verificada. Funciona con plantillas: la primera es el Dictamen Legal de Persona Moral (caso del demo) y agregar un formato nuevo es agregar una plantilla. Para eso separa un **motor genérico** (`src/motor/`) de las **plantillas** (`src/plantillas/<id>/`). El motor extrae, verifica citas, consulta fuentes, levanta alertas y orquesta; la plantilla dice qué formato se llena.

## Flujo

```mermaid
flowchart LR
  A[Subir PDF + entradas] --> B[Texto por página<br/>unpdf]
  A --> C[Extracción<br/>modelo o fixture demo]
  C --> D[Verificación de citas<br/>código]
  B --> D
  D --> E[Fuentes externas<br/>simuladas]
  E --> F[Alertas<br/>reglas deterministas]
  F --> G[Revisión humana<br/>correcciones y estatus]
  G --> H[Word editable<br/>con notas al pie]
```

Orquestación: `procesar()` en `src/motor/proceso.ts`.

1. `documentos.ts` obtiene el texto de cada página de cada PDF (`unpdf`). Un PDF sin capa de texto devuelve páginas vacías.
2. `extraccion.ts` (modo real) envía los PDF al modelo con un esquema JSON y valida la respuesta con el esquema Zod de la plantilla. En modo demo se lee `expedientes-demo/<slug>/esperado.json`.
3. `verificacion.ts` recorre la extracción y verifica cada `Dato` contra el texto.
4. La plantilla consulta sus fuentes (`consultarFuentes`) y genera alertas (`generarAlertas`).
5. El revisor corrige y decide el estatus; `generarDocx` produce el Word.

## El contrato `Plantilla`

Definido en `src/motor/tipos.ts`:

```ts
/** Un dato extraído, con su fuente: documento, página (base 1) y cita literal. */
export const Dato = z.object({
  valor: z.string().nullable(),
  documento: z.string().nullable(),
  pagina: z.number().nullable(),
  cita: z.string().nullable(),
});

export type Entrada = { id: string; etiqueta: string; requerido: boolean };

export type Demo = {
  slug: string;
  nombre: string;
  entradas: Record<string, string>;
};

export type ContextoAlertas<E, F> = {
  extraccion: Verificada<E>;
  fuentes: F | null;
  /** Entradas tal como las capturó el usuario (sin completar). */
  entradas: Record<string, string>;
  /** Fecha y hora del resultado (ISO); la fecha de consulta de las reglas de antigüedad. */
  generadoEn?: string;
};

export interface Plantilla<E = unknown, F = unknown> {
  id: string;
  nombre: string;
  descripcion: string;
  entradas: Entrada[];
  /** Esquema de la extracción; cada hoja es un `Dato`. */
  esquema: ZodType<E>;
  /** Esquema del resultado completo (validar lo que vuelve del cliente). */
  esquemaResultado: ZodType<ResultadoConsulta<E, F>, unknown>;
  /** Guía, campo por campo, para el modelo que extrae (español). */
  instrucciones: string;
  /** Completa las entradas con lo extraído (p. ej. razón social vacía). */
  resolverEntradas?(
    entradas: Record<string, string>,
    extraccion: E,
  ): Record<string, string>;
  consultarFuentes?(
    entradas: Record<string, string>,
    extraccion: E,
  ): Promise<F | null>;
  generarAlertas(ctx: ContextoAlertas<E, F>): Alerta[];
  generarDocx(resultado: ResultadoConsulta<E, F>, revision: Revision, sello?: Sello): Promise<Buffer>;
  /** Nombre del archivo de descarga; si falta se usa `<id>.docx`. */
  nombreArchivo?(resultado: ResultadoConsulta<E, F>, revision: Revision): string;
  demos: Demo[];
}
```

Una alerta es `{ nivel: "alta" | "media" | "baja", tipo: "faltante" | "inconsistencia" | "lista" | "vigencia" | "domicilio" | "facultades", mensaje, fuente? }`. La revisión es `{ estatus, observaciones, correcciones, abogado? }`, con `correcciones` indexado por ruta del dato (por ejemplo `datosGenerales.denominacion`).

## Verificación de citas

`verificarCitas()` recorre cualquier extracción, encuentra cada objeto con forma de `Dato` y le agrega `verificacion`. La decisión es de código (`verificarDato`), no del modelo:

| Estado | Cuándo |
|---|---|
| `verificado` | La cita (normalizada) aparece completa en el texto de esa página de ese documento, sin cortar palabras ni montos. |
| `verificacion_visual` | La página tiene menos de 20 caracteres de texto (documento escaneado), o el archivo no se pudo leer: no se puede comprobar con texto; se marca para revisar contra la imagen. |
| `no_encontrado` | El valor es `null`, o hay valor pero falta documento, página o cita, o la cita está en blanco (nada lo respalda). |
| `cita_no_coincide` | La cita no aparece en la página, o el documento o la página citados no existen. |

Normalización (`normalizarTexto`): minúsculas, sin acentos, comillas y guiones unificados, espacios colapsados. Se aplica al texto de la página y a la cita antes de comparar. El documento se resuelve por nombre exacto o, si no, por nombre de archivo sin carpeta y sin distinguir mayúsculas, siempre que solo haya uno. La comparación (`ubicarCita`, en `src/motor/citas.ts`) es la misma que usa el visor para resaltar.

`alertasDeRespaldo()` convierte los estados en alertas genéricas que cualquier plantilla puede reutilizar: `cita_no_coincide` → alerta media; datos `verificacion_visual` → una alerta baja por documento con el conteo.

## Modo demo y modo real

| | Demo | Real |
|---|---|---|
| Cuándo | `demo=<slug>` en la solicitud, o no hay ninguna clave configurada | Hay clave (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` o `PROVEEDOR_MODELO`), no se pasa `demo` y hay sesión con despacho |
| Extracción | Lee `expedientes-demo/<slug>/esperado.json` y la valida con el esquema de la plantilla | Llama al modelo con los PDF subidos |
| Texto de PDF | Se lee de los PDF de la carpeta demo | Se lee de los archivos subidos |
| Verificación, fuentes, alertas, Word | Se ejecutan de verdad | Se ejecutan de verdad |
| Costo | Ninguno | Una solicitud al modelo por consulta |

`resultado.modo` indica `"demo"` o `"real"`. Sin clave y sin `demo`, la API responde 400.

## Proveedores de modelo

`src/motor/extraccion.ts` elige proveedor con `configuracionModelo()`:

- `PROVEEDOR_MODELO` (`anthropic` | `openai`) si está definido; si no, `openai` solo cuando hay `OPENAI_API_KEY` y no `ANTHROPIC_API_KEY`; en cualquier otro caso `anthropic`.
- Modelo por defecto: `claude-opus-5-5` (Anthropic) o `gpt-6.2-sol` (OpenAI). `MODELO` lo reemplaza.
- Límite de tamaño de los PDF sumados: 22 MB (Anthropic) y 36 MB (OpenAI); se responde 413 si se excede. Solo se admiten PDF.

Cada adaptador (`proveedores/anthropic.ts`, `proveedores/openai.ts`) implementa `Proveedor = (p: Peticion) => Promise<string>`: recibe modelo, prompt de sistema, instrucción, documentos en base64 y el JSON Schema de la respuesta, y devuelve el texto JSON. Agregar otro proveedor es escribir otra función con esa firma y registrarla en `PROVEEDORES`.

El prompt (`construirPrompt`) fija las reglas: extraer solo lo que está literalmente en los documentos, no inferir, citar una sola línea textual, fechas ISO, campo ausente vacío. Después se concatenan las `instrucciones` de la plantilla. La salida se valida con `plantilla.esquema`; si no cumple, se responde error en español.

## Rutas de la API

### `GET /api/plantillas`

Respuesta: lista de `{ id, nombre, descripcion, entradas: Entrada[], demos: Demo[] }`. La interfaz genera sus formularios a partir de esto.

### Sesión y demo en las rutas

Con Clerk, `src/proxy.ts` exige sesión a los `POST` a `/api/consulta` y `/api/dictamen` que no lleven `?demo=1` (la interfaz agrega esa marca en las demos). El proxy no lee el cuerpo, así que cada ruta vuelve a decidir por el campo `demo` del cuerpo: con `demo` no pide sesión y nunca llama al modelo; sin `demo` exige sesión y despacho activo (`src/lib/despacho.ts`) y, para exportar, el rol `org:admin`. Una consulta real que sube archivos y usa modelo cuenta contra la cuota diaria del despacho (429 al agotarla).

### `POST /api/consulta` (multipart/form-data)

| Campo | Descripción |
|---|---|
| `plantilla` | Id de la plantilla (por defecto `dictamen-persona-moral`). |
| *una por cada `entradas[].id`* | Por ejemplo `razonSocial` y `rfc`, o `nombre` y `domicilioDeclarado`. |
| `files` | PDF del expediente (repetible). Ignorados si hay `demo`. |
| `demo` | Slug de `expedientes-demo/` (opcional). |

Respuesta 200: `ResultadoConsulta`:

```json
{
  "plantilla": "dictamen-persona-moral",
  "entradas": { "razonSocial": "...", "rfc": "..." },
  "documentos": ["acta-constitutiva.pdf", "poder-general.pdf"],
  "extraccion": { "datosGenerales": { "denominacion": { "valor": "...", "documento": "acta-constitutiva.pdf", "pagina": 2, "cita": "...", "verificacion": "verificado" } } },
  "fuentes": { "siger": {}, "listas": {}, "juicios": [], "ine": [], "maps": {}, "fechaConsulta": "2026-11-28" },
  "alertas": [{ "nivel": "alta", "tipo": "lista", "mensaje": "...", "fuente": "..." }],
  "generadoEn": "2026-11-28T20:34:56.000Z",
  "modo": "demo",
  "slug": "empresa-limpia"
}
```

Las entradas resueltas también se repiten en la raíz (compatibilidad con la interfaz inicial). Ejemplos reales en [`docs/ejemplos/`](ejemplos/).

Errores: `{ "error": "..." }` con 400 (formulario inválido, sin expediente, sin PDF, archivo no PDF), 404 (plantilla o demo desconocido), 413 (documentos demasiado grandes) y 502/500 (fallo del modelo o de configuración).

### `POST /api/dictamen` (JSON)

```json
{
  "plantilla": "dictamen-persona-moral",
  "resultado": { "...": "el resultado de /api/consulta, con las correcciones aplicadas" },
  "revision": {
    "estatus": "procedente | procedente_con_observaciones | no_procedente",
    "observaciones": "texto libre",
    "correcciones": { "datosGenerales.denominacion": "valor corregido" },
    "confirmados": ["datosGenerales.duracion"],
    "abogado": "nombre de quien revisa (opcional)"
  }
}
```

En una demo basta `{ "plantilla", "demo": "<slug>", "revision" }`: el servidor ignora cualquier `resultado` enviado, recalcula el resultado desde el expediente ficticio y marca el Word como «DEMOSTRACIÓN». En un resultado real, el Word termina con el bloque «Elaborado por» (usuario, correo, despacho y fecha, leídos de Clerk).

`confirmados` son rutas de datos sin cita verificada cuyo valor extraído confirmó el revisor (con «Aceptar», o con Enter sin cambiarlo). El valor llega al Word con una nota que dice que lo confirmó el revisor y por qué el código no lo verificó. En un dato con cita verificada no cambia nada.

Valida `resultado` con `plantilla.esquemaResultado` y `revision` con `Revision`. Respuesta 200: el `.docx` (`Content-Disposition: attachment`; el nombre lo define `nombreArchivo` de la plantilla: `dictamen-<rfc>.docx` (con el RFC corregido, si lo hay) o `dictamen-legal.docx` en el dictamen, `ficha-domicilio-<titular>.docx` en la ficha). Antes de generar el Word, `exportar()` (`src/motor/exportar.ts`) vuelve a calcular las alertas con las correcciones; las fuentes externas no se consultan otra vez, y el documento lo dice. Errores: 401 o 403 sin sesión, sin despacho o sin rol de socio (resultado real); 400 por validación; 404 por plantilla o demo desconocidos.

### `GET /api/documento?slug=<demo>&nombre=<archivo>.pdf`

Sirve un PDF de `expedientes-demo/` en línea, para abrir la fuente de un dato. Valida `slug` y `nombre` (400 si son inválidos, 404 si no existe).

## Interfaz

No cambia el motor, las plantillas ni las rutas de API. El estilo es claro: Geist, fondo blanco, barra lateral oscura y la cita resaltada como con marcatexto (amarillo = verificada, azul = cotejar en una página escaneada). Cada documento del expediente tiene un color de bandera. Solo hay modo claro: la interfaz no cambia con la preferencia de color del sistema.

- **Inicio**: selector de plantilla, formulario generado desde `entradas`, arrastrar y soltar PDF, expedientes de demostración y panel de progreso. Un ejemplo muestra la página real de un PDF con su cita resaltada.
- **Revisión**: encabezado con una celda por dato (estado de verificación y aceptación) y su leyenda con conteos, que incluye los datos con valor pero sin cita; tablas por sección con campo, valor editable, fuente, estado y aceptación; barra lateral con secciones y documentos.
- **Panel del documento** (`src/components/revision/visor-pdf.tsx`): dibuja con pdf.js (vía unpdf) la página citada y resalta la cita localizada en el texto de esa página. Abre a una escala en la que se lee la línea resaltada, con scroll en ambos ejes y centrada en la cita. Tiene zoom con alejar, acercar, ajustar a la página e ir a la cita. En móvil se abre como hoja a pantalla completa.
- **Alertas y fuentes externas**: pestaña aparte en el panel derecho.
- **Barra de decisión**: estatus, observaciones, abogado y descarga del Word. A partir de 1280 px es una sola fila fija; en pantallas menores se apila al final de la página.

Todo lo que muestra sale de `/api/plantillas` y de la estructura del resultado, así que una plantilla nueva funciona sin cambiar componentes. El favicon, el ícono y la imagen Open Graph se generan en `src/app/` (`icon.tsx`, `apple-icon.tsx`, `opengraph-image.tsx`) con las fuentes de `src/app/_og/`.

## Cómo agregar una plantilla

Ejemplo: `verificacion-domicilio`, que se agregó sin tocar `src/motor/`.

1. **Crear la carpeta** `src/plantillas/<id>/` (`verificacion-domicilio/`).
2. **Esquema** (`esquema.ts`). Cada hoja de la extracción es un `Dato`. Se define una vez con una función que recibe `Dato` o `DatoVerificado` para obtener también el tipo verificado:

   ```ts
   function construirExtraccion<T extends z.ZodTypeAny>(d: T) {
     return z.object({
       titular: d,
       domicilio: z.object({ calleNumero: d, colonia: d, codigoPostal: d, municipio: d, estado: d }),
       emisor: d, tipoComprobante: d, numeroServicio: d, fechaEmision: d, periodoFacturado: d,
     });
   }
   export const Extraccion = construirExtraccion(Dato);
   export const ExtraccionVerificada = construirExtraccion(DatoVerificado);
   ```

   Se define también el esquema de las fuentes (`FuentesDomicilio`) y el del resultado: `ResultadoBase.extend({ extraccion: ExtraccionVerificada, fuentes: FuentesDomicilio.nullable() })`.
3. **Instrucciones** (`instrucciones.ts`): guía en español, campo por campo, para el modelo.
4. **Fuentes** (`fuentes.ts`): `consultarFuentes(entradas, extraccion)` devuelve la respuesta simulada (aquí, un JSON en `data/fuentes-domicilio-ficticias.json` buscado por clave normalizada del domicilio) o `null`.
5. **Alertas** (`alertas.ts`): `generarAlertas(ctx)` con reglas deterministas (faltantes, antigüedad mayor a 3 meses, titular y domicilio distintos de lo declarado, lugar que no es habitación ni local). Terminar con `alertasDeRespaldo(extraccion)` para heredar las alertas de verificación.
6. **Word** (`docx.ts`): `generarDocx(resultado, revision, sello)` usando las utilidades de `src/motor/docx.ts` (notas al pie con la fuente de cada dato). Pasa `sello` a `empaquetarDocx`: lleva el bloque "Elaborado por" o la marca de demostración que pone el servidor.
7. **Exportar el objeto** en `index.ts`: `id`, `nombre`, `descripcion`, `entradas`, `esquema`, `esquemaResultado`, `instrucciones`, `resolverEntradas` (opcional; aquí completa el titular con lo extraído), `consultarFuentes`, `generarAlertas`, `generarDocx` y `demos`.
8. **Registrar** la plantilla en `src/plantillas/index.ts` (`const registro = [dictamenPersonaMoral, verificacionDomicilio]`).
9. **Demos** (opcional): una carpeta en `expedientes-demo/<slug>/` con los PDF y un `esperado.json` que cumpla el esquema; el `slug` va en `demos`. Los PDF ficticios se generan con scripts en `scripts/`.

Con eso `/api/plantillas` la lista, `/api/consulta` la ejecuta y `/api/dictamen` genera su Word.
