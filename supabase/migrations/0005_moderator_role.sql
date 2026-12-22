-- New names used by 0006_moderation.sql. Postgres only lets them be used after this file
-- is saved, so run the two files separately.
alter type user_role add value if not exists 'moderator';
alter type story_status add value if not exists 'changes_requested';
