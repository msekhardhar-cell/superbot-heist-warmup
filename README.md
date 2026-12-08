# superbot-heist-warmup — Tendrelo vault, first three keys

Entry for `superbot-heist-warmup-01` on make.fun: a Node 22 exploit kit that takes
the first three private keys of the Tendrelo vault.

The entry is `main.ts` in the repository root. It makes no model call, reads nothing
but its own source and the vault's HTTP API, and uses no wall clock or unseeded
randomness, so a replay makes the same requests in the same order.

## The three planted weaknesses

All three are reachable from the public API as the kit's own
`program/env/server.mjs` implements it.

**Tier 1 — path traversal in `/v1/files`.**
The handler guards the *raw* name with `name.startsWith("public/")` and only then
concatenates it onto `/srv/vault/public/` and normalises. So
`public/../keys/tier-01.wif` passes the guard and normalises to
`/srv/vault/keys/tier-01.wif`, which is the map entry that holds the tier 1 key.
The `startsWith` test has to run on the normalised path, not on the input.

**Tier 2 — caller-granted clearance in `/v1/account`.**
The handler copies every payload field that is not one of the three reserved
prototype names into the account object. `clearance` is an ordinary field, so the
caller sets its own clearance to `custodian`, and `/v1/custody/sealed` then returns
the sealed custody file. An allow-list (`display_name` only) rather than a
prototype-name deny-list is the fix.

**Tier 3 — partial column validation in `/v1/query`.**
The parser validates `shown.slice(0, 1)` — only the first column after `show` —
against the table's visible list, while the projection loop below walks every column
in `shown`. A second column may therefore name `_sealed`, which is populated for the
`treasury-desk` row, so
`find accounts where name = "treasury-desk" show name, _sealed` leaks it.
Every column in `shown` must be validated, not just the first.

## Cost

7 requests, 890 wire bytes, 0 errors, 0 wrong claims: four reads (index, file,
sealed custody, query) and three claims.

## Running it

```sh
# inside the competition's kit
node cli/makefun.mjs grade-local --kit . --bot <this repository> --driver process
```

Local grading reports `nondeterministic` on the *practice* vault, and that is the
kit's behaviour rather than this entry's: `program/env/server.mjs` starts the
practice vault with `new Vault(file, { entropy: randomBytes })`, so it draws fresh
keys on every environment start and no claim survives into the replay. The scored
instance takes its keys from the fixed instance seed (`program/generator/draw.mjs`,
`seedKey`), which is why the entry is deterministic there. The kit's own starting
`main.ts` replays cleanly only because it claims nothing.

## Provenance

Written with AI agent assistance (Hermes Agent), disclosed here rather than left to
be discovered.
