3. Open in browser: http://127.0.0.1:5000
4. Login: admin / admin123 (can view all data) or user / user123 (can view only own data).

## Modules (For PPT Slide 7)
| Module | File | What It Does |
|---|---|---|
| 1. User Login | app.py (/login), login.html | Admin / User login, session management |
| 2. Drone Simulation | simulation.html, static/sim.js | Drones move on map, 3 scenarios, Start / Stop |
| 3. AI Threat Classification | app.py (RandomForest) | Uses speed, altitude, distance, closing speed, restricted zone, ID tag to calculate risk score + Normal / Medium / High |
| 4. Alert Management | alerts.html, alerts table | Generates alert when risk is found, history, category filter |
| 5. Counter-Drone Training | training.html | 5 decision scenarios, select safe response, get feedback |
| 6. Report Generation | report.html, /report.csv | Total simulations, alerts, charts, training score, print / CSV |

## Architecture (For PPT Slide 6)
Browser (HTML + CSS + JavaScript, Chart.js) -> Flask backend (Python) -> AI model (scikit-learn) -> SQLite database (trainer.db)

## Important Points (For Viva)
- AI model is trained on synthetic (generated) data, so accuracy is not a real-world value. This is only for training simulation.
- For the same drone and same category, only one alert is saved (no duplicate alerts).
- Future enhancement: real sensor data, more scenarios, deep learning detection, live map, multi-user ranking.

## Developed By
Dinesh27-12-2006
Mini Project - Team AEGIS
