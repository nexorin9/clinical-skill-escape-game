import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import path from 'path';
import fs from 'fs';

// Type definitions
export interface Case {
  id: string;
  title: string;
  category: string;
  difficulty: 'easy' | 'normal' | 'hard';
  description: string;
  nodes: DecisionTreeNode[];
  createdAt: string;
  updatedAt: string;
}

export interface DecisionTreeNode {
  id: string;
  description: string;
  options: DecisionOption[];
  timeLimit: number;
  score: number;
  nextNodes: string[];
  isEndNode: boolean;
  narrative?: string;
}

export interface DecisionOption {
  id: string;
  text: string;
  isCorrect: boolean;
  scoreModifier: number;
  feedback: string;
  nextNodeId?: string;
}

export interface GameSession {
  id: string;
  playerId: string;
  caseId: string;
  status: 'waiting' | 'playing' | 'paused' | 'completed' | 'abandoned';
  currentNodeId: string;
  score: number;
  startTime: string;
  endTime?: string;
  difficulty: 'easy' | 'normal' | 'hard';
  checkpoint?: string;
  createdAt: string;
}

export interface GameEvent {
  id: string;
  sessionId: string;
  nodeId: string;
  eventType: 'node_entered' | 'decision_made' | 'time_up' | 'hint_used' | 'item_used' | 'narrative_shown';
  eventData: string;
  timestamp: string;
  sequence: number;
}

export interface PlayerScore {
  id: string;
  playerId: string;
  sessionId: string;
  caseId: string;
  totalScore: number;
  timeSpent: number;
  correctDecisions: number;
  totalDecisions: number;
  grade: string;
  timeBonus: number;
  accuracyBonus: number;
  hintsUsed: number;
  createdAt: string;
}

export interface DecisionTree {
  nodes: Map<string, DecisionTreeNode>;
  rootNodeId: string;
}

let db: SqlJsDatabase | null = null;
let dbPath: string = '';

export async function initDatabase(dbFilePath?: string): Promise<SqlJsDatabase> {
  const SQL = await initSqlJs();

  dbPath = dbFilePath || path.join(process.cwd(), 'data', 'game.db');

  // Ensure data directory exists
  const dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // Load existing database or create new one
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  createTables(db);
  saveDatabase();

  return db;
}

function createTables(database: SqlJsDatabase): void {
  database.run(`
    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      description TEXT,
      nodes TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS game_sessions (
      id TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      current_node_id TEXT,
      score REAL DEFAULT 0,
      start_time TEXT,
      end_time TEXT,
      difficulty TEXT DEFAULT 'normal',
      checkpoint TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS game_events (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_data TEXT,
      timestamp TEXT DEFAULT CURRENT_TIMESTAMP,
      sequence INTEGER NOT NULL
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS player_scores (
      id TEXT PRIMARY KEY,
      player_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      total_score REAL NOT NULL,
      time_spent INTEGER NOT NULL,
      correct_decisions INTEGER NOT NULL,
      total_decisions INTEGER NOT NULL,
      grade TEXT NOT NULL,
      time_bonus REAL DEFAULT 0,
      accuracy_bonus REAL DEFAULT 0,
      hints_used INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  database.run(`
    CREATE TABLE IF NOT EXISTS case_decision_tree (
      case_id TEXT PRIMARY KEY,
      tree_data TEXT NOT NULL,
      version INTEGER DEFAULT 1
    )
  `);

  // Create indexes
  database.run(`CREATE INDEX IF NOT EXISTS idx_game_sessions_player ON game_sessions(player_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_game_sessions_case ON game_sessions(case_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_game_events_session ON game_events(session_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_player_scores_player ON player_scores(player_id)`);
  database.run(`CREATE INDEX IF NOT EXISTS idx_player_scores_case ON player_scores(case_id)`);
}

export function saveDatabase(): void {
  if (db && dbPath) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

export function getDatabase(): SqlJsDatabase | null {
  return db;
}

export function closeDatabase(): void {
  if (db) {
    saveDatabase();
    db.close();
    db = null;
  }
}

// Helper functions for common operations
export function runQuery(sql: string, params: any[] = []): void {
  if (db) {
    db.run(sql, params);
    saveDatabase();
  }
}

export function getOne<T>(sql: string, params: any[] = []): T | undefined {
  if (!db) return undefined;
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row as T;
  }
  stmt.free();
  return undefined;
}

export function getAll<T>(sql: string, params: any[] = []): T[] {
  if (!db) return [];
  const results: T[] = [];
  const stmt = db.prepare(sql);
  stmt.bind(params);
  while (stmt.step()) {
    results.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return results;
}