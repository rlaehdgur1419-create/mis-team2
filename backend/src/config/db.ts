import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  connectionLimit: 10,
  charset: 'utf8mb4',
  dateStrings: true,
  timezone: '+09:00',
  decimalNumbers: true,
});

type Conn = mysql.Pool | mysql.PoolConnection;

export async function q<T = any>(sql: string, params: any[] = [], conn: Conn = pool): Promise<T[]> {
  const [rows] = await conn.query(sql, params);
  return rows as T[];
}
export async function one<T = any>(sql: string, params: any[] = [], conn: Conn = pool): Promise<T | undefined> {
  return (await q<T>(sql, params, conn))[0];
}
export async function exec(sql: string, params: any[] = [], conn: Conn = pool) {
  const [r] = await conn.query(sql, params);
  return r as mysql.ResultSetHeader;
}
export async function tx<T>(fn: (c: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const c = await pool.getConnection();
  try {
    await c.beginTransaction();
    const r = await fn(c);
    await c.commit();
    return r;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}
