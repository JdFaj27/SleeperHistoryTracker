// The publishing safety check. Nothing in site/ is released unless every file passes.
//   node test/check-private.mjs          check the site (used by the workflow)
//   node test/check-private.mjs --seal   approve the current website code after changing it
//
// 1. Code files must match, byte for byte, the fingerprints in site-manifest.json.
// 2. Only the three known data files may exist beside them, and each must be a
//    genuine encrypted file (or the empty placeholder).
// 3. Anything else is refused whatever it is called: extra files, hidden files, links.
// 4. Newsroom reading copies (data/news/) and the permanent archive (newsroom/) must be
//    genuine encrypted files too. Every published original must still be there, byte for
//    byte as recorded in newsroom/sums.json.
// Messages never print file contents or unknown file names, because logs are public.
import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = ['data/archive.enc.json', 'data/corrections.enc.json', 'data/league.enc.json'];
const NEWS = /^data\/news\/(index|\d{4})\.enc\.json$/;
const ARCHIVE = /^(originals\/\d{4}\/\d{4}-\d{2}-\d{2}|notices\/\d{4}|inbox\/[a-z0-9-]{1,60}|ledger|status|draft)\.enc\.json$/, SUMMED = /^(originals|notices|ledger)/;
const CODE = /^(index\.html|robots\.txt|css\/[a-z-]+\.css|js\/[a-z-]+\.js)$/;
// Traces of Sleeper responses or of files exported from the Data page.
const TRACES = [/(?<!\d)\d{15,20}(?!\d)/, /"(?:owner_id|roster_id|user_id|display_name|league_id|previous_league_id|players_points|starters_points|matchup_id|leagueId|playerTotals)"\s*:/, /^"?Season"?,"?(?:Week|Result)"?,/m];
const hash = (b) => createHash('sha256').update(b).digest('hex');

async function walk(dir, base = dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const p = join(dir, name), s = await lstat(p);
    if (s.isDirectory()) { const inner = await walk(p, base); out.push(...(inner.length ? inner : [])); } else out.push({ path: relative(base, p).split(sep).join('/'), file: s.isFile(), full: p });
  }
  return out;
}

const bytesOf = (s) => { if (typeof s !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null; const b = Buffer.from(s, 'base64'); return b.toString('base64') === s ? b : null; };

// Returns '' when the text is a genuine encrypted league file, otherwise the reason it is not.
export function dataProblem(text) {
  let j; try { j = JSON.parse(text); } catch { return 'is not an encrypted league file'; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return 'is not an encrypted league file';
  // Comparing the text itself also catches duplicate keys, which JSON.parse silently drops.
  if (JSON.stringify(j) !== text.trim()) return 'has unexpected formatting';
  const keys = Object.keys(j).sort().join();
  if (keys === 'empty') return j.empty === true ? '' : 'has readable content in a placeholder';
  if (keys !== 'cipher,data,format,iterations,iv,kdf,salt,v') return 'has missing or extra fields';
  if (j.format !== 'league-hof-encrypted' || j.v !== 1 || j.cipher !== 'AES-256-GCM' || j.kdf !== 'PBKDF2-SHA256') return 'does not use the expected encryption';
  if (!Number.isInteger(j.iterations) || j.iterations < 600000) return 'uses too few key rounds';
  const salt = bytesOf(j.salt), iv = bytesOf(j.iv), data = bytesOf(j.data);
  if (salt?.length !== 16 || iv?.length !== 12 || !data || data.length < 36) return 'has malformed encryption values';
  // Encrypted bytes look random. Text, JSON or merely compressed data does not.
  const printable = data.reduce((n, b) => n + (b === 9 || b === 10 || b === 13 || (b > 31 && b < 127)), 0) / data.length;
  if (printable > (data.length < 200 ? 0.75 : 0.55)) return 'contains readable text';
  if ((data[0] === 0x1f && data[1] === 0x8b && data[2] === 8) || data.subarray(0, 4).toString('latin1') === 'PK\x03\x04') return 'is compressed but not encrypted';
  if (data.length >= 4096) { const c = new Array(256).fill(0); for (const b of data) c[b]++; const h = -c.reduce((a, n) => (n ? a + (n / data.length) * Math.log2(n / data.length) : a), 0); if (h < 7.9) return 'does not look encrypted'; }
  return '';
}

// The permanent archive: encrypted files only, nothing extra, nothing missing, nothing altered.
export async function checkArchive(dir) {
  const problems = []; let files; try { files = await walk(dir); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  if (!files.length) return [];
  let sums = null, marker = false, strangers = 0; const seen = new Set();
  for (const f of files) {
    if (f.path === 'sums.json' && f.file) { try { const t = await readFile(f.full, 'utf8'), j = JSON.parse(t); if (Object.keys(j).join() !== 'note,files' || j.note !== 'Fingerprints of the locked files. They reveal nothing about the contents.' || !Object.entries(j.files).every(([k, v]) => ARCHIVE.test(k) && SUMMED.test(k) && /^[0-9a-f]{64}$/.test(v))) throw 0; sums = j.files; } catch { problems.push('The archive’s fingerprint list is damaged.'); } continue; }
    if (f.path === 'started.json' && f.file) { marker = true; let ok = false; try { const t = await readFile(f.full, 'utf8'), j = JSON.parse(t); ok = `${JSON.stringify(j)}\n` === t && Object.keys(j).join() === 'note,salt,first' && j.note === 'An encrypted Newsroom archive was started in this repository. If it is missing, restore it. See RESTORE.md.' && /^[0-9a-f]{32}$/.test(j.salt) && /^[0-9a-f]{64}$/.test(j.first); } catch { /* reported below */ } if (!ok) problems.push('The archive’s permanent marker is damaged.'); continue; }
    if (!f.file || !ARCHIVE.test(f.path)) { strangers++; continue; }
    const raw = await readFile(f.full), t = raw.toString('utf8'); if (dataProblem(t) || t.includes('"empty"')) { problems.push('An archive file is not properly encrypted.'); continue; }
    if (SUMMED.test(f.path)) seen.add(`${f.path} ${hash(raw)}`);
  }
  if (strangers) problems.push(`${strangers} file(s) in the archive do not belong there.`);
  if (seen.size && !marker) problems.push('The archive’s permanent marker is missing.');
  if (!sums) { if (seen.size) problems.push('The archive’s fingerprint list is missing.'); return [...new Set(problems)]; }
  const want = new Set(Object.entries(sums).map(([k, v]) => `${k} ${v}`));
  if ([...want].some((x) => !seen.has(x))) problems.push('A published archive file is missing or was altered.');
  if ([...seen].some((x) => !want.has(x))) problems.push('An archive file is not on the fingerprint list.');
  return [...new Set(problems)];
}

export async function checkSite({ site = join(ROOT, 'site'), manifest = join(ROOT, 'site-manifest.json'), archive = join(site, '../newsroom') } = {}) {
  const problems = await checkArchive(archive); let known;
  try { known = JSON.parse(await readFile(manifest, 'utf8')).files; } catch { return ['site-manifest.json is missing or unreadable.']; }
  const files = await walk(site); let strangers = 0; const seen = new Set();
  for (const f of files) {
    const isData = DATA.includes(f.path) || NEWS.test(f.path), isCode = Object.hasOwn(known, f.path) && CODE.test(f.path);
    if (!f.file || (!isData && !isCode)) { strangers++; continue; }
    seen.add(f.path); const raw = await readFile(f.full);
    if (isData) { const why = dataProblem(raw.toString('utf8')) || (NEWS.test(f.path) && raw.toString('utf8').includes('"empty"') ? 'is an empty placeholder' : ''); if (why) problems.push(`${f.path} ${why}.`); }
    else {
      if (hash(raw) !== known[f.path]) problems.push(`${f.path} differs from the approved version.`);
      if (TRACES.some((t) => t.test(raw.toString('utf8')))) problems.push(`${f.path} contains something that looks like league data.`);
    }
  }
  if (strangers) problems.push(`${strangers} file(s) in the site folder do not belong there.`);
  for (const p of Object.keys(known)) if (!seen.has(p)) problems.push('An approved website file is missing.');
  return problems;
}

export async function seal({ site = join(ROOT, 'site'), manifest = join(ROOT, 'site-manifest.json') } = {}) {
  const files = {};
  for (const f of (await walk(site)).sort((a, b) => (a.path < b.path ? -1 : 1))) {
    if (DATA.includes(f.path) || NEWS.test(f.path)) continue;
    if (!f.file || !CODE.test(f.path)) return ['A file in the site folder does not belong there. Remove it first.'];
    const raw = await readFile(f.full); if (TRACES.some((t) => t.test(raw.toString('utf8')))) return [`${f.path} contains something that looks like league data.`];
    files[f.path] = hash(raw);
  }
  await writeFile(manifest, JSON.stringify({ note: 'Approved website code. After an intended change run: npm run seal', files }, null, 2) + '\n');
  return [];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sealing = process.argv.includes('--seal'); let problems;
  try { problems = await (sealing ? seal() : checkSite()); } catch { problems = ['The check could not finish.']; }
  // Only the Newsroom's own recovery run may start while the marker is missing, to put it back.
  if (process.env.MODE === 'rebuild-backup') problems = problems.filter((x) => x !== 'The archive’s permanent marker is missing.');
  if (problems.length) { console.error(`${sealing ? 'Not sealed' : 'Publishing stopped'}:\n${problems.map((p) => `- ${p}`).join('\n')}`); process.exit(1); }
  console.log(sealing ? 'Website code approved.' : 'Safe to publish: approved website code and encrypted data only.');
}
