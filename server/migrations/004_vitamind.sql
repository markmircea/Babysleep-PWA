-- Daily Vitamin D (Vigantol) reminder: allow a new notification_log kind so the
-- reminder dedupes once per day. Safe to run once on an existing DB.
ALTER TABLE notification_log
  MODIFY kind ENUM('nap','night','vitamind') NOT NULL;
