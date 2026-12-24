export type ThreatLevel = "Normal" | "Medium" | "High";
export type WeaponType = "JAMMER" | "LASER";

export interface DroneLocation {
  x: number;
  y: number;
  z: number;
}

export interface Drone {
  id: string;
  kind: string;
  speed: number;
  hasId: boolean;
  location: DroneLocation;
  distanceToBase: number;
  threatLevel: ThreatLevel;
}

export interface SimulationState {
  running: boolean;
  scenario: string;
  gameOver: boolean;
  score: number;
  jammerHits: number;
  laserHits: number;
  missed: number;
  maxMisses: number;
  avgReactionMs: number;
  activeDrones: Drone[];
  backends: {
    mongo: string;
    redis: string;
  };
}

export interface AlertItem {
  id: string;
  droneId: string;
  severity: ThreatLevel;
  message: string;
  timestamp: string;
}

export interface TrainingScoreRecord {
  id: number;
  username: string;
  mission_score: number;
  jammer_hits: number;
  laser_hits: number;
  missed_drones: number;
  avg_reaction_ms: number;
  quiz_accuracy: number;
  outcome: string;
  created_at: string | null;
}

export interface BeamEffect {
  id: string;
  weapon: WeaponType;
  target: DroneLocation;
  createdAt: number;
}

export interface AuthUser {
  username: string;
  role: "admin" | "user";
}
