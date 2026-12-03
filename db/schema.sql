-- =============================================================================
-- Khata Agent (Udhaar Edition) - Database Schema
-- Target: PostgreSQL 15+ / Neon Serverless Postgres
-- All tables and indexes are idempotent (safe to re-run multiple times)
-- =============================================================================

-- 1. Customers Table (گاہک کھاتہ دار)
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    urdu_name VARCHAR(150),
    phone VARCHAR(25),
    balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status VARCHAR(20) NOT NULL DEFAULT 'settled',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Financial & State Integrity Safeguards
    CONSTRAINT chk_customer_balance_non_negative CHECK (balance >= 0.00),
    CONSTRAINT chk_customer_status CHECK (status IN ('active', 'settled')),
    CONSTRAINT chk_customer_balance_status CHECK (
        (balance = 0.00 AND status = 'settled') OR
        (balance > 0.00 AND status = 'active')
    )
);

-- 2. Transactions Table (لین دین جنرل - Immutable Journal)
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    type VARCHAR(10) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    description TEXT,
    idempotency_key VARCHAR(100) UNIQUE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Financial Validation Safeguards
    CONSTRAINT chk_transaction_type CHECK (type IN ('udhaar', 'payment')),
    CONSTRAINT chk_transaction_amount_positive CHECK (amount > 0.00)
);

-- 3. Query Indexes (Idempotent)
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);
