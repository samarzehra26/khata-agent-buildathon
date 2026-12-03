/**
 * Khata Agent - Database Initialization & Migration Runner
 * Idempotent: Can be safely run multiple times without duplicating or overwriting data.
 */

const fs = require('fs');
const path = require('path');

// Manually load .env if process.env.DATABASE_URL is not yet populated
function loadEnvFallback() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.resolve(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    envContent.split(/\r?\n/).forEach(line => {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || '';
        // Remove enclosing quotes if present
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
        if (!process.env[key]) process.env[key] = val.trim();
      }
    });
  }
}

loadEnvFallback();

const db = require('../netlify/utils/db');

async function runInit() {
  console.log('--- Khata Agent: Database Initialization ---');

  if (!process.env.DATABASE_URL || process.env.DATABASE_URL.includes('your_user:your_password')) {
    console.error('\n⚠️  DATABASE_URL is not configured yet in .env');
    console.error('Please add your Neon PostgreSQL connection string to your .env file:');
    console.error('DATABASE_URL="postgresql://user:password@ep-xyz.neon.tech/neondb?sslmode=require"\n');
    process.exit(1);
  }

  const schemaPath = path.join(__dirname, 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.error(`❌ Schema file not found at: ${schemaPath}`);
    process.exit(1);
  }

  const sql = fs.readFileSync(schemaPath, 'utf8');

  console.log('Connecting to Neon Serverless PostgreSQL...');

  try {
    // 1. Run the idempotent schema script
    await db.query(sql);
    console.log('✓ Schema applied successfully (idempotent CREATE TABLE / INDEX executed).');

    // 2. Verify tables in information_schema
    const checkRes = await db.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name IN ('customers', 'transactions')
      ORDER BY table_name;
    `);

    const verifiedTables = checkRes.rows.map(r => r.table_name);
    console.log('✓ Verified tables in database:', verifiedTables.join(', '));

    // 3. Verify customer constraints
    const constraintsRes = await db.query(`
      SELECT conname 
      FROM pg_constraint 
      WHERE conrelid = 'customers'::regclass
      ORDER BY conname;
    `);
    const constraints = constraintsRes.rows.map(r => r.conname);
    console.log('✓ Active customer safeguards:', constraints.join(', '));

    console.log('\n🎉 Neon Database is fully initialized and ready for Milestone 1!\n');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Database initialization error:', error.message);
    if (error.code) {
      console.error(`PostgreSQL Error Code: ${error.code}`);
    }
    process.exit(1);
  }
}

runInit();
