"""AI-Enabled Drone & Counter-Drone Threat Simulation Trainer (software-only, mini project)."""
import sqlite3, csv, io, os, math, secrets
from datetime import datetime
from functools import wraps
import numpy as np
from flask import Flask, g, render_template, request, redirect, session, jsonify, Response
from werkzeug.security import generate_password_hash, check_password_hash
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
DB = os.environ.get("DB_PATH", "trainer.db")
DEMO_ENABLED = os.environ.get("ENABLE_DEMO_USERS", "0") == "1"

# ---------- Database ----------
def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(_):
    d = g.pop("db", None)
    if d:
        d.close()

def init_db():
    c = sqlite3.connect(DB)
    c.executescript("""
    CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY, pw TEXT, role TEXT);
    CREATE TABLE IF NOT EXISTS simulations(id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, scenario TEXT,
        started TEXT, ended TEXT, drones INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, sim_id INTEGER, drone TEXT,
        category TEXT, risk REAL, message TEXT, ts TEXT);
    CREATE TABLE IF NOT EXISTS training(id INTEGER PRIMARY KEY AUTOINCREMENT, user TEXT, qid INTEGER,
        correct INTEGER, ts TEXT);
    """)
    seed_accounts = []
    admin_pw = os.environ.get("ADMIN_PASSWORD")
    demo_user_pw = os.environ.get("DEMO_USER_PASSWORD")
    if admin_pw:
        seed_accounts.append(("admin", admin_pw, "admin"))
    if demo_user_pw:
        seed_accounts.append(("user", demo_user_pw, "user"))
    if os.environ.get("ENABLE_DEMO_USERS", "0") == "1":
        if not admin_pw:
            seed_accounts.append(("admin", "admin123", "admin"))
        if not demo_user_pw:
            seed_accounts.append(("user", "user123", "user"))
    for u, p, r in seed_accounts:
        c.execute("INSERT OR IGNORE INTO users VALUES(?,?,?)", (u, generate_password_hash(p), r))
    c.commit(); c.close()

# ---------- AI model (synthetic data) ----------
# features: speed (m/s), altitude (m), distance to site (m), closing (0-1), in restricted zone, has ID
def make_data(n=2000):
    rng = np.random.default_rng(1)
    X, y = [], []
    for _ in range(n):
        risky = rng.random() < 0.4
        if risky:
            f = [rng.normal(55, 18), rng.normal(90, 40), rng.uniform(0, 140), rng.uniform(.4, 1),
                 rng.random() < .7, rng.random() < .15]
        else:
            f = [rng.normal(30, 12), rng.normal(70, 30), rng.uniform(100, 320), rng.uniform(0, .6),
                 rng.random() < .05, rng.random() < .85]
        X.append([max(f[0], 0), max(f[1], 0), f[2], f[3], int(f[4]), int(f[5])]); y.append(int(risky))
    return np.array(X), np.array(y)

X, y = make_data()
Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=.2, random_state=1)
model = RandomForestClassifier(80, random_state=1).fit(Xtr, ytr)
MODEL_ACC = round(model.score(Xte, yte) * 100, 1)

def category(risk):
    score_pct = round(risk * 100)
    return "High" if score_pct >= 70 else "Medium" if score_pct >= 40 else "Normal"

# ---------- Training scenarios ----------
QUIZ = [
 {"q": "An unidentified drone is detected 250 m from the site and is not entering the restricted zone. Best first step?",
  "o": ["Neutralize it immediately", "Keep monitoring and verify its identity", "Ignore it completely", "Shut down the system"],
  "a": 1, "why": "Verify and monitor first. Escalate only if the risk increases."},
 {"q": "A drone with no ID enters the restricted zone at high speed. What should the operator do?",
  "o": ["Raise a high-priority alert and notify the supervisor", "Wait for 10 minutes", "Delete the alert", "Mark it as normal"],
  "a": 0, "why": "High-risk activity needs an immediate alert and supervisor notification."},
 {"q": "The AI shows a Medium risk score for a registered drone passing far from the site. Correct action?",
  "o": ["Treat it as an attack", "Log it and keep tracking", "Switch off all sensors", "Close the dashboard"],
  "a": 1, "why": "Medium risk means watch and log, not escalate."},
 {"q": "After an incident, what must the operator do?",
  "o": ["Nothing, the alert is enough", "Record the event and review the response in the report", "Erase all logs", "Restart the computer"],
  "a": 1, "why": "Logging and review improve future decisions and training."},
 {"q": "Several drones appear together from one direction. What is the safest response?",
  "o": ["Check each track's risk score and prioritize the highest", "Pick one at random", "Ignore the group", "Wait until they leave"],
  "a": 0, "why": "Prioritize by risk score so attention goes to the biggest threat first."},
]

# ---------- Auth ----------
def login_required(f):
    @wraps(f)
    def w(*a, **k):
        if "user" not in session:
            if request.path.startswith("/api/"):
                return jsonify(error="Authentication required."), 401
            return redirect("/login")
        return f(*a, **k)
    return w

@app.route("/login", methods=["GET", "POST"])
def login():
    err = None
    if request.method == "POST":
        uname = request.form.get("username", "").strip()
        pw = request.form.get("password", "")
        u = db().execute("SELECT * FROM users WHERE username=?", (uname,)).fetchone()
        if u and check_password_hash(u["pw"], pw):
            session["user"], session["role"] = u["username"], u["role"]
            return redirect("/")
        err = "Wrong username or password."
    return render_template("login.html", err=err, demo_enabled=DEMO_ENABLED)

@app.route("/register", methods=["GET", "POST"])
def register():
    err = None
    if request.method == "POST":
        uname = request.form.get("username", "").strip()
        pw = request.form.get("password", "")
        confirm = request.form.get("confirm", "")
        if len(uname) < 3:
            err = "Username must be at least 3 characters."
        elif len(pw) < 4:
            err = "Password must be at least 4 characters."
        elif pw != confirm:
            err = "Passwords do not match."
        elif db().execute("SELECT 1 FROM users WHERE username=?", (uname,)).fetchone():
            err = "Username already exists."
        else:
            db().execute("INSERT INTO users VALUES(?,?,?)", (uname, generate_password_hash(pw), "user"))
            db().commit()
            session["user"], session["role"] = uname, "user"
            return redirect("/")
    return render_template("register.html", err=err)

@app.route("/logout")
def logout():
    session.clear(); return redirect("/login")

# ---------- Data helpers ----------
def scope():
    return ("", ()) if session["role"] == "admin" else ("WHERE s.user=?", (session["user"],))

def stats():
    w, p = scope()
    d = db()
    sims, drones = d.execute(f"SELECT COUNT(*), COALESCE(SUM(drones),0) FROM simulations s {w}", p).fetchone()
    cats = {r["category"]: r["n"] for r in d.execute(
        f"SELECT a.category, COUNT(*) n FROM alerts a JOIN simulations s ON s.id=a.sim_id {w} GROUP BY a.category", p)}
    alerted_drones = d.execute(
        f"SELECT COUNT(DISTINCT a.sim_id || ':' || a.drone) FROM alerts a JOIN simulations s ON s.id=a.sim_id {w}", p).fetchone()[0]
    tw = w.replace("s.user", "user")
    t = d.execute(f"SELECT COUNT(*) n, COALESCE(SUM(correct),0) c FROM training {tw}", p).fetchone()
    normal = max(drones - alerted_drones, 0)
    return dict(sims=sims, drones=drones, high=cats.get("High", 0), medium=cats.get("Medium", 0),
                normal=normal, alerts=sum(cats.values()), attempts=t["n"], correct=t["c"],
                acc=round(100 * t["c"] / t["n"]) if t["n"] else 0, model_acc=MODEL_ACC)

def alert_rows(limit=200):
    w, p = scope()
    return db().execute(f"""SELECT a.*, s.user, s.scenario FROM alerts a JOIN simulations s ON s.id=a.sim_id
                            {w} ORDER BY a.id DESC LIMIT {limit}""", p).fetchall()

# ---------- Pages ----------
@app.route("/")
@login_required
def dashboard():
    return render_template("dashboard.html", s=stats(), alerts=alert_rows(6))

@app.route("/simulation")
@login_required
def simulation():
    return render_template("simulation.html")

@app.route("/alerts")
@login_required
def alerts():
    return render_template("alerts.html", alerts=alert_rows())

@app.route("/training")
@login_required
def training():
    return render_template("training.html", quiz=QUIZ)

@app.route("/report")
@login_required
def report():
    return render_template("report.html", s=stats())

@app.route("/report.csv")
@login_required
def report_csv():
    out = io.StringIO(); w = csv.writer(out)
    w.writerow(["time", "user", "scenario", "drone", "category", "risk_%", "message"])
    for a in alert_rows(10000):
        w.writerow([a["ts"], a["user"], a["scenario"], a["drone"], a["category"], round(a["risk"] * 100), a["message"]])
    return Response(out.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=alert_report.csv"})

# ---------- APIs ----------
def _json_body():
    """Parse and validate a JSON object request body."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, (jsonify(error="Request body must be a JSON object."), 400)
    return data, None

def _int_in_range(val, field, min_val, max_val=None):
    """Validate an integer value within optional bounds."""
    if isinstance(val, bool) or not isinstance(val, int):
        return None, (jsonify(error=f"'{field}' must be an integer."), 400)
    if val < min_val or (max_val is not None and val > max_val):
        return None, (jsonify(error=f"'{field}' is out of range."), 400)
    return val, None

def _finite_float(val, field, min_val=0.0, max_val=None):
    """Validate a finite numeric value within optional bounds."""
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        return None, (jsonify(error=f"'{field}' must be a number."), 400)
    num = float(val)
    if not math.isfinite(num) or num < min_val or (max_val is not None and num > max_val):
        return None, (jsonify(error=f"'{field}' is invalid or out of range."), 400)
    return num, None

def _owned_sim(sim_id):
    """Verify simulation exists and belongs to the current user (or admin)."""
    sid, err = _int_in_range(sim_id, "sim_id", 1)
    if err:
        return None, err
    row = db().execute("SELECT id, user FROM simulations WHERE id=?", (sid,)).fetchone()
    if not row:
        return None, (jsonify(error="Simulation not found."), 404)
    if session.get("role") != "admin" and row["user"] != session.get("user"):
        return None, (jsonify(error="Forbidden: simulation belongs to another user."), 403)
    return row, None

@app.route("/api/sim/start", methods=["POST"])
@login_required
def sim_start():
    j, err = _json_body()
    if err:
        return err
    scenario = j.get("scenario")
    if not isinstance(scenario, str) or not scenario.strip() or len(scenario.strip()) > 64:
        return jsonify(error="'scenario' must be a non-empty string."), 400
    c = db().execute("INSERT INTO simulations(user,scenario,started) VALUES(?,?,?)",
                     (session["user"], scenario.strip(), datetime.now().isoformat(" ", "seconds")))
    db().commit()
    return jsonify(sim_id=c.lastrowid)

@app.route("/api/sim/stop", methods=["POST"])
@login_required
def sim_stop():
    j, err = _json_body()
    if err:
        return err
    sim, err = _owned_sim(j.get("sim_id"))
    if err:
        return err
    drones, err = _int_in_range(j.get("drones"), "drones", 0, 10000)
    if err:
        return err
    db().execute("UPDATE simulations SET ended=?, drones=? WHERE id=?",
                 (datetime.now().isoformat(" ", "seconds"), drones, sim["id"]))
    db().commit()
    return jsonify(ok=True)

@app.route("/api/classify", methods=["POST"])
@login_required
def classify():
    j, err = _json_body()
    if err:
        return err
    sim, err = _owned_sim(j.get("sim_id"))
    if err:
        return err
    drones = j.get("drones")
    if not isinstance(drones, list) or len(drones) == 0 or len(drones) > 100:
        return jsonify(error="'drones' must be a non-empty list (max 100)."), 400

    parsed_rows = []
    for d in drones:
        if not isinstance(d, dict):
            return jsonify(error="Each drone entry must be a JSON object."), 400
        did = d.get("id")
        if not isinstance(did, str) or not did.strip() or len(did.strip()) > 32:
            return jsonify(error="Each drone must have a valid string 'id'."), 400
        speed, err = _finite_float(d.get("speed"), "speed", 0.0)
        if err:
            return err
        alt, err = _finite_float(d.get("alt"), "alt", 0.0)
        if err:
            return err
        dist, err = _finite_float(d.get("dist"), "dist", 0.0)
        if err:
            return err
        closing, err = _finite_float(d.get("closing"), "closing", 0.0, 1.0)
        if err:
            return err
        parsed_rows.append((did.strip(), [speed, alt, dist, closing, int(bool(d.get("restricted"))), int(bool(d.get("ident")))]))

    out = []
    for did, features in parsed_rows:
        risk = float(model.predict_proba([features])[0][1]); cat = category(risk)
        if cat != "Normal":
            seen = db().execute("SELECT 1 FROM alerts WHERE sim_id=? AND drone=? AND category=?",
                                (sim["id"], did, cat)).fetchone()
            if not seen:
                msg = f"{did} classified as {cat} risk ({round(risk*100)}%)"
                db().execute("INSERT INTO alerts(sim_id,drone,category,risk,message,ts) VALUES(?,?,?,?,?,?)",
                             (sim["id"], did, cat, risk, msg, datetime.now().isoformat(" ", "seconds")))
                db().commit()
        out.append({"id": did, "risk": round(risk, 2), "score": round(risk * 100), "category": cat})
    return jsonify(out)

@app.route("/api/training", methods=["POST"])
@login_required
def train_answer():
    j, err = _json_body()
    if err:
        return err
    qid, err = _int_in_range(j.get("qid"), "qid", 0, len(QUIZ) - 1)
    if err:
        return err
    q = QUIZ[qid]
    choice, err = _int_in_range(j.get("choice"), "choice", 0, len(q["o"]) - 1)
    if err:
        return err
    ok = int(choice == q["a"])
    db().execute("INSERT INTO training(user,qid,correct,ts) VALUES(?,?,?,?)",
                 (session["user"], qid, ok, datetime.now().isoformat(" ", "seconds")))
    db().commit()
    return jsonify(correct=bool(ok), why=q["why"], answer=q["a"])

init_db()

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG", "0") == "1",
    )
