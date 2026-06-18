-- Phase F: push notifications. Safe to run once on an existing DB.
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

CREATE TABLE IF NOT EXISTS notification_log (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  baby_id       INT          NOT NULL,
  kind          ENUM('nap','night') NOT NULL,
  is_lead       TINYINT      NOT NULL,
  predicted_for DATETIME     NOT NULL,
  sent_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_ping (baby_id, kind, is_lead, predicted_for),
  FOREIGN KEY (baby_id) REFERENCES babies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
