ALTER TABLE game_sessions ADD COLUMN advance_at timestamptz
  CHECK (advance_at IS NULL OR phase = 'reveal');
