-- One row per report. The report itself is text (base64), because the server never needs to look inside.
CREATE TABLE reports (
  share      TEXT PRIMARY KEY,     -- the hard-to-guess part of the link
  id         TEXT NOT NULL UNIQUE, -- made by the viewer's browser, so that sending twice stores it once
  created_at INTEGER NOT NULL,
  size       INTEGER NOT NULL,     -- bytes, before base64
  body       TEXT NOT NULL
);
-- Answers "how much came in today?" and "what is newest?" without touching the reports themselves.
CREATE INDEX reports_by_time ON reports (created_at, size);

-- Codes for one-viewer mode.
CREATE TABLE codes (
  code       TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
