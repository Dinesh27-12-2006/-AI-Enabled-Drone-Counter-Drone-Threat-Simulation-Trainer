CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(64) UNIQUE NOT NULL,
    password_hash VARCHAR(256),
    role VARCHAR(32) NOT NULL DEFAULT 'user',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS training_scores (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    mission_score INTEGER NOT NULL DEFAULT 0,
    jammer_hits INTEGER NOT NULL DEFAULT 0,
    laser_hits INTEGER NOT NULL DEFAULT 0,
    missed_drones INTEGER NOT NULL DEFAULT 0,
    avg_reaction_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
    quiz_accuracy DOUBLE PRECISION NOT NULL DEFAULT 0,
    outcome VARCHAR(32) NOT NULL DEFAULT 'Completed',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS mission_reports (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    scenario VARCHAR(64) NOT NULL,
    total_drones INTEGER NOT NULL DEFAULT 0,
    high_risk_alerts INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO users (username, role)
VALUES
    ('admin', 'admin'),
    ('user', 'user'),
    ('operator_01', 'user')
ON CONFLICT (username) DO NOTHING;

INSERT INTO training_scores (user_id, mission_score, jammer_hits, laser_hits, missed_drones, avg_reaction_ms, quiz_accuracy, outcome)
SELECT id, 145, 4, 7, 1, 820.5, 90.0, 'Base Defended'
FROM users WHERE username = 'operator_01'
ON CONFLICT DO NOTHING;
