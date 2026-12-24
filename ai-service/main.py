"""FastAPI AI Service for AEGIS Drone & Counter-Drone Threat Simulation Trainer.

Provides:
- YOLOv8 drone detection endpoint (with deterministic fallback if weights/ultralytics are unavailable)
- Threat scoring and countermeasure recommendation
- PostgreSQL persistence for users, training scores, and mission reports (with SQLite fallback in local dev)
"""

from __future__ import annotations

import hashlib
import hmac
import io
import os
import secrets
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text, create_engine, inspect, text
from sqlalchemy.orm import Session, declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://aegis:aegis_dev_password@localhost:5432/aegis_db",
)
YOLO_MODEL_PATH = os.getenv("YOLO_MODEL_PATH", "yolov8n.pt")

Base = declarative_base()


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False)
    password_hash = Column(String(256), nullable=True)
    role = Column(String(32), nullable=False, default="user")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    scores = relationship("TrainingScore", back_populates="user")
    reports = relationship("MissionReport", back_populates="user")


class TrainingScore(Base):
    __tablename__ = "training_scores"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"))
    mission_score = Column(Integer, nullable=False, default=0)
    jammer_hits = Column(Integer, nullable=False, default=0)
    laser_hits = Column(Integer, nullable=False, default=0)
    missed_drones = Column(Integer, nullable=False, default=0)
    avg_reaction_ms = Column(Float, nullable=False, default=0.0)
    quiz_accuracy = Column(Float, nullable=False, default=0.0)
    outcome = Column(String(32), nullable=False, default="Completed")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="scores")


class MissionReport(Base):
    __tablename__ = "mission_reports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"))
    scenario = Column(String(64), nullable=False)
    total_drones = Column(Integer, nullable=False, default=0)
    high_risk_alerts = Column(Integer, nullable=False, default=0)
    summary = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="reports")


def _create_db_engine():
    """Connect to PostgreSQL if reachable; fall back to local SQLite for zero-config dev."""
    try:
        pg_engine = create_engine(
            DATABASE_URL,
            pool_pre_ping=True,
            connect_args={"connect_timeout": 2},
        )
        with pg_engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return pg_engine, "postgresql"
    except Exception:
        sqlite_engine = create_engine(
            "sqlite:///./aegis_ai_fallback.db",
            connect_args={"check_same_thread": False},
        )
        return sqlite_engine, "sqlite-fallback"


engine, db_backend = _create_db_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base.metadata.create_all(bind=engine)


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000).hex()
    return f"{salt}${digest}"


def _verify_password(password: str, stored: Optional[str]) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000).hex()
    return hmac.compare_digest(digest, expected)


def _ensure_user_columns():
    cols = {c["name"] for c in inspect(engine).get_columns("users")}
    if "password_hash" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(256)"))


_ensure_user_columns()


def _seed_default_data():
    with SessionLocal() as db:
        defaults = [
            ("admin", "admin123", "admin"),
            ("user", "user123", "user"),
            ("operator_01", "user123", "user"),
        ]
        for uname, pw, role in defaults:
            existing = db.query(User).filter_by(username=uname).first()
            if not existing:
                db.add(User(username=uname, password_hash=_hash_password(pw), role=role))
            elif not existing.password_hash:
                existing.password_hash = _hash_password(pw)
        db.flush()

        op = db.query(User).filter_by(username="operator_01").first()
        if op and db.query(TrainingScore).count() == 0:
            db.add(
                TrainingScore(
                    user_id=op.id,
                    mission_score=145,
                    jammer_hits=4,
                    laser_hits=7,
                    missed_drones=1,
                    avg_reaction_ms=820.5,
                    quiz_accuracy=90.0,
                    outcome="Base Defended",
                )
            )
        if op and db.query(MissionReport).count() == 0:
            db.add(
                MissionReport(
                    user_id=op.id,
                    scenario="Border Swarm Intercept",
                    total_drones=12,
                    high_risk_alerts=5,
                    summary="Neutralized 11 hostile drones; 1 breached outer perimeter.",
                )
            )
        db.commit()


_seed_default_data()


def _load_yolo_model():
    """Load YOLOv8 model if weights and ultralytics are present."""
    if not os.path.exists(YOLO_MODEL_PATH):
        return None, "simulated-yolov8"
    try:
        from ultralytics import YOLO

        return YOLO(YOLO_MODEL_PATH), "yolov8"
    except Exception:
        return None, "simulated-yolov8"


yolo_model, yolo_mode = _load_yolo_model()

app = FastAPI(title="AEGIS AI & Analytics Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class TelemetryThreatRequest(BaseModel):
    drone_id: str = "DRONE-X1"
    speed_mps: float = Field(ge=0)
    altitude_m: float = Field(ge=0)
    distance_m: float = Field(ge=0)
    closing_rate: float = Field(ge=0, le=1)
    in_restricted_zone: bool = False
    has_transponder_id: bool = False


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=4, max_length=128)


class ScoreCreate(BaseModel):
    username: str = "operator_01"
    mission_score: int
    jammer_hits: int = 0
    laser_hits: int = 0
    missed_drones: int = 0
    avg_reaction_ms: float = 0.0
    quiz_accuracy: float = 0.0
    outcome: str = "Completed"


class ReportCreate(BaseModel):
    username: str = "operator_01"
    scenario: str
    total_drones: int
    high_risk_alerts: int
    summary: str


@app.get("/")
def root():
    return {
        "service": "ai-service",
        "message": "FastAPI AI backend is running. Open http://localhost:3000 for the AEGIS 3D Dashboard.",
        "endpoints": ["/health", "/api/detect", "/api/threat-score", "/api/scores", "/api/reports"],
    }


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "ai-service",
        "yolo_mode": yolo_mode,
        "db_backend": db_backend,
    }


@app.post("/api/threat-score")
def evaluate_threat(payload: TelemetryThreatRequest):
    """Score drone threat risk (0-1) and recommend JAMMER, LASER, or Monitor."""
    score = 0.0
    score += min(payload.speed_mps / 90.0, 1.0) * 0.25
    score += max(0.0, 1.0 - payload.distance_m / 350.0) * 0.30
    score += payload.closing_rate * 0.20
    score += 0.20 if payload.in_restricted_zone else 0.0
    score += 0.15 if not payload.has_transponder_id else 0.0
    risk = round(min(score, 0.99), 3)

    if risk >= 0.65:
        category = "High"
        recommended = "LASER" if payload.speed_mps >= 45 else "JAMMER"
    elif risk >= 0.35:
        category = "Medium"
        recommended = "JAMMER"
    else:
        category = "Normal"
        recommended = "Monitor"

    return {
        "drone_id": payload.drone_id,
        "risk_score": risk,
        "risk_percent": round(risk * 100, 1),
        "category": category,
        "recommended_action": recommended,
    }


@app.post("/api/detect")
async def detect_drone(
    file: Optional[UploadFile] = File(default=None),
    drone_id: str = Form(default="CAM-SECTOR-01"),
    speed_mps: float = Form(default=48.0),
    distance_m: float = Form(default=110.0),
):
    """Run YOLOv8 inference on an uploaded image or simulated radar-camera snapshot."""
    detections: List[dict] = []

    if file is not None and yolo_model is not None:
        from PIL import Image

        raw = await file.read()
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        results = yolo_model.predict(img, verbose=False)
        for box in results[0].boxes:
            cls_id = int(box.cls[0])
            conf = round(float(box.conf[0]), 3)
            xyxy = [round(float(v), 1) for v in box.xyxy[0].tolist()]
            detections.append(
                {
                    "label": results[0].names.get(cls_id, "object"),
                    "confidence": conf,
                    "bbox": xyxy,
                }
            )
    else:
        # Deterministic simulated YOLOv8 detection output when no weights/image are supplied
        conf = round(min(0.97, 0.74 + max(0.0, (250.0 - distance_m) / 1000.0)), 3)
        detections.append(
            {
                "label": "hostile_uav" if speed_mps > 35 else "uav_quadcopter",
                "confidence": conf,
                "bbox": [182.0, 94.0, 298.0, 178.0],
            }
        )

    return {
        "source": drone_id,
        "engine": yolo_mode,
        "detections": detections,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def _get_or_create_user(db: Session, username: str) -> User:
    user = db.query(User).filter_by(username=username).first()
    if not user:
        user = User(username=username, role="operator")
        db.add(user)
        db.flush()
    return user


@app.post("/api/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter_by(username=payload.username.strip()).first()
    if not user or not _verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Wrong username or password.")
    return {
        "username": user.username,
        "role": user.role,
        "db_backend": db_backend,
    }


@app.post("/api/auth/register")
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    uname = payload.username.strip()
    if len(uname) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters.")
    if db.query(User).filter_by(username=uname).first():
        raise HTTPException(status_code=409, detail="Username already exists.")

    user = User(username=uname, password_hash=_hash_password(payload.password), role="user")
    db.add(user)
    db.commit()
    db.refresh(user)
    return {
        "username": user.username,
        "role": user.role,
        "db_backend": db_backend,
    }


@app.get("/api/scores")
def list_scores(
    limit: int = 10,
    username: Optional[str] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(TrainingScore, User.username).join(User, User.id == TrainingScore.user_id)
    if role != "admin" and username:
        query = query.filter(User.username == username)
    rows = query.order_by(TrainingScore.id.desc()).limit(limit).all()
    return {
        "db_backend": db_backend,
        "scores": [
            {
                "id": score.id,
                "username": uname,
                "mission_score": score.mission_score,
                "jammer_hits": score.jammer_hits,
                "laser_hits": score.laser_hits,
                "missed_drones": score.missed_drones,
                "avg_reaction_ms": score.avg_reaction_ms,
                "quiz_accuracy": score.quiz_accuracy,
                "outcome": score.outcome,
                "created_at": score.created_at.isoformat() if score.created_at else None,
            }
            for score, uname in rows
        ],
    }


@app.post("/api/scores")
def save_score(payload: ScoreCreate, db: Session = Depends(get_db)):
    user = _get_or_create_user(db, payload.username)
    entry = TrainingScore(
        user_id=user.id,
        mission_score=payload.mission_score,
        jammer_hits=payload.jammer_hits,
        laser_hits=payload.laser_hits,
        missed_drones=payload.missed_drones,
        avg_reaction_ms=payload.avg_reaction_ms,
        quiz_accuracy=payload.quiz_accuracy,
        outcome=payload.outcome,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"status": "saved", "id": entry.id, "db_backend": db_backend}


@app.get("/api/reports")
def list_reports(
    limit: int = 10,
    username: Optional[str] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(MissionReport, User.username).join(User, User.id == MissionReport.user_id)
    if role != "admin" and username:
        query = query.filter(User.username == username)
    rows = query.order_by(MissionReport.id.desc()).limit(limit).all()
    return {
        "db_backend": db_backend,
        "reports": [
            {
                "id": rep.id,
                "username": uname,
                "scenario": rep.scenario,
                "total_drones": rep.total_drones,
                "high_risk_alerts": rep.high_risk_alerts,
                "summary": rep.summary,
                "created_at": rep.created_at.isoformat() if rep.created_at else None,
            }
            for rep, uname in rows
        ],
    }


@app.post("/api/reports")
def create_report(payload: ReportCreate, db: Session = Depends(get_db)):
    user = _get_or_create_user(db, payload.username)
    report = MissionReport(
        user_id=user.id,
        scenario=payload.scenario,
        total_drones=payload.total_drones,
        high_risk_alerts=payload.high_risk_alerts,
        summary=payload.summary,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {"status": "saved", "id": report.id, "db_backend": db_backend}
