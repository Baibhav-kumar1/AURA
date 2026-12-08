# AURA — Voice-First Emotionally Intelligent Personal AI Mentor

A voice-first personal AI mentor built around real-time bidirectional voice conversations, an Emotional Intelligence Engine with non-diagnostic uncertainty framing, a Custom Mentor Training Studio, persistent user-controlled memory, and Retrieval-Augmented Generation (RAG) over your documents.

## Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, Web Audio API (`AudioWorkletNode`, `AnalyserNode`), WebRTC (`RTCPeerConnection`), and WebSockets.
- **Backend (`backend/`)**: FastAPI, SQLAlchemy (async), Pydantic, OpenAI Realtime API (ephemeral client secrets + WebRTC), Google Gemini Live API (`BidiGenerateContent` WebSocket bridge), `pypdf` document extraction, multi-user JWT auth with per-user data isolation, and vector retrieval.

---

## Quick Start (Local Development)

```bash
cd /Users/baibhavkumar/Downloads/aura-mentor
./start.sh
```

Open the Vite URL printed in your terminal (e.g. `http://localhost:5173/` or `5174`), click **Providers** (top-right) to add your OpenAI or Gemini API key, and click **Talk to Your AI Mentor**.

---

## Cloud Deployment (Shareable Vercel Link for Mac, Laptop & Mobile)

To share a live `https://...vercel.app` link that works on any Mac, Windows laptop, iPhone, or Android device:

### Step 1: Push this folder to a GitHub repository
Create a new GitHub repo and push `/Users/baibhavkumar/Downloads/aura-mentor`.

### Step 2: Deploy PostgreSQL + Backend (`backend/`)
Use **Render** (via the included `render.yaml` Blueprint) or **Railway** (via `backend/railway.json` + `backend/Dockerfile`), or **Neon** (free managed Postgres with `pgvector`) + **Render/Fly.io**.

Set these environment variables on your Backend service:
- `DATABASE_URL` = your PostgreSQL connection string (Neon / Supabase / Render Postgres)
- `AUTH_REQUIRED` = `true` (enables sign-in/sign-up + isolates each person's mentors, memory, docs, and sessions)
- `JWT_SECRET` = long random secret string
- `ADMIN_EMAIL` = your email address (only admins can change server-wide API keys in the UI)
- `OPENAI_API_KEY` = your OpenAI key (optional if using Gemini only)
- `GEMINI_API_KEY` = your Gemini key
- `DEFAULT_VOICE_PROVIDER` = `gemini` (or `openai`)
- `CORS_ORIGINS` = `https://your-app.vercel.app` *(set after Step 3)*

Verify `https://your-backend-domain.com/health` returns `{"status": "ok"}`.

### Step 3: Deploy Frontend (`frontend/`) on Vercel
1. Import your GitHub repo in **Vercel** and set **Root Directory** to `frontend`.
2. Add Environment Variables in Vercel:
   - `VITE_API_BASE_URL` = `https://your-backend-domain.com`
   - `VITE_WS_BASE_URL` = `wss://your-backend-domain.com`
3. Deploy! Copy your `https://your-app.vercel.app` URL into `CORS_ORIGINS` on the backend.

*(Because Vercel serves over `HTTPS` and your backend serves WebSockets over `WSS`, microphone access, WebRTC, and Gemini Live work seamlessly on desktop and mobile browsers.)*
