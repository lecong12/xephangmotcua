CREATE TABLE IF NOT EXISTS queue_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_number INTEGER NOT NULL
);
INSERT OR IGNORE INTO queue_meta (id, next_number) VALUES (1, 1);

CREATE TABLE IF NOT EXISTS tickets (
  number INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  service TEXT NOT NULL,
  counter INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'calling', 'done', 'skipped')),
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tickets_counter_status_number ON tickets(counter, status, number);
