-- PostgreSQL Database Schema for CrossTeam Clash Football Guessing Game

-- Enable unaccent extension for case-insensitive and accent-insensitive searches (Turkish characters mapping)
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Users Table
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    avatar_url VARCHAR(255) DEFAULT 'default_avatar.svg',
    mmr INTEGER DEFAULT 1000,
    league VARCHAR(100) DEFAULT 'Bronze V',
    wins INTEGER DEFAULT 0,
    losses INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    email VARCHAR(255),
    reset_token VARCHAR(255),
    reset_token_expires TIMESTAMPTZ,
    singleplayer_highscore INTEGER DEFAULT 0,
    puzzle_best_streak INTEGER DEFAULT 0,
    otp_code VARCHAR(10),
    otp_expires TIMESTAMPTZ,
    is_verified INTEGER DEFAULT 0,
    is_admin INTEGER DEFAULT 0,
    xp INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1
);

-- Players Table
CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    country VARCHAR(150),
    position VARCHAR(100),
    market_value BIGINT DEFAULT 0
);

-- Teams Table
CREATE TABLE IF NOT EXISTS teams (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    display_name VARCHAR(255),
    league VARCHAR(150)
);

-- Player Teams Junction Table (Many-to-Many relationship)
CREATE TABLE IF NOT EXISTS player_teams (
    player_id INTEGER,
    team_id INTEGER,
    PRIMARY KEY (player_id, team_id),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
);

-- Player Transfers Table
CREATE TABLE IF NOT EXISTS player_transfers (
    id SERIAL PRIMARY KEY,
    player_id INTEGER NOT NULL,
    from_team_name VARCHAR(255),
    to_team_name VARCHAR(255),
    transfer_date VARCHAR(50),
    season_name VARCHAR(50),
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

-- Daily Challenges Table
CREATE TABLE IF NOT EXISTS daily_challenges (
    date VARCHAR(20) PRIMARY KEY,
    team1_id INTEGER,
    team2_id INTEGER,
    player_id INTEGER,
    options_json TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team1_id) REFERENCES teams(id),
    FOREIGN KEY (team2_id) REFERENCES teams(id),
    FOREIGN KEY (player_id) REFERENCES players(id)
);

-- User Daily Attempts Table (prevents duplicate XP per day & syncs calendar across Web + Mobile)
CREATE TABLE IF NOT EXISTS user_daily_attempts (
    user_id INTEGER NOT NULL,
    date VARCHAR(20) NOT NULL,
    result VARCHAR(20) NOT NULL,
    selected_option_id INTEGER,
    seconds_spent INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Analytics Events Table
CREATE TABLE IF NOT EXISTS analytics_events (
    id SERIAL PRIMARY KEY,
    session_id VARCHAR(100) NOT NULL,
    user_id INTEGER,
    username VARCHAR(100),
    event_type VARCHAR(100) NOT NULL,
    event_data TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance on joins and queries
CREATE INDEX IF NOT EXISTS idx_player_teams_player ON player_teams(player_id);
CREATE INDEX IF NOT EXISTS idx_player_teams_team ON player_teams(team_id);
CREATE INDEX IF NOT EXISTS idx_player_transfers_player ON player_transfers(player_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at);
CREATE INDEX IF NOT EXISTS idx_user_daily_attempts_user ON user_daily_attempts(user_id);
