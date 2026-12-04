-- A reminder the user writes for their own password. Plain text, so it must never contain
-- the password itself (the service refuses one that does). It is sent only to its owner,
-- signed in. NULL means none was given.
ALTER TABLE users
  ADD COLUMN password_hint text CHECK (char_length(password_hint) <= 100);
