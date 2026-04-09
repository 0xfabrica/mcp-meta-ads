# mcp-meta-ads

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-green.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)](https://www.typescriptlang.org)
[![MCP](https://img.shields.io/badge/MCP-stdio-purple.svg)](https://modelcontextprotocol.io)

> Servidor MCP open-source para gestionar Meta Ads de forma segura desde agentes de IA y cualquier cliente MCP.

[Read in English](README.md)

---

## Caracteristicas

- **7 herramientas MCP** para leer metricas, gestionar presupuestos, pausar entidades y crear campanas.
- **Comando `doctor` integrado** para revisar la salud de la cuenta sin abrir el agente.
- **Seguridad ante todo** -- todo lo creado se fuerza a `PAUSED`. Las credenciales nunca llegan al LLM.
- **Compatible con cualquier cliente MCP** -- Claude Code, Cursor, Windsurf, Cline, o tu propio agente.

## Inicio rapido

```bash
git clone https://github.com/0xfabrica/mcp-meta-ads.git
cd mcp-meta-ads
cp .env.example .env   # completa tus credenciales de Meta
npm install
npm run build
```

### Registrar en Claude Code

```bash
claude mcp add --transport stdio mcp-meta-ads -- node dist/index.js
```

### Registrar en cualquier cliente MCP

```json
{
  "name": "mcp-meta-ads",
  "transport": "stdio",
  "command": "node",
  "args": ["dist/index.js"],
  "cwd": "/ruta/absoluta/a/mcp-meta-ads"
}
```

## Variables de entorno

Crea un archivo `.env` en la raiz del proyecto (ver [`.env.example`](.env.example)):

| Variable | Descripcion |
|----------|-------------|
| `META_APP_ID` | ID de tu app de Meta |
| `META_APP_SECRET` | Secreto de tu app de Meta |
| `META_ACCESS_TOKEN` | Token de acceso de larga duracion con permisos `ads_read` y `ads_management` |
| `META_AD_ACCOUNT_ID` | ID numerico de la cuenta publicitaria (con o sin prefijo `act_`) |
| `META_API_VERSION` | Version de Graph API (por defecto: `v25.0`) |

## Herramientas MCP

| Herramienta | Descripcion | Escribe? |
|-------------|-------------|----------|
| `get_account_insights` | Gasto, CPA, CPC, CTR, ROAS a nivel de cuenta en un rango de fechas | No |
| `list_active_campaigns` | Campanas activas con metricas de ad sets (ultimos 7 dias) | No |
| `get_campaign_performance` | Analisis profundo de una campana con metricas de ad sets y ads | No |
| `get_entity_insights` | Inspeccionar cualquier campana, ad set o ad por ID | No |
| `pause_underperforming_entity` | Pausar una campana, ad set o ad | Si |
| `update_budget` | Actualizar presupuesto diario de una campana o ad set | Si |
| `create_campaign` | Crear estructura completa campana > ad set > ad (siempre `PAUSED`) | Si |

### `get_account_insights`

```
since: "2025-01-01"   # YYYY-MM-DD
until: "2025-01-31"   # YYYY-MM-DD
```

Devuelve gasto, CPA, CPC, CTR, ROAS, impresiones, clics y arrays de acciones.

### `list_active_campaigns`

```
limit: 25   # opcional, maximo 100
```

Devuelve campanas activas con sus ad sets y metricas de los ultimos 7 dias.

### `get_campaign_performance`

```
campaign_id: "123456789"
days: 7              # opcional, maximo 90
include_ads: true    # opcional
ad_limit: 25         # opcional, maximo 100
```

Devuelve desglose de rendimiento a nivel campana, ad set y opcionalmente ad.

### `get_entity_insights`

```
entity_id: "123456789"
entity_type: "adset"   # opcional: campaign, adset, ad
days: 7                # opcional, maximo 90
```

Devuelve metadatos y metricas de cualquier entidad. Detecta el tipo automaticamente si no se especifica.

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
campaign_name: "Mi Campana"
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

Todo se crea en estado `PAUSED`. Nada se publica sin activacion manual.

## Comando doctor

Ejecuta una revision de salud de solo lectura sin iniciar el servidor MCP:

```bash
npm run doctor
```

Devuelve info de la cuenta, metricas de los ultimos 7 dias y una muestra de campanas activas.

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
  config.ts         # Validacion de .env con Zod
  meta-api.ts       # Cliente de Meta Graph API
  tools.ts          # Registro de herramientas MCP + validacion de entradas
  diagnostics.ts    # Reporte de salud de solo lectura
  logger.ts         # Redaccion de secretos en logs
```

## Seguridad

- Credenciales cargadas exclusivamente desde `.env` -- nunca hardcodeadas.
- Tokens, secretos y proofs se redactan en toda la salida de logs.
- Los mensajes de error al LLM son claros pero nunca exponen trazas o estado interno.
- `appSecretProof` se calcula via HMAC-SHA256 en cada peticion a la API.
- Toda creacion de campanas se fuerza a `PAUSED` -- nada se activa por defecto.

## Contribuir

1. Haz fork del repo
2. Crea una rama (`git checkout -b feature/mi-feature`)
3. Haz tus cambios
4. Ejecuta `npm run typecheck && npm test`
5. Abre un pull request

## Licencia

[MIT](LICENSE) -- 0xfabrica
