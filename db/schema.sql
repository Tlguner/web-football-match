-- PostgreSQL Database Schema for CrossTeam Clash (Multi-Sport Core)

-- Enable unaccent extension for case-insensitive and accent-insensitive searches (Turkish characters mapping)
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Users Table (shared account & XP across sports; legacy football stat columns retained for backwards-safe rollout)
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
    level INTEGER DEFAULT 1,
    apple_sub VARCHAR(255) UNIQUE
);

-- Per-Sport User Stats Table (authoritative MMR, league, wins, losses, highscores per sport)
CREATE TABLE IF NOT EXISTS user_sport_stats (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sport VARCHAR(20) NOT NULL,
    mmr INTEGER NOT NULL DEFAULT 1000,
    league VARCHAR(100) NOT NULL DEFAULT 'Bronze V',
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    singleplayer_highscore INTEGER NOT NULL DEFAULT 0,
    puzzle_best_streak INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, sport)
);

-- Players Table
CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    sport VARCHAR(20) NOT NULL DEFAULT 'football',
    external_id VARCHAR(50),
    name VARCHAR(255) NOT NULL,
    country VARCHAR(150),
    position VARCHAR(100),
    market_value BIGINT DEFAULT 0,
    popularity_score INTEGER
);

-- Teams Table
CREATE TABLE IF NOT EXISTS teams (
    id SERIAL PRIMARY KEY,
    sport VARCHAR(20) NOT NULL DEFAULT 'football',
    external_id VARCHAR(50),
    name VARCHAR(255) NOT NULL,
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

-- Daily Challenges Table (per sport & date)
CREATE TABLE IF NOT EXISTS daily_challenges (
    sport VARCHAR(20) NOT NULL DEFAULT 'football',
    date VARCHAR(20) NOT NULL,
    team1_id INTEGER,
    team2_id INTEGER,
    player_id INTEGER,
    options_json TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sport, date),
    FOREIGN KEY (team1_id) REFERENCES teams(id),
    FOREIGN KEY (team2_id) REFERENCES teams(id),
    FOREIGN KEY (player_id) REFERENCES players(id)
);

-- User Daily Attempts Table (prevents duplicate XP per day per sport & syncs calendar across Web + Mobile)
CREATE TABLE IF NOT EXISTS user_daily_attempts (
    user_id INTEGER NOT NULL,
    sport VARCHAR(20) NOT NULL DEFAULT 'football',
    date VARCHAR(20) NOT NULL,
    result VARCHAR(20) NOT NULL,
    selected_option_id INTEGER,
    seconds_spent INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, sport, date),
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

-- Uniqueness & performance indexes
CREATE UNIQUE INDEX IF NOT EXISTS uq_players_sport_name ON players(sport, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_sport_name   ON teams(sport, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_players_sport_ext  ON players(sport, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_teams_sport_ext    ON teams(sport, external_id)   WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_uss_sport_mmr ON user_sport_stats(sport, mmr DESC);
CREATE INDEX IF NOT EXISTS idx_uss_sport_highscore ON user_sport_stats(sport, singleplayer_highscore DESC);
CREATE INDEX IF NOT EXISTS idx_player_teams_player ON player_teams(player_id);
CREATE INDEX IF NOT EXISTS idx_player_teams_team ON player_teams(team_id);
CREATE INDEX IF NOT EXISTS idx_player_transfers_player ON player_transfers(player_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events(created_at);
CREATE INDEX IF NOT EXISTS idx_user_daily_attempts_user ON user_daily_attempts(user_id);
