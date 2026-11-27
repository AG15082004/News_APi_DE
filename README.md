# News Intelligence & Sentiment Analytics Dashboard

A web dashboard over the **Microsoft Fabric Gold layer** of the GNews data engineering pipeline. It shows news volume, sentiment, source and category analytics, and lets you search and browse individual articles.

```
GNews API ─▶ Bronze ─▶ Silver (SCD2) ─▶ Gold (gnews_gold_sentiment) ─▶ FastAPI ─▶ React dashboard
                       Microsoft Fabric Lakehouse (lk_News)              read-only    browser
```

Sentiment labels and scores are produced in the Gold layer by
`cardiffnlp/twitter-roberta-base-sentiment-latest`. **This application does not run any model.** It only reads Gold records.

---

## Contents

1. [Architecture](#architecture)
2. [Technology stack](#technology-stack)
3. [Prerequisites](#prerequisites)
4. [Microsoft Fabric setup](#microsoft-fabric-setup)
5. [Microsoft Entra app registration](#microsoft-entra-app-registration)
6. [Environment variables](#environment-variables)
7. [Backend installation](#backend-installation)
8. [Frontend installation](#frontend-installation)
9. [Running both applications](#running-both-applications)
10. [API documentation](#api-documentation)
11. [Data rules & metric definitions](#data-rules--metric-definitions)
12. [Testing](#testing)
13. [Troubleshooting](#troubleshooting)
14. [Security considerations](#security-considerations)

---

## Architecture

```
┌──────────────────────────┐   HTTPS/JSON   ┌───────────────────────────┐  TDS (Encrypt=yes)  ┌─────────────────────────────┐
│ React + TypeScript (Vite)│ ─────────────▶ │ FastAPI (Python)          │ ──────────────────▶ │ Fabric SQL analytics        │
│ Recharts · Tailwind      │   /api/*       │ Pydantic · pyodbc         │  Entra access token │ endpoint · lk_News          │
│ No credentials, no DB    │ ◀───────────── │ Read-only queries, cache  │ ◀────────────────── │ dbo.gnews_gold_sentiment    │
└──────────────────────────┘                └───────────────────────────┘                     └─────────────────────────────┘
```

* **The browser talks only to FastAPI.** It never connects to Fabric and holds no credentials.
* **FastAPI** signs in to Microsoft Entra ID (service principal, Azure CLI or interactive), sends parameterized T-SQL over an encrypted ODBC connection, and returns small aggregated JSON responses.
* **Every query is built on one shared set of CTEs** ([backend/app/database/queries.py](backend/app/database/queries.py)), so KPIs agree across pages:

  | CTE | Purpose |
  |---|---|
  | `current_articles` | `is_current = 1`, non-empty `normalized_url`, latest version per URL (`ROW_NUMBER`) |
  | `articles` | Adds the classification flag, predicted-label confidence, `positive − negative` score, and SHA-256 article id |
  | `filtered` | Applies date, sentiment, source, country, category and search filters |

### Project layout

```
backend/
  app/
    main.py                 FastAPI factory, middleware, error handlers
    api/deps.py             validated filter params, service wiring
    api/routes/             health · dashboard · articles · filters
    core/                   config (env), security (Entra/TLS), logging (JSON), exceptions
    database/connection.py  ODBC connection pool, read-only guard, error mapping
    database/queries.py     all SQL (parameterised)
    schemas/                Pydantic response models
    services/               dashboard · article · source services, repository/cache, mappers
  scripts/export_ca_bundle.py
  tests/                    unit tests + opt-in live Fabric integration tests
frontend/
  src/
    components/{layout,dashboard,charts,filters,articles,common}
    pages/                  Overview · SentimentAnalytics · NewsExplorer · SourceAnalytics
    services/api.ts         typed API client (only network module)
    hooks/                  URL-synced filters, React Query data hooks
    types/api.ts            typed response models
    utils/format.ts         formatting, sentiment colours
```

---

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript 5, Vite 6, Tailwind CSS 3, Recharts 2, Lucide React, TanStack Query 5, React Router 6 |
| Backend | Python 3.11, FastAPI, Pydantic v2, pydantic-settings, pyodbc, azure-identity, truststore, Uvicorn |
| Database | Microsoft Fabric Lakehouse SQL analytics endpoint (read-only T-SQL) |
| Driver | Microsoft ODBC Driver 18 for SQL Server |
| Tests | pytest + httpx (backend); Vitest + Testing Library + jsdom (frontend) |

---

## Prerequisites

* Python **3.11+**
* Node.js **20+** (tested with 22.18) and npm
* **Microsoft ODBC Driver 18 for SQL Server** (`Get-OdbcDriver` in PowerShell should list it)
* Access to the Fabric workspace containing the `lk_News` Lakehouse
* One way to sign in:
  * **Azure CLI** (`az login`) for local development, or
  * a **service principal** (app registration) for servers

---

## Microsoft Fabric setup

1. **Find the SQL connection string.** Open the Lakehouse, switch to its **SQL analytics endpoint**, then go to **Settings → SQL connection string**. Copy the host name, e.g. `xxxx.datawarehouse.fabric.microsoft.com`, into `FABRIC_SQL_SERVER`.
2. **Database name** is the Lakehouse name (`lk_News`). Put it in `FABRIC_DATABASE`.
3. **Make sure the endpoint metadata is current.** New or changed Delta tables only appear on the SQL endpoint after metadata sync. If a table is missing, open the SQL analytics endpoint and click **Refresh**, or call the REST API:
   `POST https://api.fabric.microsoft.com/v1/workspaces/{workspaceId}/sqlEndpoints/{sqlEndpointId}/refreshMetadata`
4. **Expose categories to SQL (required for category analytics).**
   The Gold column `categories` is a Spark `array<string>`. **The SQL analytics endpoint does not expose array columns**, so SQL cannot see it. Add a JSON string copy in the Gold notebook just before the table is written:

   ```python
   from pyspark.sql import functions as F
   gold_df = gold_df.withColumn("categories_json", F.to_json("categories"))   # e.g. '["business"]'
   ```

   Then refresh the endpoint metadata. The backend checks for `categories_json` automatically (the check is cached for `SCHEMA_CACHE_TTL_SECONDS`). Category charts, filters and table columns turn on with no code change, and articles with several categories are handled correctly via `OPENJSON`. **Until then, the UI clearly says category data is unavailable. It never shows placeholder categories.**

### Verified Gold schema (as seen by the SQL endpoint)

| Column | SQL type | Notes |
|---|---|---|
| `normalized_url` | varchar | article identity; also the original article link |
| `title`, `description` | varchar | |
| `published_at` | **date** | calendar date only (no time), so daily is the smallest trend bucket |
| `source_name`, `source_url`, `source_country` | varchar | country is lower-case ISO code, e.g. `in` |
| `record_hash`, `source_batch_id` | varchar | |
| `is_current` | **bit** | filtered with `is_current = 1` |
| `sentiment` | varchar | upper-case `POSITIVE` / `NEGATIVE` / `NEUTRAL` |
| `negative_score`, `neutral_score`, `positive_score` | float | add up to 1.0 per row |
| `sentiment_model` | varchar | |
| `sentiment_processed_at` | datetime2 | |
| `categories` | *array, not exposed* | publish `categories_json` (see above) |

Database collation is `Latin1_General_100_BIN2_UTF8` (**case-sensitive**). The queries normalize case before comparing.

---

## Microsoft Entra app registration

For servers and CI, use a service principal:

1. **Entra admin center → App registrations → New registration** (single tenant). Note the **Application (client) ID** and **Directory (tenant) ID**.
2. **Certificates & secrets → New client secret.** Copy the value once and store it in a secret store or `backend/.env`. Never commit it.
3. **Fabric admin portal → Tenant settings → Developer settings:** enable **"Service principals can use Fabric APIs"** (scoped to a security group that contains the app).
4. **Fabric workspace → Manage access:** add the app (or its group) with the **Viewer** role. Viewer is enough to read the SQL analytics endpoint. Don't grant more than you need.
5. Set `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET`, and either leave `FABRIC_AUTH_MODE=auto` or set it to `service_principal`.

**Authentication modes (`FABRIC_AUTH_MODE`):**

| Mode | Use for | How it works |
|---|---|---|
| `auto` (default) | anywhere | `service_principal` if all three `AZURE_*` values are set, otherwise `azure_cli` |
| `service_principal` | servers | `ClientSecretCredential` creates an access token for `https://database.windows.net/.default` |
| `azure_cli` | local development | uses your `az login` session (`AzureCliCredential`) |
| `interactive` | Windows desktop | the ODBC driver opens a browser sign-in (`Authentication=ActiveDirectoryInteractive`). Optional `FABRIC_INTERACTIVE_USER` hint |

SQL authentication (user name and password) is deliberately **not supported**.

---

## Environment variables

### Backend: `backend/.env` (copy from [backend/.env.example](backend/.env.example))

| Variable | Required | Default | Description |
|---|---|---|---|
| `FABRIC_SQL_SERVER` | ✅ | | SQL analytics endpoint host |
| `FABRIC_DATABASE` | ✅ | | Lakehouse name (`lk_News`) |
| `FABRIC_GOLD_TABLE` | | `dbo.gnews_gold_sentiment` | `schema.table` (validated) |
| `FABRIC_AUTH_MODE` | | `auto` | `auto`, `service_principal`, `azure_cli`, `interactive` |
| `AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` | for SP | | Service principal credentials |
| `FABRIC_INTERACTIVE_USER` | | | UPN hint for interactive mode |
| `USE_SYSTEM_TRUSTSTORE` | | `true` | Python trusts the OS certificate store |
| `AZURE_CLI_CA_BUNDLE` | | | CA bundle for the `az` subprocess (see Troubleshooting) |
| `ODBC_DRIVER` | | `ODBC Driver 18 for SQL Server` | |
| `DB_LOGIN_TIMEOUT_SECONDS` | | `30` | Connection timeout |
| `DB_QUERY_TIMEOUT_SECONDS` | | `30` | Per-query timeout; exceeded queries return HTTP 504 |
| `DB_POOL_SIZE` | | `4` | Maximum concurrent connections |
| `DB_CONNECTION_MAX_AGE_SECONDS` | | `2700` | Connections are recycled before tokens expire |
| `DB_CONNECTION_MAX_IDLE_SECONDS` | | `120` | Idle pooled connections are discarded (Fabric closes idle sessions). A connection the server has already dropped is replaced and the read-only query retried once |
| `CACHE_TTL_SECONDS` | | `60` | Short-lived aggregation cache (`0` disables it) |
| `SCHEMA_CACHE_TTL_SECONDS` | | `300` | How often the Gold schema is re-checked (e.g. for `categories_json`) |
| `DEFAULT_PAGE_SIZE` / `MAX_PAGE_SIZE` | | `20` / `100` | Pagination limits |
| `CONFIDENCE_VERY_HIGH` / `_HIGH` / `_MEDIUM` | | `0.90` / `0.75` / `0.60` | Business thresholds (must be descending) |
| `CORS_ORIGINS` | | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated list of allowed origins |
| `LOG_LEVEL` / `ENVIRONMENT` | | `INFO` / `development` | |

Settings are validated at startup. The server name, database name and table name are checked to prevent connection-string or SQL injection. If something required is missing, the API still starts: `/api/health` lists what is missing, and data endpoints return a clear `503 configuration_error`.

### Frontend: `frontend/.env` (optional, copy from [frontend/.env.example](frontend/.env.example))

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | Backend base URL baked into the build |
| `VITE_DEV_API_PROXY` | `http://127.0.0.1:8000` | Where the Vite dev server forwards `/api` |

> Anything prefixed `VITE_` ends up in the browser bundle. **Never put credentials there.**

---

## Backend installation

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env            # then edit .env
az login                          # if using azure_cli mode
```

## Frontend installation

```powershell
cd frontend
npm install
```

## Running both applications

All services are defined in one file, **[services.yaml](services.yaml)**. A single command starts everything:

```powershell
npm install        # once, in the project root (installs the YAML runner dependency)
npm run dev        # from the project root or from frontend/
```

The runner ([scripts/dev.mjs](scripts/dev.mjs)):

1. checks prerequisites (`backend/.venv`, `backend/.env`, `frontend/node_modules`) and that ports 8000 and 5173 are free, with a fix-it hint for each problem;
2. starts the **backend** (FastAPI, auto-reload) and waits until it answers;
3. starts the **frontend** (Vite) once the backend is ready (`depends_on`);
4. shows both log streams with coloured `backend │` / `frontend │` prefixes, then prints the URLs:
   * Dashboard: http://localhost:5173
   * API docs: http://127.0.0.1:8000/docs
   * Health: http://127.0.0.1:8000/api/health
5. **Ctrl+C stops everything.** If either service crashes, the other is stopped too.

To add or change a service (port, command, environment, readiness URL), edit `services.yaml`. Run a single service on its own with `npm run dev:vite` (in `frontend/`) or the uvicorn command in `services.yaml` (in `backend/`).

If your Azure CLI sign-in has expired, run `az login` first.

Production build of the frontend: `npm run build` (output in `frontend/dist/`; serve it behind the same origin as the API, or set `VITE_API_BASE_URL` and `CORS_ORIGINS`).

---

## API documentation

Interactive docs: **http://127.0.0.1:8000/docs** (Swagger UI) and **/redoc**. The OpenAPI schema is at `/openapi.json`.

| Method & path | Description |
|---|---|
| `GET /api/health` | API status and Fabric round-trip (`?check_database=false` skips the database check) |
| `GET /api/dashboard/overview` | KPIs: totals, sentiment counts and %, overall score, unique sources and countries, date coverage |
| `GET /api/dashboard/trends` | Counts per period by sentiment; `granularity=day\|week\|month` |
| `GET /api/dashboard/categories` | Sentiment by category (`available: false` until `categories_json` exists) |
| `GET /api/dashboard/sources` | Per-source and per-country sentiment; `limit` (1–100) |
| `GET /api/dashboard/confidence` | Confidence averages, levels, histogram, top positive and negative articles; `top_n` (1–50) |
| `GET /api/articles` | Search, filter, sort and paginate current articles |
| `GET /api/articles/{article_id}` | Article details (`article_id` = SHA-256 hex of `normalized_url`) |
| `GET /api/filters` | Available filter values with counts, date range, and whether categories are available |

**Shared filters** (all dashboard endpoints and `/api/articles`): `start_date`, `end_date` (YYYY-MM-DD, inclusive), `category` (or `uncategorized`), `sentiment` (`positive|negative|neutral`), `source` (exact name), `country` (code, or `unknown`), `search` (case-insensitive match in title or description; `%` and `_` are matched literally).

**Articles only:** `page` (≥1), `page_size` (≤ `MAX_PAGE_SIZE`), `sort_by` (`published_at`, `confidence`, `sentiment_score`, `positive_score`, `negative_score`, `neutral_score`, `title`, `source_name`), `sort_order` (`asc|desc`).

Example request and response:

```http
GET /api/dashboard/overview?sentiment=negative&start_date=2026-11-01
```
```json
{
  "total_articles": 0, "positive_articles": 0, "negative_articles": 0, "neutral_articles": 0,
  "unclassified_articles": 0, "positive_percentage": 0, "negative_percentage": 0, "neutral_percentage": 0,
  "overall_sentiment_score": null, "average_confidence": null, "unique_sources": 0, "unique_countries": 0,
  "data_range": {"min_date": null, "max_date": null}, "last_processed_at": null,
  "filters": {"sentiment": "negative", "start_date": "2026-11-01", "...": null}
}
```
*(This shows the response structure only, not real values.)*

**Errors** always use the same envelope, and never contain SQL, driver messages or secrets:

```json
{ "error": { "code": "database_unavailable", "message": "The Microsoft Fabric SQL endpoint is currently unavailable.",
             "details": [], "request_id": "4f1c…" } }
```

| Status | `code` |
|---|---|
| 400 | `bad_request` (e.g. `start_date` after `end_date`, category filter used while categories are unavailable, `page_size` too large) |
| 404 | `not_found` |
| 422 | `validation_error` (invalid parameter types or values; your input is not echoed back) |
| 500 | `database_query_failed`, `schema_mismatch`, `internal_error` |
| 503 | `configuration_error`, `database_authentication_failed`, `database_unavailable` |
| 504 | `query_timeout` |

Every response carries an `X-Request-ID` header, which also appears in the server's JSON logs.

---

## Data rules & metric definitions

| Metric | Definition |
|---|---|
| **Current article** | Gold row with `is_current = 1` and a non-empty `normalized_url`. If several current rows share a URL, the latest `sentiment_processed_at` wins, so SCD2 history is never double-counted |
| **Total articles** | `COUNT(DISTINCT normalized_url)` of current articles |
| **Classified article** | sentiment in {POSITIVE, NEGATIVE, NEUTRAL} and all three scores present. Others are counted as *unclassified* |
| **Sentiment %** | sentiment count ÷ classified articles × 100 |
| **Sentiment score** | `positive_score − negative_score` (−1 … +1). **Describes the model-derived tone of the text, not real-world event impact** |
| **Overall sentiment score** | mean sentiment score over classified articles |
| **Confidence** | model score of the predicted label (e.g. `positive_score` for a POSITIVE article) |
| **Confidence level** | ≥ 0.90 Very High · ≥ 0.75 High · ≥ 0.60 Medium · < 0.60 Low. **Configurable business thresholds, not calibrated probabilities** |
| **Unique sources** | `COUNT(DISTINCT source_name)` (NULL excluded). Missing names are grouped as "Unknown source" in breakdowns |
| **Category counts** | articles with several categories count once in **each** category (the UI says so). Missing or invalid categories are grouped as `uncategorized` |

---

## Testing

### Backend

```powershell
cd backend
.venv\Scripts\python -m pytest                      # unit tests (no Fabric needed)

$env:RUN_LIVE_TESTS = "1"                           # + live Fabric integration tests (uses backend/.env)
.venv\Scripts\python -m pytest
Remove-Item Env:RUN_LIVE_TESTS
```

* **Unit tests** (85): configuration and injection validation, SQL builder (parameter order, escaping, sort whitelist), connection error mapping without leaks, broken connections removed from the pool, every endpoint, empty datasets, NULL handling, validation, pagination maths, CORS, OpenAPI coverage.
* **Live tests** (16): connectivity; real KPIs vs independent SQL; consistency across endpoints; pagination visits every article exactly once. They also run the real query builder **on the Fabric SQL engine** against a small synthetic table defined inline (nothing is created or written). That table covers historical SCD2 versions, duplicate current versions, empty and NULL URLs, NULL fields, lower-case and padded sentiment, multi-category JSON, invalid JSON, LIKE wildcards in search, week and month buckets, and SHA-256 article ids.

### Frontend

```powershell
cd frontend
npm test          # Vitest (31 tests)
npm run typecheck
npm run build
```

Covered: API client (query building, error envelope, network and timeout errors), formatting and URL safety, Overview (KPIs, filters passed to every request, malformed URL params ignored, category-unavailable notice, empty and error states), News Explorer (loading skeleton, rows, empty, error and retry, pagination with filters, debounced search resetting the page, column sorting, detail drawer), and the layout (health indicator, filters kept when switching pages, filter changes written to the URL, mobile navigation).

Responsive layouts were also checked in Microsoft Edge (Playwright) at 1440 px and 390 px. No page scrolls horizontally, and an end-to-end script exercised search, filters, pagination, sorting, the drawer and switching pages against live data.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `CERTIFICATE_VERIFY_FAILED` from `az`, pip or npm | Antivirus HTTPS scanning (e.g. **Avast Web/Mail Shield**) or a corporate proxy re-signs TLS. Windows trusts its root certificate, but Python and Node don't. Fixes: keep `USE_SYSTEM_TRUSTSTORE=true` (Python); run `python scripts/export_ca_bundle.py` and set `AZURE_CLI_CA_BUNDLE=certs/ca-bundle.pem` (for the `az` subprocess); for installs use `pip install --cert certs/ca-bundle.pem …` and `set NODE_EXTRA_CA_CERTS=backend\certs\ca-bundle.pem`. Alternatively add `login.microsoftonline.com` and `*.fabric.microsoft.com` to the antivirus HTTPS-scanning exceptions |
| `Invalid object name 'dbo.gnews_gold_sentiment'` / `schema_mismatch` | The table isn't on the SQL endpoint yet. Refresh the endpoint metadata (see Fabric setup step 3), and check `FABRIC_DATABASE` |
| Category charts say *not yet available* | Add `categories_json` to the Gold notebook and refresh the endpoint metadata. Changes are picked up within `SCHEMA_CACHE_TTL_SECONDS` (or restart the API) |
| `database_authentication_failed` | `az login` has expired (run it again), the wrong tenant is selected (`az account set`), the client secret has expired, or the identity lacks workspace access |
| `configuration_error` mentioning the ODBC driver (`IM002`) | Install **ODBC Driver 18 for SQL Server** (x64), or set `ODBC_DRIVER` to the exact installed name |
| `query_timeout` (504) | Increase `DB_QUERY_TIMEOUT_SECONDS`, or narrow filters. The first query after the endpoint has been idle can be slow (cold start) |
| Dashboard shows "Cannot reach the News Intelligence API" | Start the backend on port 8000, or point `VITE_DEV_API_PROXY` at it |
| `curl http://127.0.0.1:5173` hangs | Vite listens on `localhost` (may be IPv6 only). Use `http://localhost:5173` |
| `npm run dev` says *port 8000/5173 is already in use* | An earlier instance is still running. Close it, or find it with `Get-NetTCPConnection -State Listen -LocalPort 8000 \| Select OwningProcess` and `Stop-Process -Id <pid>` |
| Trend charts show a single bar | Correct: all current articles share one `published_at` date. Lines appear once batches with other dates load |

---

## Security considerations

* **No secrets in the frontend.** The browser only calls FastAPI. Fabric and Entra settings exist only in `backend/.env`, which is git-ignored along with `backend/certs/`.
* **Entra ID only.** Access tokens or the driver's interactive flow; no SQL logins. Tokens are cached in memory and refreshed before they expire. Pooled connections are recycled after `DB_CONNECTION_MAX_AGE_SECONDS`.
* **Encrypted connections.** `Encrypt=yes; TrustServerCertificate=no` with ODBC Driver 18.
* **Read-only, three ways:** `ApplicationIntent=ReadOnly` plus a `readonly=True` connection; the database service rejects anything that isn't `SELECT`/`WITH`; and the identity only needs the workspace **Viewer** role. The Gold layer is never modified.
* **SQL injection protection.** All user values are bound parameters. ORDER BY columns come from a whitelist. LIKE wildcards are escaped. The configured table, server and database names are validated with regular expressions.
* **No leaks in errors.** Clients receive a code, a safe message and a request id. SQLSTATEs and driver messages are logged on the server only. Validation errors never echo your input, and logs omit query strings (which may contain search text).
* **Limited CORS.** Only configured origins, `GET` only, no credentials.
* **Safe links.** Article and source URLs from the data render as links only if they are `http(s)`, and open with `rel="noopener noreferrer"`.
* **Limits.** Validated parameter lengths, a maximum page size, top-N caps, query timeouts, and a bounded connection pool.
