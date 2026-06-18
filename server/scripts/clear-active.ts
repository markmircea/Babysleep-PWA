import mysql from 'mysql2/promise';
async function main() {
  const conn = await mysql.createConnection({
    host: 'localhost', port: 3306, user: 'root', password: '', database: 'babysleep', dateStrings: true, timezone: 'Z',
  });
  const [active] = await conn.query<any[]>('SELECT id, start_time, type FROM sleep_sessions WHERE baby_id=1 AND end_time IS NULL');
  console.log('active sessions to clear:', active.map((a) => `#${a.id} ${a.type} @${a.start_time}`).join(', ') || 'none');
  const [res] = await conn.query('DELETE FROM sleep_sessions WHERE baby_id=1 AND end_time IS NULL');
  console.log('deleted:', (res as any).affectedRows);
  await conn.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
