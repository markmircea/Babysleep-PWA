-- Phase A: adaptive SweetSpot settings.
-- Safe to run once on an existing DB created from the original schema.
ALTER TABLE babies ADD COLUMN settings JSON NULL AFTER ww_overrides;
