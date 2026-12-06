<div align="center">

# MeetAction

**Turn meeting recordings, transcripts, and documents into tracked Jira issues and Trello cards.**

[![Live App](https://img.shields.io/badge/Live%20App-meet--action.vercel.app-000000?style=for-the-badge&logo=vercel)](https://meet-action.vercel.app)
[![Backend API](https://img.shields.io/badge/API-meetaction--backend.onrender.com-46E3B7?style=for-the-badge&logo=render&logoColor=000)](https://meetaction-backend.onrender.com/api/health)

![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?style=flat-square&logo=react&logoColor=000)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Prisma](https://img.shields.io/badge/PostgreSQL-Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white)
![BullMQ](https://img.shields.io/badge/Queue-BullMQ%20%2B%20Redis-DC382D?style=flat-square&logo=redis&logoColor=white)
![AWS S3](https://img.shields.io/badge/Storage-AWS%20S3-FF9900?style=flat-square&logo=amazons3&logoColor=white)

</div>

---

## Overview

**MeetAction** eliminates the gap between *"a decision was made in a meeting"* and *"a ticket exists to track it."*

Paste raw notes, upload a `.pdf` / `.docx` / `.txt` / `.vtt` transcript, upload an audio file, or record live in the browser. MeetAction transcribes speech with speaker diarization, extracts structured action items with owners and due dates, lets you review and edit everything inline, and pushes approved items straight to **Jira** or **Trello** with automatic collaborator matching.

---

## Architecture

```mermaid
flowchart LR
    UI["React SPA (Vercel)"] -->|REST + JWT| API["Express API (Render)"]
    API --> DB[("PostgreSQL (Supabase + Prisma)")]
    API --> Q["BullMQ Worker (Upstash Redis)"]
    Q --> STT["STT Adapter (Deepgram / AssemblyAI / Whisper)"]
    Q --> LLM["LLM Extractor (OpenAI + Rule Fallback)"]
    Q --> S3["AWS S3 (Presigned Audio Playback)"]
    API --> JIRA["Jira REST API v3"]
    API --> TRELLO["Trello REST API v1"]
```

---

## Key Features

| Area | Capabilities |
|---|---|
| **Multi-Source Ingestion** | Paste text transcripts, upload `.pdf`, `.docx`, `.doc`, `.txt`, `.vtt`, `.srt`, `.md`, `.json`, upload audio (`.mp3`, `.wav`, `.m4a`, `.webm`), or record live microphone audio directly in-browser (16kHz PCM `.wav`). |
| **Speech-to-Text & Diarization** | Pluggable STT pipeline supporting **Deepgram Nova-2**, **AssemblyAI**, and **OpenAI Whisper**, with timestamped speaker turns and private **AWS S3** backup + presigned playback URLs. |
| **Action Item Extraction** | Structured LLM extraction with a multi-sentence semantic rule fallback that captures tasks, assignees, deadlines, and exact transcript quotes. |
| **Review & Inline Editing** | Edit task titles, assignees/speakers (with autocomplete from detected speakers), due dates, and transcript speaker labels inline; include, exclude, or add manual items before pushing. |
| **Jira & Trello Sync** | Connect Jira Cloud (`Site URL` + `Email` + `API Token`) and Trello (`API Key` + `Token`), create new Trello boards from settings, and auto-assign tasks to matching project/board collaborators by email or name. |
| **Security & Persistence** | `bcryptjs` password hashing, `jsonwebtoken` (JWT) route protection (`requireAuth`), and `AES-256-GCM` encryption at rest for all stored Jira & Trello tokens. |

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS (`frontend/`)
- **Backend:** Node.js, Express, TypeScript (`backend/`)
- **Database:** PostgreSQL (Supabase) via Prisma ORM (`backend/prisma/schema.prisma`)
- **Job Queue:** BullMQ + Redis (`ioredis` on Upstash)
- **Storage & Parsing:** AWS S3 (SigV4 upload & presigned GET URLs), `multer`, `mammoth` (`.docx`), `pdf-parse` (`.pdf`)
- **Hosting:** Vercel (Frontend) + Render (Backend)

---

## Local Development

### 1. Prerequisites
- Node.js 20+
- A PostgreSQL database (e.g., Supabase) and Redis instance (e.g., Upstash)

### 2. Install & Configure
```bash
# Install backend and frontend dependencies
npm --prefix backend install
npm --prefix frontend install

# Copy env template and fill in your credentials
cp backend/.env.example backend/.env
```

Push the Prisma schema and generate the client:
```bash
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
```

### 3. Run Locally
Open two terminals:
```bash
# Terminal 1 — Backend API (http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend App (http://localhost:5173)
npm run dev:frontend
```

### 4. Build for Production
```bash
npm run build
```

---

## Documentation
- [Product Requirements Document (PRD)](docs/MeetAction-PRD.md)
- [Build & Deployment Guide](docs/MeetAction-Build-Guide.md)
