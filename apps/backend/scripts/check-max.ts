import * as dotenv from 'dotenv';

dotenv.config();

const TOKEN = process.env.MAX_BOT_TOKEN;
const BASE = process.env.MAX_API_URL ?? 'https://platform-api2.max.ru';

async function main(): Promise<void> {
  if (!TOKEN) throw new Error('MAX_BOT_TOKEN не задан в .env');
  if (!process.env.NODE_EXTRA_CA_CERTS) {
    console.warn('NODE_EXTRA_CA_CERTS не задан — TLS до MAX не пройдёт');
  }

  const headers = { Authorization: TOKEN, Accept: 'application/json' };

  console.log('1) GET /me');
  const me = await fetch(`${BASE}/me`, { headers, signal: AbortSignal.timeout(15_000) });
  if (!me.ok) {
    console.error('FAILED', me.status, (await me.text()).slice(0, 400));
    process.exit(1);
  }
  console.log('   ', await me.json());

  console.log('2) GET /updates (timeout=5)');
  const res = await fetch(`${BASE}/updates?limit=10&timeout=5`, {
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    console.error('FAILED', res.status, (await res.text()).slice(0, 400));
    process.exit(1);
  }
  console.log(JSON.stringify(await res.json(), null, 2));
}

main().catch((e) => {
  console.error('ERROR:', e instanceof Error ? e.message : e);
  process.exit(1);
});
