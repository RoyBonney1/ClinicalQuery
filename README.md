# ClinicalQuery

ClinicalQuery is a local research application that searches PubMed and streams a Gemini synthesis with numbered citations linked to the retrieved articles. The query page keeps recent searches for the current browser session. The admin dashboard reads recent completed queries from PostgreSQL.

## How it works

| Component | Role |
| --- | --- |
| React and Vite | The UI in `Client/clinicalQuery` displays the streamed result, citations, abstracts, and query history. The `/admin` route displays recent query logs and summary charts. |
| Node.js and Express | The API in `Server` accepts `POST /api/query`, sends article data and answer text as server-sent events, and serves recent logs from `GET /api/logs`. |
| PubMed | The server uses NCBI ESearch and EFetch to retrieve relevant article IDs and abstracts. Light use requires an internet connection and can use the existing keyless integration. |
| Gemini | The server sends the question and PubMed abstracts to `gemini-3.1-flash-lite` and asks for a synthesis citing the numbered abstracts. |
| PostgreSQL and Prisma | The Prisma 5.22 client stores completed questions, answers, timestamps, and article counts in PostgreSQL. The schema is in `Server/prisma/schema.prisma`. |

## Windows setup

1. Install [Node.js](https://nodejs.org/en/download) with npm. Use Node.js 24 LTS or another version supported by the installed Vite release, such as Node.js 22.12 or later in the 22.x series. PostgreSQL 18 was verified with this project. Install [PostgreSQL for Windows](https://www.postgresql.org/download/windows/) if needed.
2. Make sure the PostgreSQL Windows service is running. In pgAdmin, connect to the local server and create a database named `clinicalquery` if it does not already exist. Use a PostgreSQL role that can connect to the database and create objects in its `public` schema.
3. From the project root in PowerShell, create the server environment file if it is missing.

   ```powershell
   if (-not (Test-Path .\Server\.env)) {
       Copy-Item .\Server\.env.example .\Server\.env
   }
   ```

4. Fill in `Server/.env` using the table below. Keep an existing, working configuration. Percent-encode special characters in the username or password portion of `DATABASE_URL`.
5. Install the server and frontend dependencies from their lockfiles. Run each block in a fresh PowerShell terminal opened at the project root.

   Server

   ```powershell
   Set-Location .\Server
   npm.cmd ci
   npx.cmd prisma db push
   npx.cmd prisma generate
   ```

   Run `prisma db push` during initial setup to create the tables. Skip it for an existing database that already matches the Prisma schema.

   Frontend

   ```powershell
   Set-Location .\Client\clinicalQuery
   npm.cmd ci
   ```

   The server and frontend use their own dependencies. A root-level install is unnecessary for local startup. The `.cmd` commands work in PowerShell when execution policy blocks the npm or npx PowerShell wrappers.

## Environment variables

| Variable | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection URL, such as `postgresql://DB_USER:DB_PASSWORD@localhost:5432/clinicalquery?schema=public`. Replace the placeholder credentials and use your actual PostgreSQL port. |
| `GEMINI_API_KEY` | Yes, for synthesis | API key created for a project with Gemini API access. Store it only in `Server/.env`. |
| `PORT` | No | Express port. Omit it or use `5000`, which the frontend expects. |

### Gemini free tier

1. In [Google AI Studio Projects](https://aistudio.google.com/projects), select or create a project with **Free Tier** access. Complete project verification if Google prompts for it. Keep the project on the free tier.
2. Create an API key for that project in [Google AI Studio API Keys](https://aistudio.google.com/api-keys) and paste it into `Server/.env` as `GEMINI_API_KEY`.
3. Check the model's availability, rate limits, and data-use terms before sending queries. Google lists `gemini-3.1-flash-lite` on the free tier. Free-tier submissions may be used to improve Google's products. Use general research questions and omit patient identifiers. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Gemini billing guide](https://ai.google.dev/gemini-api/docs/billing)

## Start and stop

Start the server in a PowerShell terminal opened at the project root.

```powershell
Set-Location .\Server
npm.cmd run dev
```

Start Vite in a second PowerShell terminal opened at the project root.

```powershell
Set-Location .\Client\clinicalQuery
npm.cmd run dev
```

- Open [ClinicalQuery](http://localhost:5173/) and try a general literature query such as `exercise sleep quality randomized trial`. Expect article cards and a streamed answer with numbered citations.
- Open the [admin dashboard](http://localhost:5173/admin) to see the saved query. Check the [Express health response](http://localhost:5000/) if the frontend cannot reach the API.
- Press **Ctrl+C** in each terminal to stop Vite and Express. PostgreSQL runs as a separate Windows service and can stay running. Restart Express after editing `Server/.env`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Frontend cannot reach Express or port 5000 is already in use | Open the Express health URL. Use `Get-NetTCPConnection -LocalPort 5000 -State Listen` in PowerShell to identify an existing listener. Stop the previous ClinicalQuery server from its terminal before starting another. If Vite chooses a different port, use the URL printed in its terminal. |
| Prisma reports a connection or authentication error | Check the PostgreSQL Windows service, role and password, database name, and port. Confirm the URL uses percent-encoding for special characters in credentials. |
| Prisma reports a missing table or client | In `Server`, run `npx.cmd prisma db push` for an uninitialized database and `npx.cmd prisma generate` if the generated client is missing. |
| PubMed reports a retrieval error or no matching articles | Check internet access to NCBI for retrieval errors. For an empty result, retry with a shorter search or more specific terms. |
| Gemini rejects the request or the key is missing | Save `GEMINI_API_KEY` in `Server/.env` and restart Express. Check project access in AI Studio. HTTP 402 calls for checking project eligibility or tier status. HTTP 429 calls for checking the rate limits and waiting for quota to reset. |
| PubMed articles appear but synthesis fails | Read the Gemini error shown on the query page. The retrieved article cards and abstracts remain available. |

## Checks and GitHub backup

From `Client/clinicalQuery`, run `npm.cmd run lint` and `npm.cmd run build`. Vite puts the generated build in `dist`.

Commit the placeholder `Server/.env.example`, source files, lockfiles, and Prisma schema and migrations. Ignore rules cover local environment files, installed dependencies, generated builds and clients, logs, and common database dump extensions. Keep secrets in the local environment file. The Git backup covers source and configuration templates. PostgreSQL data needs a separate private backup.

Once you have a Git repository, use these PowerShell commands from its root before committing.

```powershell
git check-ignore -- Server/.env Server/node_modules Client/clinicalQuery/dist
git ls-files -ci --exclude-standard
git diff --cached --stat
```

The first command should list all three paths. Investigate any output from the second command, since it lists files already tracked despite matching an ignore rule. Review the staged files before pushing. If a credential was committed in earlier history, rotate it before publishing.

## License

ISC. Original project by [LeoRF1](https://github.com/LeoRF1).
