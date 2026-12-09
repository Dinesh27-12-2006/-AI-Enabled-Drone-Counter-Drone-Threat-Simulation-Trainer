# AEGIS Full-Stack Multi-Service Architecture

This repository includes both the original Flask mini-project (`app.py`) and the full multi-service AEGIS 3D Command Center architecture:

## Architecture Mapping

| Layer | Technology | Directory / File | Responsibility |
|---|---|---|---|
| **Frontend** | React.js + Next.js + Tailwind CSS + Three.js | `frontend/` | Dashboard, Operator Score Card, 3D Border Map, and interactive Jammer/Laser targeting |
| **AI Backend** | Python + FastAPI + YOLOv8 (`ultralytics`) | `ai-service/` | Drone detection (`/api/detect`), threat scoring (`/api/threat-score`), and PostgreSQL scores/reports API |
| **Real-Time** | Node.js + Express + `ws` (WebSocket) | `realtime-service/` | Live 3D drone simulation ticks, instant countermeasure hit/miss events, and alert streaming |
| **Relational DB** | PostgreSQL | `infra/postgres/init.sql` | Users, training scores, and mission reports |
| **Telemetry DB** | MongoDB | `realtime-service/server.js` | High-frequency live drone telemetry (`speed`, `altitude`, `location`) |
| **Alert Broker** | Redis | `realtime-service/server.js` | Pub/Sub (`aegis:alerts`) and fast recent-alert caching |

## Running Locally (Without Docker)

Each service includes automatic local dev fallbacks so you can run them immediately even if PostgreSQL, MongoDB, or Redis are not running locally:

1. **Real-Time WebSocket Service (`realtime-service/`)**
   ```bash
   cd realtime-service
   npm install
   npm start
   ```
   Runs on `http://localhost:4000` (`ws://localhost:4000`).

2. **FastAPI + YOLOv8 AI Service (`ai-service/`)**
   ```bash
   pip install -r ai-service/requirements.txt
   python -m uvicorn main:app --app-dir ai-service --reload --port 8000
   ```
   Runs on `http://localhost:8000`.

3. **Next.js + Three.js Frontend (`frontend/`)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:3000`.

## Running Full Stack with Docker Compose

```bash
docker compose up --build
```
