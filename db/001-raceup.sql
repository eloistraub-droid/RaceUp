CREATE TABLE quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  theme text NOT NULL CHECK (theme IN ('orbit', 'lagoon', 'ember')),
  speed_scoring boolean NOT NULL DEFAULT false,
  draft boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quizzes_owner_updated ON quizzes (owner_id, updated_at DESC);

-- Each question stores its ordered choices and answer key together. Publishing a
-- game snapshots the slides so subsequent edits never change past results.
CREATE TABLE questions (
  quiz_id uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  slide jsonb NOT NULL,
  PRIMARY KEY (quiz_id, id),
  UNIQUE (quiz_id, position)
);

CREATE TABLE game_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  quiz_id uuid REFERENCES quizzes(id) ON DELETE SET NULL,
  code text UNIQUE CHECK (code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$'),
  title text NOT NULL,
  theme text NOT NULL CHECK (theme IN ('orbit', 'lagoon', 'ember')),
  speed_scoring boolean NOT NULL,
  slides jsonb NOT NULL,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  phase text NOT NULL DEFAULT 'lobby' CHECK (phase IN ('lobby','question','paused','reveal','leaderboard','finished')),
  started_at timestamptz,
  deadline timestamptz,
  remaining_ms integer,
  elapsed_ms integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  CHECK ((phase = 'finished') = (ended_at IS NOT NULL)),
  CHECK ((phase = 'finished') = (code IS NULL))
);
CREATE INDEX game_sessions_owner_created ON game_sessions (owner_id, created_at DESC);

CREATE TABLE participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  nickname text NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 24),
  token_hash text NOT NULL UNIQUE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, id)
);
CREATE UNIQUE INDEX participants_active_nickname ON participants (game_id, lower(nickname)) WHERE removed_at IS NULL;

CREATE TABLE responses (
  game_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  question_id uuid NOT NULL,
  answer jsonb NOT NULL,
  correct boolean,
  points integer NOT NULL CHECK (points >= 0),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, participant_id, question_id),
  FOREIGN KEY (game_id, participant_id) REFERENCES participants(game_id, id) ON DELETE CASCADE
);
CREATE INDEX responses_question ON responses (game_id, question_id);

-- Persistent per-participant results and rankings are derived from stored
-- responses, so there is one authoritative source for each awarded score.
CREATE TABLE request_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count > 0)
);
CREATE INDEX request_limits_window ON request_limits (window_start);

-- RaceUp uses a server-only role and ownership-scoped queries as its access
-- layer. Keep default/no-role access explicit. Enable no public table grants.
REVOKE ALL ON quizzes, questions, game_sessions, participants, responses, request_limits FROM PUBLIC;
