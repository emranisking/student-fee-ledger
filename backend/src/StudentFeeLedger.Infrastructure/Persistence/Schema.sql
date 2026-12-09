-- Money is BIGINT (whole taka). Timestamps are TIMESTAMPTZ (instants).

CREATE TABLE branches (
    id          uuid PRIMARY KEY,
    name        varchar(100) NOT NULL,
    code        integer NOT NULL UNIQUE CHECK (code BETWEEN 1 AND 999),
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX branches_name_key ON branches (lower(name));

CREATE TABLE branch_receipt_counters (
    branch_id    uuid PRIMARY KEY REFERENCES branches (id),
    last_number  integer NOT NULL DEFAULT 0 CHECK (last_number BETWEEN 0 AND 9999999)
);

CREATE TABLE programs (
    id           uuid PRIMARY KEY,
    name         varchar(200) NOT NULL,
    description  varchar(1000),
    created_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX programs_name_key ON programs (lower(name));

CREATE TABLE courses (
    id          uuid PRIMARY KEY,
    program_id  uuid NOT NULL REFERENCES programs (id),
    name        varchar(200) NOT NULL,
    fee         bigint NOT NULL CHECK (fee >= 0),
    position    integer NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (id, program_id)
);
CREATE INDEX courses_program_idx ON courses (program_id);

CREATE TABLE students (
    id                    uuid PRIMARY KEY,
    name                  varchar(200) NOT NULL,
    mobile                varchar(20) NOT NULL,
    program_id            uuid NOT NULL REFERENCES programs (id),
    enrollment_branch_id  uuid NOT NULL REFERENCES branches (id),
    discount_percent      numeric(5,2) NOT NULL CHECK (discount_percent BETWEEN 0 AND 100),
    total_fee             bigint NOT NULL CHECK (total_fee >= 0),
    total_discount        bigint NOT NULL CHECK (total_discount BETWEEN 0 AND total_fee),
    total_payable         bigint NOT NULL CHECK (total_payable = total_fee - total_discount),
    created_at            timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX students_branch_idx ON students (enrollment_branch_id);

-- Snapshot of what was agreed at enrollment. Later fee changes never touch this.
CREATE TABLE student_courses (
    student_id   uuid NOT NULL REFERENCES students (id),
    course_id    uuid NOT NULL REFERENCES courses (id),
    course_name  varchar(200) NOT NULL,
    fee          bigint NOT NULL CHECK (fee >= 0),
    discount     bigint NOT NULL CHECK (discount BETWEEN 0 AND fee),
    payable      bigint NOT NULL CHECK (payable = fee - discount),
    position     integer NOT NULL,
    PRIMARY KEY (student_id, course_id)
);

CREATE TABLE payments (
    id                uuid PRIMARY KEY,
    student_id        uuid NOT NULL REFERENCES students (id),
    branch_id         uuid NOT NULL REFERENCES branches (id),
    receipt_sequence  integer NOT NULL CHECK (receipt_sequence >= 1),
    receipt_number    char(10) NOT NULL CHECK (receipt_number ~ '^[0-9]{10}$'),
    amount            bigint NOT NULL CHECK (amount > 0),
    received_at       timestamptz NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
    idempotency_key   varchar(100),
    CONSTRAINT payments_receipt_number_key UNIQUE (receipt_number),
    CONSTRAINT payments_branch_sequence_key UNIQUE (branch_id, receipt_sequence),
    CONSTRAINT payments_idempotency_key UNIQUE (idempotency_key)
);
CREATE INDEX payments_student_idx ON payments (student_id);
CREATE INDEX payments_branch_received_idx ON payments (branch_id, received_at);

CREATE TABLE payment_reversals (
    id           uuid PRIMARY KEY,
    payment_id   uuid NOT NULL REFERENCES payments (id),
    reason       varchar(500) NOT NULL CHECK (length(btrim(reason)) > 0),
    reversed_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT payment_reversals_payment_key UNIQUE (payment_id)
);
CREATE INDEX payment_reversals_time_idx ON payment_reversals (reversed_at);

-- Financial history is append-only. The database enforces it, not just the application.
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% rows are permanent and cannot be changed or deleted', TG_TABLE_NAME;
END $$;

CREATE TRIGGER payments_immutable BEFORE UPDATE OR DELETE ON payments
    FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER payments_no_truncate BEFORE TRUNCATE ON payments
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER payment_reversals_immutable BEFORE UPDATE OR DELETE ON payment_reversals
    FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER payment_reversals_no_truncate BEFORE TRUNCATE ON payment_reversals
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
CREATE TRIGGER students_immutable BEFORE UPDATE OR DELETE ON students
    FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER student_courses_immutable BEFORE UPDATE OR DELETE ON student_courses
    FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- A receipt counter may only move forward by exactly one.
CREATE FUNCTION guard_receipt_counter() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR NEW.branch_id <> OLD.branch_id OR NEW.last_number <> OLD.last_number + 1 THEN
        RAISE EXCEPTION 'a receipt counter can only advance by one';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER receipt_counter_guard BEFORE UPDATE OR DELETE ON branch_receipt_counters
    FOR EACH ROW EXECUTE FUNCTION guard_receipt_counter();
