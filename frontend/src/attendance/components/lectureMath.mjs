export const statuses = ['PRESENT','ABSENT','LATE','HALF_DAY','LEAVE','EXCUSED'];
const attended = new Set(['PRESENT','LATE','HALF_DAY']);
export const percent = value => value == null ? '\u2014' : Number(value.toFixed(2)) + '%';

export function project(rows, target = 75, next = 0) {
  const total = rows.length;
  const count = rows.filter(row => attended.has(row.status)).length;
  const rate = total ? 100 * count / total : null;
  const after = total + next ? 100 * (count + next) / (total + next) : null;
  const deficit = target * total - 100 * count;
  const need = !total ? 1 : deficit <= 0 ? 0 :
    target === 100 ? Infinity : Math.ceil(deficit / (100 - target));
  return { count, total, rate, after, need };
}

export function bySubject(rows) {
  const groups = new Map();
  for (const row of rows) {
    const id = String(row.subjectId?._id || row.subjectId?.id || row.subjectId || row.subjectName || '');
    if (!id) continue;
    if (!groups.has(id)) groups.set(id,{id,name:row.subjectId?.name || row.subjectName || 'Archived subject',rows:[]});
    groups.get(id).rows.push(row);
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
