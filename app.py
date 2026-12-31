"""AI-Enabled Drone & Counter-Drone Threat Simulation Trainer (software-only, mini project)."""
import sqlite3, csv, io, os
from datetime import datetime
from functools import wraps
import numpy as np
from flask import Flask, g, render_template, request, redirect, session, jsonify, Response
from werkzeug.security import generate_password_hash, check_password_hash
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "change-this-secret")
DB = os.environ.get("DB_PATH", "trainer.db")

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
    for u, p, r in [("admin", "admin123", "admin"), ("user", "user123", "user")]:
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
        return f(*a, **k) if "user" in session else redirect("/login")
    return w

@app.route("/login", methods=["GET", "POST"])
def login():
    err = None
    if request.method == "POST":
        uname = request.form["username"].strip()
        u = db().execute("SELECT * FROM users WHERE username=?", (uname,)).fetchone()
        if u and check_password_hash(u["pw"], request.form["password"]):
            session["user"], session["role"] = u["username"], u["role"]
            return redirect("/")
        err = "Wrong username or password."
    return render_template("login.html", err=err)

@app.route("/register", methods=["GET", "POST"])
def register():
    err = None
    if request.method == "POST":
        uname = request.form["username"].strip()
        pw = request.form["password"]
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
@app.route("/api/sim/start", methods=["POST"])
@login_required
def sim_start():
    c = db().execute("INSERT INTO simulations(user,scenario,started) VALUES(?,?,?)",
                     (session["user"], request.json["scenario"], datetime.now().isoformat(" ", "seconds")))
    db().commit()
    return jsonify(sim_id=c.lastrowid)

@app.route("/api/sim/stop", methods=["POST"])
@login_required
def sim_stop():
    j = request.json
    db().execute("UPDATE simulations SET ended=?, drones=? WHERE id=?",
                 (datetime.now().isoformat(" ", "seconds"), j["drones"], j["sim_id"]))
    db().commit()
    return jsonify(ok=True)

@app.route("/api/classify", methods=["POST"])
@login_required
def classify():
    j = request.json; out = []
    for d in j["drones"]:
        f = [[
            float(d.get("speed") or 0),
            float(d.get("alt") or 0),
            float(d.get("dist") or 0),
            float(d.get("closing") or 0),
            int(bool(d.get("restricted"))),
            int(bool(d.get("ident"))),
        ]]
        risk = float(model.predict_proba(f)[0][1]); cat = category(risk)
        if cat != "Normal":
            seen = db().execute("SELECT 1 FROM alerts WHERE sim_id=? AND drone=? AND category=?",
                                (j["sim_id"], d["id"], cat)).fetchone()
            if not seen:
                msg = f"{d['id']} classified as {cat} risk ({round(risk*100)}%)"
                db().execute("INSERT INTO alerts(sim_id,drone,category,risk,message,ts) VALUES(?,?,?,?,?,?)",
                             (j["sim_id"], d["id"], cat, risk, msg, datetime.now().isoformat(" ", "seconds")))
                db().commit()
        out.append({"id": d["id"], "risk": round(risk, 2), "score": round(risk * 100), "category": cat})
    return jsonify(out)

@app.route("/api/training", methods=["POST"])
@login_required
def train_answer():
    j = request.json; q = QUIZ[j["qid"]]; ok = int(j["choice"] == q["a"])
    db().execute("INSERT INTO training(user,qid,correct,ts) VALUES(?,?,?,?)",
                 (session["user"], j["qid"], ok, datetime.now().isoformat(" ", "seconds")))
    db().commit()
    return jsonify(correct=bool(ok), why=q["why"], answer=q["a"])

init_db()

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG", "1") == "1",
    )
