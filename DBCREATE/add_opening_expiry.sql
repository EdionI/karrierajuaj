ALTER TABLE OPENING
    ADD COLUMN expires_at DATETIME NULL AFTER is_active,
    ADD COLUMN expiry_checked_at TIMESTAMP NULL AFTER expires_at,
    ADD INDEX opening_expiry (is_active, expires_at);
