# mcp-meta-ads

[![npm version](https://img.shields.io/npm/v/@0xfabrica/mcp-meta-ads.svg)](https://www.npmjs.com/package/@0xfabrica/mcp-meta-ads)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-green.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](https://www.typescriptlang.org)
[![MCP](https://img.shields.io/badge/MCP-stdio-purple.svg)](https://modelcontextprotocol.io)

> Servidor MCP open-source para gestionar Meta Ads de forma segura desde agentes de IA y cualquier cliente MCP.

[Read in English](README.md)

---

## Características

- **7 herramientas MCP** para leer métricas, gestionar presupuestos, pausar entidades y crear campañas.
- **Comando `doctor` integrado** para revisar la salud de la cuenta sin abrir el agente.
- **Seguridad ante todo** — todo lo creado se fuerza a `PAUSED`. Las credenciales nunca llegan al LLM.
- **Compatible con cualquier cliente MCP** — Claude Code, Cursor, Windsurf, Cline, o tu propio agente.

## Instalación

### Opción A: npm (recomendado)

```bash
npm install -g @0xfabrica/mcp-meta-ads
```

O ejecutar directamente con npx:

```bash
npx @0xfabrica/mcp-meta-ads
```

### Opción B: Desde el código fuente

```bash
git clone https://github.com/0xfabrica/mcp-meta-ads.git
cd mcp-meta-ads
cp .env.example .env   # completa tus credenciales de Meta
npm install
npm run build
```

## Configuración con clientes MCP

### Claude Code

```bash
claude mcp add --transport stdio mcp-meta-ads -- npx @0xfabrica/mcp-meta-ads
```

### Claude Desktop

Añade a tu `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "mcp-meta-ads": {
      "command": "npx",
      "args": ["@0xfabrica/mcp-meta-ads"],
      "env": {
        "META_APP_ID": "tu_app_id",
        "META_APP_SECRET": "tu_app_secret",
        "META_ACCESS_TOKEN": "tu_access_token",
        "META_AD_ACCOUNT_ID": "tu_ad_account_id"
      }
    }
  }
}
```

### Cursor / Windsurf / Cline

```json
{
  "name": "mcp-meta-ads",
  "transport": "stdio",
  "command": "npx",
  "args": ["@0xfabrica/mcp-meta-ads"]
}
```

## Variables de entorno

Crea un archivo `.env` en la raiz del proyecto (ver [`.env.example`](.env.example)):

| Variable | Descripción |
|----------|-------------|
| `META_APP_ID` | ID de tu app de Meta |
| `META_APP_SECRET` | Secreto de tu app de Meta |
| `META_ACCESS_TOKEN` | Token de acceso de larga duración con permisos `ads_read` y `ads_management` |
| `META_AD_ACCOUNT_ID` | ID numérico de la cuenta publicitaria (con o sin prefijo `act_`) |
| `META_API_VERSION` | Versión de Graph API (por defecto: `v25.0`) |

## Notas de compatibilidad con la API

La Marketing API actual de Meta exige algunos campos que integraciones más antiguas podían omitir. Este servidor ahora los envía por defecto al crear campañas y ad sets:

- `is_adset_budget_sharing_enabled=false` al crear la campaña cuando no usas reparto de presupuesto entre ad sets
- `bid_strategy=LOWEST_COST_WITHOUT_CAP` al crear el ad set
- `targeting.targeting_automation.advantage_audience=0` en la segmentación del ad set

Para `OUTCOME_SALES`, el servidor también cambia a una configuración compatible con ventas:

- `optimization_goal=OFFSITE_CONVERSIONS`
- `promoted_object.custom_event_type=PURCHASE` cuando se proporciona `pixel_id`

Para creatives de enlace, el servidor usa `object_story_spec.link_data.picture` en lugar de campos obsoletos o no compatibles como `image_url` o `link_caption`.

Si proporcionas `instagram_actor_id`, se envía como `instagram_user_id` en el payload de la creative. La cuenta publicitaria debe tener acceso a esa cuenta de Instagram o Meta rechazará la creative por permisos.

## Herramientas MCP

| Herramienta | Descripción | Escribe? |
|-------------|-------------|----------|
| `get_account_insights` | Gasto, CPA, CPC, CTR, ROAS a nivel de cuenta en un rango de fechas | No |
| `list_active_campaigns` | Campañas activas con métricas de ad sets (últimos 7 días) | No |
| `get_campaign_performance` | Análisis profundo de una campaña con métricas de ad sets y ads | No |
| `get_entity_insights` | Inspeccionar cualquier campaña, ad set o ad por ID | No |
| `pause_underperforming_entity` | Pausar una campaña, ad set o ad | Sí |
| `update_budget` | Actualizar presupuesto diario de una campaña o ad set | Sí |
| `create_campaign` | Crear estructura completa campaña > ad set > ad (siempre `PAUSED`) | Sí |

### `get_account_insights`

```
since: "2025-01-01"   # YYYY-MM-DD
until: "2025-01-31"   # YYYY-MM-DD
```

Devuelve gasto, CPA, CPC, CTR, ROAS, impresiones, clics y arrays de acciones.

### `list_active_campaigns`

```
limit: 25   # opcional, máximo 100
```

Devuelve campañas activas con sus ad sets y métricas de los últimos 7 días.

### `get_campaign_performance`

```
campaign_id: "123456789"
days: 7              # opcional, máximo 90
include_ads: true    # opcional
ad_limit: 25         # opcional, maximo 100
```

Devuelve desglose de rendimiento a nivel campaña, ad set y opcionalmente ad.

### `get_entity_insights`

```
entity_id: "123456789"
entity_type: "adset"   # opcional: campaign, adset, ad
days: 7                # opcional, máximo 90
```

Devuelve metadatos y métricas de cualquier entidad. Detecta el tipo automáticamente si no se especifica.

### `pause_underperforming_entity`

```
entity_id: "123456789"
entity_type: "ad"   # opcional
```

Establece el estado de la entidad a `PAUSED`.

### `update_budget`

```
entity_id: "123456789"
new_daily_budget: 50.00     # en la moneda de la cuenta (ej: USD, EUR)
entity_type: "adset"        # opcional: campaign o adset
```

El presupuesto se expresa en unidades mayores de la moneda. El servidor convierte a unidades menores para Meta.

### `create_campaign`

```
campaign_name: "Mi Campaña"
adset_name: "Mi Ad Set"
ad_name: "Mi Anuncio"
daily_budget: 20.00
destination_url: "https://ejemplo.com"
page_id: "123456789"
image_url: "https://ejemplo.com/imagen.jpg"
primary_text: "Tu copy aqui"
headline: "Tu titular"
description: "Descripcion opcional"             # opcional
instagram_actor_id: "123456789"                 # opcional
url_tags: "utm_source=meta&utm_medium=paid"     # opcional
call_to_action_type: "SIGN_UP"                  # opcional
pixel_id: "123456789"                           # opcional
objective: "OUTCOME_TRAFFIC"                    # OUTCOME_TRAFFIC | OUTCOME_LEADS | OUTCOME_SALES | OUTCOME_ENGAGEMENT
countries: ["US", "CA"]
age_min: 25
age_max: 55
```

Todo se crea en estado `PAUSED`. Nada se publica sin activación manual.

Comportamiento adicional:

- `instagram_actor_id` es opcional. Si la cuenta publicitaria no tiene permisos sobre Instagram, puedes omitirlo y crear primero una creative solo para Facebook.
- `url_tags` se envía a nivel de creative.
- `age_max` puede quedar limitado por Meta cuando aplican las reglas de Advantage+ audience.

## Comando doctor

Ejecuta una revisión de salud de solo lectura sin iniciar el servidor MCP:

```bash
npm run doctor
```

Devuelve info de la cuenta, métricas de los últimos 7 días y una muestra de campañas activas.

## Desarrollo

```bash
npm run dev        # modo watch con tsx
npm run typecheck  # verificar tipos sin compilar
npm test           # tests offline
```

## Estructura del proyecto

```
src/
  index.ts          # Punto de entrada, servidor MCP + comando doctor
  config.ts         # Validación de .env con Zod
  meta-api.ts       # Cliente de Meta Graph API
  tools.ts          # Registro de herramientas MCP + validación de entradas
  diagnostics.ts    # Reporte de salud de solo lectura
  logger.ts         # Redacción de secretos en logs
```

## Seguridad

- Credenciales cargadas exclusivamente desde `.env` — nunca hardcodeadas.
- Tokens, secretos y proofs se redactan en toda la salida de logs.
- Los mensajes de error al LLM son claros pero nunca exponen trazas o estado interno.
- `appSecretProof` se calcula vía HMAC-SHA256 en cada petición a la API.
- Toda creación de campañas se fuerza a `PAUSED` — nada se activa por defecto.

## Contribuir

1. Haz fork del repo
2. Crea una rama (`git checkout -b feature/mi-feature`)
3. Haz tus cambios
4. Ejecuta `npm run typecheck && npm test`
5. Abre un pull request

## Licencia

[MIT](LICENSE) -- 0xfabrica
