import mysql from 'mysql2/promise';
import * as dotenv from 'dotenv';

dotenv.config();

/** Shared mysql2/promise connection pool.
 *  dateStrings + timezone:'Z' keep DATETIME values as plain UTC strings so the
 *  time helpers (sqlToIso/isoToSql) can convert them deterministically. */
export const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'babysleep',
  dateStrings: true,
  timezone: 'Z',
  connectionLimit: 10,
  waitForConnections: true,
});

/** Run a parameterized query and return the rows typed as T[]. */
export async function query<T = any>(sql: string, params?: any[]): Promise<T[]> {
  const [rows] = await pool.execute(sql, params);
  return rows as T[];
}
