// Runs before every publish. Stops the release if site/data holds anything but encrypted files.
import { readdir, readFile } from 'node:fs/promises';
const dir = new URL('../site/data/', import.meta.url), bad = [];
for (const f of await readdir(dir)) {
  try { const j = JSON.parse(await readFile(new URL(f, dir), 'utf8')), k = Object.keys(j).sort().join(); if (!f.endsWith('.enc.json') || !(k === 'empty' || (j.format === 'league-hof-encrypted' && k === 'cipher,data,format,iterations,iv,kdf,salt,v'))) bad.push(f); } catch { bad.push(f); }
}
if (bad.length) { console.error(`Not published. Remove these unencrypted files from site/data: ${bad.join(', ')}`); process.exit(1); }
console.log('Only encrypted league files are present.');
