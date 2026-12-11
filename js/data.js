// Data layer: decrypt bundles, register them with DuckDB-WASM, run SQL in the browser.
import { deriveKey, decryptFile, unpackContainer, sha256Hex } from './crypto.js';
import { DUCKDB_ESM } from './config.js';

let duckdb = null, db = null, conn = null, dbReady = null;
let keyinfo = null, key = null;
export let manifest = null;
export const docs = {};                 // markdown documents from the core bundle
const bundleLoads = new Map();          // bundle id -> Promise
const dsFiles = new Map();              // dataset -> Set(registered parquet file names)
const dsLocks = new Map();              // dataset -> Promise chain
let progressCb = () => {};
export function onProgress(fn) { progressCb = fn; }

// ---------------------------------------------------------------- DuckDB
export function startDuckDB() {
  if (dbReady) return dbReady;
  dbReady = (async () => {
    duckdb = await import(DUCKDB_ESM);
    const bundles = duckdb.getJsDelivrBundles();
    const bundle = await duckdb.selectBundle(bundles);
    const workerUrl = URL.createObjectURL(new Blob([`importScripts("${bundle.mainWorker}");`], { type: 'text/javascript' }));
    const worker = new Worker(workerUrl);
    const logger = new duckdb.VoidLogger();
    db = new duckdb.AsyncDuckDB(logger, worker);
    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    URL.revokeObjectURL(workerUrl);
    conn = await db.connect();
    return db;
  })();
  dbReady.catch(() => { dbReady = null; });   // a failed CDN fetch must not poison later unlock attempts
  return dbReady;
}

// ---------------------------------------------------------------- fetch helpers
async function fetchBin(path, label) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const out = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) { // content-length lied (compression); fall back to concat
      const bigger = new Uint8Array(Math.max(out.length * 2, got + value.length));
      bigger.set(out.subarray(0, got)); return finishGrow(bigger, got, value, reader, label, total);
    }
    out.set(value, got); got += value.length;
    progressCb({ label, got, total });
  }
  progressCb({ label, got: total, total, done: true });
  return got === out.length ? out : out.slice(0, got);
}
async function finishGrow(buf, got, value, reader, label, total) {
  buf.set(value, got); got += value.length;
  const chunks = [buf.subarray(0, got)];
  for (;;) { const { done, value: v } = await reader.read(); if (done) break; chunks.push(v); got += v.length; progressCb({ label, got, total }); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  progressCb({ label, got, total, done: true });
  return out;
}

// ---------------------------------------------------------------- unlock
export class WrongPassphrase extends Error {}

export async function unlock(passphrase, status = () => {}) {
  startDuckDB();
  status('Fetching key parameters…');
  const kr = await fetch('data/keyinfo.json', { cache: 'no-cache' });
  if (!kr.ok) throw new Error('data/keyinfo.json not found: has the site been built?');
  keyinfo = await kr.json();
  status(`Deriving key (PBKDF2, ${keyinfo.iterations.toLocaleString()} iterations)…`);
  key = await deriveKey(passphrase, keyinfo);
  status('Decrypting manifest…');
  const mbuf = await fetchBin(keyinfo.manifest, 'manifest');
  let plain;
  try { plain = await decryptFile(key, keyinfo, 'manifest.bin', mbuf); }
  catch (e) { key = null; throw new WrongPassphrase('Wrong passphrase (or the data was modified).'); }
  manifest = JSON.parse(new TextDecoder().decode(plain));
  if (manifest.build_id !== keyinfo.build_id) throw new Error('Manifest/key build mismatch: hard-refresh the page.');
  status('Starting the in-browser database…');
  await startDuckDB();
  status('Loading core data…');
  await loadBundle('core');
  const core = Object.values(manifest.datasets).filter((d) => d.bundles.length === 1 && d.bundles[0] === 'core' && d.file?.endsWith('.parquet'));
  for (const d of core) await ensure(d.name);  // sequential: one statement at a time on the shared connection
  return manifest;
}

export function lock() { key = null; keyinfo = null; location.reload(); }

// ---------------------------------------------------------------- bundles & datasets
function loadBundle(id) {
  if (bundleLoads.has(id)) return bundleLoads.get(id);
  const p = (async () => {
    const b = manifest.bundles[id];
    if (!b) throw new Error(`unknown bundle ${id}`);
    const blob = await fetchBin(b.path, id);
    if (b.cipher_sha256 && (await sha256Hex(blob)) !== b.cipher_sha256) throw new Error(`${id}: integrity check failed`);
    const name = b.path.split('/').pop();
    const files = unpackContainer(await decryptFile(key, keyinfo, name, blob));
    for (const [fname, bytes] of Object.entries(files)) {
      if (fname.endsWith('.parquet')) await db.registerFileBuffer(`${id}__${fname}`, bytes);
      else docs[fname] = new TextDecoder().decode(bytes);
    }
    return true;
  })();
  bundleLoads.set(id, p);
  p.catch(() => bundleLoads.delete(id));
  return p;
}

export function dataset(name) { return manifest?.datasets?.[name] || null; }
export function has(name) { const d = dataset(name); return !!(d && d.rows > 0); }
export function rowsOf(name) { return dataset(name)?.rows ?? 0; }
export function datasetsMatching(re) { return Object.keys(manifest?.datasets || {}).filter((n) => re.test(n)); }

/** Make `name` queryable. keys = partition keys to load (default all). Returns false when absent. */
export async function ensure(name, keys) {
  const d = dataset(name);
  if (!d) return false;
  const prev = dsLocks.get(name) || Promise.resolve();
  const next = prev.then(async () => {
    let parts;
    if (d.partition) {
      const ks = keys ? [].concat(keys) : Object.keys(d.partition.map);
      parts = ks.map((k) => d.partition.map[k]).filter(Boolean);
    } else parts = [{ bundle: d.bundles[0], file: d.file }];
    await Promise.all(parts.map((p) => loadBundle(p.bundle)));
    const set = dsFiles.get(name) || new Set();
    const before = set.size;
    for (const p of parts) set.add(`${p.bundle}__${p.file}`);
    const isCore = d.bundles.length === 1 && d.bundles[0] === 'core';
    if (set.size !== before || !dsFiles.has(name)) {
      dsFiles.set(name, set);
      const list = [...set].map((f) => `'${f}'`).join(',');
      if (!set.size) {
        return true;
      }
      try {
        if (isCore) await conn.query(`CREATE OR REPLACE TABLE "${name}" AS SELECT * FROM read_parquet([${list}])`);
        else await conn.query(`CREATE OR REPLACE VIEW "${name}" AS SELECT * FROM read_parquet([${list}], union_by_name = true)`);
      } catch (e) { dsFiles.delete(name); throw new Error(`dataset ${name}: ${e.message}`); }
    }
    return true;
  });
  dsLocks.set(name, next.catch(() => {}));
  return next;
}

/** Partition key (HS2 group) holding an HS6 code for a partitioned dataset. */
export function hsGroup(name, hs6) { return dataset(name)?.hs2_groups?.[String(hs6).slice(0, 2)] ?? null; }
export function partitionKeys(name) { const d = dataset(name); return d?.partition ? Object.keys(d.partition.map) : []; }

// ---------------------------------------------------------------- SQL
function norm(v) {
  if (v === null || v === undefined) return null;
  const tp = typeof v;
  if (tp === 'bigint') return Number(v);
  if (tp !== 'object') return (tp === 'number' && Number.isNaN(v)) ? null : v;
  if (v instanceof Date) return v.toISOString();
  if (ArrayBuffer.isView(v)) return Array.from(v, norm);
  if (Array.isArray(v)) return v.map(norm);
  // Arrow: StructRow.toJSON() -> plain object, Vector.toJSON() -> array (StructRow also has toArray(), so toJSON first)
  if (typeof v.toJSON === 'function') {
    const o = v.toJSON();
    if (Array.isArray(o)) return o.map(norm);
    if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = norm(o[k]); return r; }
    return o;
  }
  if (typeof v.toArray === 'function') return Array.from(v.toArray(), norm);
  if (typeof v === 'object') { const r = {}; for (const k in v) r[k] = norm(v[k]); return r; }
  return v;
}

export async function q(sql) {
  if (!conn) throw new Error('database not ready');
  const t = await conn.query(sql);
  const fields = t.schema.fields.map((f) => ({ name: f.name, t: String(f.type) }));
  const out = new Array(t.numRows);
  let i = 0;
  for (const row of t) {
    const o = {};
    for (const f of fields) {
      let v = norm(row[f.name]);
      if (v != null && typeof v === 'number') {
        if (f.t.startsWith('Date')) v = new Date(v).toISOString().slice(0, 10);
        else if (f.t.startsWith('Timestamp')) v = new Date(v).toISOString().slice(0, 19).replace('T', ' ');
      }
      o[f.name] = v;
    }
    out[i++] = o;
  }
  return out;
}
export async function q1(sql) { return (await q(sql))[0] || null; }

export function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}
export function litList(arr) { return arr.length ? arr.map(lit).join(',') : 'NULL'; }
