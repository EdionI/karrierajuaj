ALTER TABLE OPENING
    ADD COLUMN location VARCHAR(255) NULL,
    ADD COLUMN contract_type VARCHAR(20) NULL,
    ADD COLUMN work_mode VARCHAR(10) NULL;

CREATE TABLE SAVED_SEARCH (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    query_text VARCHAR(100) NOT NULL,
    category VARCHAR(100) NOT NULL,
    location VARCHAR(255) NOT NULL,
    contract_type VARCHAR(20) NOT NULL,
    work_mode VARCHAR(10) NOT NULL,
    UNIQUE (user_id, query_text, category, location, contract_type, work_mode),
    FOREIGN KEY (user_id) REFERENCES `USER` (id) ON DELETE CASCADE
);

CREATE TABLE OPENING_ALERT (
    user_id INT NOT NULL,
    opening_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at TIMESTAMP NULL,
    PRIMARY KEY (user_id, opening_id),
    FOREIGN KEY (user_id) REFERENCES `USER` (id) ON DELETE CASCADE,
    FOREIGN KEY (opening_id) REFERENCES OPENING (id) ON DELETE CASCADE
);
