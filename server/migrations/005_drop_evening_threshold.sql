-- Retire the separate evening threshold. The nap/night boundary is now the
-- baby's earliest target bedtime (settings.targetBedtimeEarliest), plus a
-- "runs past local midnight -> night" rule — all decided in the Node layer.
-- Run once on an existing DB.
ALTER TABLE babies DROP COLUMN evening_threshold_hour;
