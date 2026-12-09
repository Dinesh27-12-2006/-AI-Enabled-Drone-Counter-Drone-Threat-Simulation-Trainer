# AI-Enabled Drone & Counter-Drone Threat Simulation Trainer (AEGIS)

Software-only project. No physical drones, weapons, or RF jamming hardware are used—everything runs purely in software simulation.

This repository contains **two setups**:
1. **Mini Project (Flask + scikit-learn + SQLite)** — A lightweight single-server Python web application (`app.py`)
2. **Full-Stack 3D Command Center (Next.js + Three.js + FastAPI + YOLOv8 + Node.js WebSocket + PostgreSQL + MongoDB + Redis)** — A scalable multi-service architecture

---

## Part 1: Flask Mini Project (Original Setup)

### How to Run
1. Install **Python 3.9+**.
2. Open a terminal inside the project folder and run:
   ```bash
   pip install -r requirements.txt
   python app.py
   ```
3. Open `http://127.0.0.1:5000` in your browser.
4. **Demo Login Credentials:**
   - `admin / admin123` — View simulations, alerts, and training data across all users (`admin` role)
   - `user / user123` — View only your own simulations, alerts, and training data (`user` role)

### Modules (For PPT Slide 7)
| Module | File | Description |
|---|---|---|
| 1. User Login | `app.py` (`/login`), `templates/login.html` | Admin / User authentication, password hash verification, and session management |
| 2. Drone Simulation | `templates/simulation.html`, `static/sim.js` | 600×600 Canvas radar map with moving drones, 3 scenarios (`normal`, `unknown`, `intrusion`), Start / Stop controls |
| 3. AI Threat Classification | `app.py` (`RandomForestClassifier`) | Evaluates 6 features (speed, altitude, distance, closing rate, restricted zone, ID tag) to output risk score and `Normal` / `Medium` / `High` category |
| 4. Alert Management | `templates/alerts.html`, `alerts` table | Saves `Medium` and `High` risk alerts to SQLite with history view and category filter (`High` / `Medium`) |
| 5. Counter-Drone Training | `templates/training.html`, `QUIZ` | 5 decision-making scenarios where operators select the safest response and get instant feedback |
| 6. Report Generation | `templates/report.html`, `/report.csv` | Displays total simulations, alerts, Chart.js doughnut & bar charts, training score, Print / PDF, and CSV export |

### Architecture (For PPT Slide 6)
`Browser (HTML + CSS + JavaScript, Chart.js)` → `Flask Backend (Python - app.py)` → `AI Model (scikit-learn RandomForest)` → `SQLite Database (trainer.db)`

### Code Flow (Top to Bottom)
1. **Database Startup (`init_db()`):** When `app.py` starts, it initializes `trainer.db` with `users`, `simulations`, `alerts`, and `training` tables and seeds default `admin` and `user` accounts.
2. **AI Training on Boot (`make_data(2000)`):** Generates 2,000 synthetic drone telemetry samples, performs an 80/20 train/test split, and trains `RandomForestClassifier(80)` (`MODEL_ACC` is shown on the Dashboard).
3. **Simulation Loop (`static/sim.js`):**
   - Clicking **Start** calls `/api/sim/start` to create a new `sim_id`.
   - Every **50 ms**, the radar canvas redraws drone positions (protected site radius `22`, restricted zone radius `80`).
   - Every **1 second**, drone telemetry is sent to `/api/classify` to compute AI risk scores and update the track table and live alert feed.
   - Clicking **Stop and save** calls `/api/sim/stop` to record the end time and total drone count.

### Important Notes (For Viva)
- **Synthetic Data:** The AI model is trained on generated (synthetic) data, so accuracy reflects simulated behavior rather than real-world sensor metrics.
- **No Duplicate Alerts:** Only one alert per `(sim_id, drone, category)` combination is saved to the database during a simulation.
- **Future Enhancements:** Real sensor integration, expanded scenarios, deep learning (YOLOv8) detection, live 3D map, and multi-user leaderboards.

---

## Part 2: Full-Stack 3D Command Center Architecture

### 1. Frontend — User Interface (`frontend/`)
- **React.js + Next.js (`src/app/page.tsx`):** Tactical Command Dashboard with live status badges for WebSocket, MongoDB, Redis, and the AI/DB backend.
- **Score Card (`src/components/ScoreCard.tsx`):** Displays Mission Score, **JAMMER (+10 pts)** and **LASER (+15 pts)** hit counters, Average Reaction Time (`ms`), Defense Rate (`%`), Base Breach meter (`5 misses = Base Breached`), and a PostgreSQL-backed leaderboard.
- **Three.js 3D Border Map (`src/components/BorderMap3D.tsx`):** Interactive 3D terrain grid, outer border perimeter ring, restricted inner zone ring, AEGIS Base radar dome with rotating sweep, 3D drones with altitude tether lines, orbit camera controls, and click-to-fire Jammer/Laser beams.
- **Tailwind CSS:** Dark tactical styling and responsive layout.

### 2. Backend — Core Services
- **Python + FastAPI + YOLOv8 (`ai-service/main.py`):**
  - `POST /api/detect`: Runs YOLOv8 (`ultralytics`) drone detection (with deterministic simulated detection fallback when weights are not present).
  - `POST /api/threat-score`: Computes threat risk from speed, altitude, distance, and closing rate and recommends `Monitor`, `JAMMER`, or `LASER`.
  - `GET/POST /api/scores` & `/api/reports`: Training score and mission report persistence endpoints.
- **Node.js + WebSocket (`realtime-service/server.js`):**
  - Streams live 3D drone telemetry and engagement events over WebSocket (`ws://localhost:4000`) every 250 ms.

### 3. Databases — Persistence & Real-Time Messaging
- **PostgreSQL (`infra/postgres/init.sql`):** Persists `users`, `training_scores`, and `mission_reports` (falls back to local SQLite in dev if PostgreSQL is not running).
- **MongoDB (`realtime-service/server.js`):** Stores live drone telemetry (`speed`, `altitude`, `location: { x, y, z }`, `distanceToBase`).
- **Redis (`realtime-service/server.js`):** Handles Pub/Sub (`aegis:alerts`) and recent-alert caching for fast alert delivery.

### How to Run the Full-Stack Platform

#### Local Dev Mode (Without Docker)
1. **Real-Time Service (Node.js + WebSocket):**
   ```bash
   npm --prefix realtime-service install
   npm --prefix realtime-service start
   ```
   Runs on `http://localhost:4000`.
2. **AI Service (Python + FastAPI):**
   ```bash
   pip install -r ai-service/requirements.txt
   python -m uvicorn main:app --app-dir ai-service --port 8000
   ```
   Runs on `http://localhost:8000`.
3. **Frontend (Next.js + Three.js):**
   ```bash
   npm --prefix frontend install
   npm --prefix frontend run dev
   ```
   Open `http://localhost:3000` in your browser.

#### Docker Compose Mode (Requires Docker Desktop)
```bash
docker compose up --build
```

---

## Developed By
Dinesh27-12-2006  
Mini Project - Team AEGIS
