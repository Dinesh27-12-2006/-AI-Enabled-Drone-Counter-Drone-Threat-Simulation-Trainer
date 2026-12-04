# AI-Enabled Drone & Counter-Drone Threat Simulation Trainer

Software-only mini project. Real drone, weapon, jamming hardware edhuvum use panala. Ellame simulation.

## Run panra vidham
1. Python 3.9+ install pannunga.
2. Folder-kulla terminal open panni:
   pip install -r requirements.txt
   python app.py
3. Browser-la http://127.0.0.1:5000 open pannunga.
4. Login: admin / admin123 (ellaa data paakkalam) illa user / user123 (own data mattum).

## Modules (PPT slide 7-ku)
| Module | File | Enna pannum |
|---|---|---|
| 1. User Login | app.py (/login), login.html | Admin / User login, session |
| 2. Drone Simulation | simulation.html, static/sim.js | Map-la drones move aagum, 3 scenarios, Start / Stop |
| 3. AI Threat Classification | app.py (RandomForest) | Speed, altitude, distance, closing, restricted zone, ID tag vechu risk score + Normal / Medium / High |
| 4. Alert Management | alerts.html, alerts table | Risk irundha alert, history, category filter |
| 5. Counter-Drone Training | training.html | 5 decision scenarios, safe response select, feedback |
| 6. Report Generation | report.html, /report.csv | Total simulations, alerts, charts, training score, print / CSV |

## Architecture (PPT slide 6)
Browser (HTML + CSS + JavaScript, Chart.js) -> Flask backend (Python) -> AI model (scikit-learn) -> SQLite database (trainer.db)

## Important points (viva-ku)
- AI model synthetic (generated) data-la train aagudhu, so accuracy real-world value illa. Idhu training simulation-ku mattum.
- Same drone, same category-ku oru alert mattum save aagum (duplicate alerts varadhu).
- Future enhancement: real sensor data, more scenarios, deep learning detection, live map, multi-user ranking.
