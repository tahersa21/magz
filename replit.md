# Mega.nz Audio Transcriber

A full-stack web app that downloads a mega.nz video, extracts the audio, and transcribes it to text using OpenAI Whisper — all in the browser.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/app run dev` — run the frontend (port 23863)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Frontend: React + Vite (Wouter routing, TanStack React Query, shadcn/ui)
- AI: OpenAI Whisper (`gpt-4o-mini-transcribe`) via Replit AI Integrations proxy
- Video download: megajs (no CLI tools required)
- Audio extraction: fluent-ffmpeg + @ffmpeg-installer/ffmpeg (bundled binary)
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI source of truth
- `lib/api-client-react/src/generated/` — generated React Query hooks
- `lib/api-zod/src/generated/` — generated Zod validation schemas
- `artifacts/api-server/src/routes/transcribe.ts` — transcription route (POST /api/transcribe, GET /api/transcribe/status/:jobId)
- `artifacts/app/src/pages/home.tsx` — main transcription UI page

## Architecture decisions

- Transcription is async: POST /api/transcribe immediately returns a `jobId`; frontend polls GET /api/transcribe/status/:jobId every 2 seconds
- In-memory job store (Map) — suitable for single-instance dev; jobs are cleaned up after completion
- ffmpeg binary is bundled via @ffmpeg-installer/ffmpeg — no system install needed
- megajs downloads files in Node.js without needing CLI tools (megatools)
- Temp files written to /tmp/mega-{uuid}/ and always cleaned up in finally block
- OpenAI Whisper via Replit AI Integrations proxy — no user API key required

## Product

Users paste a public mega.nz video link, click "Start Transcription", and watch live progress through: Downloading → Extracting audio → Transcribing → Done. The full transcription text is displayed with word/character counts and a copy-to-clipboard button. Errors are shown clearly (invalid URL, download failure, etc.).

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Large files can take several minutes (the UI shows a warning)
- OpenAI Whisper supports audio up to 25MB — very large videos may fail at the transcription step
- Always run `pnpm --filter @workspace/api-spec run codegen` after changing openapi.yaml, then manually restore `lib/api-zod/src/index.ts` to only export from `./generated/api` (codegen regenerates both exports causing a TS2308 ambiguity)

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
