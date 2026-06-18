-- BabySleep schema (MySQL 8 / MariaDB 10.4+)
-- All app-managed datetimes are stored as UTC. The Node layer converts to/from
-- ISO-8601 (Z) and the baby's IANA timezone. created_at/updated_at are audit-only.

CREATE TABLE IF NOT EXISTS families (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(100) NOT NULL DEFAULT 'Family',
  family_code  VARCHAR(16)  NOT NULL UNIQUE,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS babies (
  id                     INT AUTO_INCREMENT PRIMARY KEY,
  family_id              INT          NOT NULL,
  name                   VARCHAR(100) NOT NULL,
  dob                    DATE         NOT NULL,
  timezone               VARCHAR(64)  NOT NULL DEFAULT 'UTC',
  nap_mode               ENUM('2','3') NOT NULL DEFAULT '3',
  ww_overrides           JSON         NULL,
  settings               JSON         NULL,   -- adaptive SweetSpot tunables (BabySettings)
  evening_threshold_hour TINYINT      NOT NULL DEFAULT 18,
  created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sleep_sessions (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  baby_id       INT          NOT NULL,
  start_time    DATETIME     NOT NULL,
  end_time      DATETIME     NULL,
  type          ENUM('nap','night') NOT NULL DEFAULT 'nap',
  source_device VARCHAR(64)  NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_baby_start (baby_id, start_time),
  FOREIGN KEY (baby_id) REFERENCES babies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS devices (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  family_id  INT          NOT NULL,
  label      VARCHAR(100) NULL,
  token      VARCHAR(64)  NOT NULL UNIQUE,
  last_seen  DATETIME     NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  family_id    INT          NOT NULL,
  baby_id      INT          NOT NULL,
  endpoint     VARCHAR(512) NOT NULL UNIQUE,
  p256dh       VARCHAR(255) NOT NULL,
  auth         VARCHAR(255) NOT NULL,
  lead_minutes INT          NOT NULL DEFAULT 15,
  enabled      TINYINT      NOT NULL DEFAULT 1,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (baby_id) REFERENCES babies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per notification actually sent, so the scheduler never double-sends.
CREATE TABLE IF NOT EXISTS notification_log (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  baby_id       INT          NOT NULL,
  kind          ENUM('nap','night','vitamind') NOT NULL,
  is_lead       TINYINT      NOT NULL,           -- 1 = the "X min before" ping, 0 = the at-time ping
  predicted_for DATETIME     NOT NULL,           -- the SweetSpot instant this ping was for (UTC)
  sent_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_ping (baby_id, kind, is_lead, predicted_for),
  FOREIGN KEY (baby_id) REFERENCES babies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
