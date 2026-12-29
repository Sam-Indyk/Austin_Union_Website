// Supabase's free plan pauses a project after a week without activity. It asks
// for "a few" requests a day, so this reads one row every four hours. Netlify
// runs it on the published site; see "Keeping the database awake" in
// docs/OPERATIONS.md.
export default async function keepDatabaseAwake() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.log('No database configured; nothing to keep awake.');
    return;
  }
  const res = await fetch(`${url}/rest/v1/events?select=id&limit=1`, {
    headers: { apikey: key },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`The database did not answer: ${res.status} ${(await res.text()).slice(0, 300)}`);
  await res.json();
  console.log('Database is awake.');
}

export const config = { schedule: '17 */4 * * *' };
