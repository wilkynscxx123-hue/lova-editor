// One-file project backups (.lova): 8 bytes of magic, a header length, a JSON header, then the media files.
import { db, media, mattes, idsOf } from './media.js';
import { uid, everyLayer } from './core.js';
const MAGIC = 'LOVAPRJ1';
export function makeBackup(p) {
  const ids = [...new Set(everyLayer(p).flatMap(idsOf))], files = ids.map(id => media.get(id)).filter(Boolean);
  const cuts = ids.map(id => mattes.get(id)).filter(Boolean);
  const head = new TextEncoder().encode(JSON.stringify({
    project: { ...p, thumb: undefined }, files: files.map(({ id, kind, name, w, h, dur, thumb, hasAudio, packed, blob }) => ({ id, kind, name, w, h, dur, thumb, hasAudio, packed, type: blob.type, size: blob.size })),
    cuts: cuts.map(({ frames, ...c }) => ({ ...c, count: frames.length, bytes: frames[0]?.length || 0 })),
  }));
  return new File([MAGIC, new Uint32Array([head.length]), head, ...files.map(f => f.blob), ...cuts.flatMap(c => c.frames)], `${p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Project'}.lova`, { type: 'application/octet-stream' });
}
export async function readBackup(file) {
  const bad = new Error('That is not a Lova backup, or it is damaged.');
  if (await file.slice(0, 8).text() !== MAGIC) throw bad;
  const n = new Uint32Array(await file.slice(8, 12).arrayBuffer())[0]; let head;
  try { head = JSON.parse(await file.slice(12, 12 + n).text()); } catch { throw bad; }
  const total = 12 + n + head.files.reduce((a, f) => a + f.size, 0) + head.cuts.reduce((a, c) => a + c.count * (c.bytes ?? c.size * c.size), 0);
  if (total !== file.size || !Array.isArray(head.project?.layers)) throw bad;
  let at = 12 + n;
  const ids = new Map(); // fresh ids, so a backup never overwrites what is already here
  for (const { size, type, ...f } of head.files) { ids.set(f.id, uid()); await db.put('media', { ...f, id: ids.get(f.id), blob: file.slice(at, at + size, type) }); at += size; }
  for (const { count, bytes, ...c } of head.cuts) {
    const old = c.id, id = (ids.get(old.split(':')[0]) || uid()) + old.slice(old.indexOf(':')), one = bytes ?? c.size * c.size, all = new Uint8Array(await file.slice(at, at + count * one).arrayBuffer());
    await db.put('mattes', { ...c, id, frames: Array.from({ length: count }, (_, i) => all.slice(i * one, (i + 1) * one)) }); ids.set(old, id); at += count * one;
  }
  const p = { ...head.project, id: uid(), updated: Date.now() }; delete p.trashed;
  const fix = l => { for (const n of ['media', 'cutout', 'tint']) if (l[n]) l[n] = ids.get(l[n]); if (l.baked) { fix(l.baked); if (l.baked.comp) everyLayer(l.baked.comp).forEach(fix); } };
  everyLayer(p).forEach(fix);
  await db.put('projects', p);
  return p;
}
