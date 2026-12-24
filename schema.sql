CREATE TABLE trips (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE people (
  id      TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  name    TEXT NOT NULL,
  upi_id  TEXT
);

CREATE TABLE expenses (
  id           TEXT PRIMARY KEY, -- made by the client, so a retried save can't add it twice
  trip_id      TEXT NOT NULL REFERENCES trips(id),
  payer_id     TEXT NOT NULL REFERENCES people(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note         TEXT NOT NULL,
  shared_by    TEXT NOT NULL -- JSON array of people ids
);

CREATE TABLE payments (
  id           TEXT PRIMARY KEY,
  trip_id      TEXT NOT NULL REFERENCES trips(id),
  from_id      TEXT NOT NULL REFERENCES people(id),
  to_id        TEXT NOT NULL REFERENCES people(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)
);

CREATE INDEX people_trip ON people(trip_id);
CREATE INDEX expenses_trip ON expenses(trip_id);
CREATE INDEX payments_trip ON payments(trip_id);
