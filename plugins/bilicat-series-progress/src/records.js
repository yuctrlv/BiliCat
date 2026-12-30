export function seriesCount(records) {
  return new Set(Object.values(records).map(item => item.series)).size;
}

export function update(records, series, cid, changes) {
  const key = series + "/" + cid;
  const next = { ...records };
  delete next[key];
  next[key] = { series, ...records[key], ...changes };
  const keys = Object.keys(next);
  for (const old of keys.slice(0, Math.max(0, keys.length - 1500))) delete next[old];
  return next;
}

export function percent(record) {
  return record?.duration ? Math.min(100, Math.round(100 * record.seconds / record.duration)) : 0;
}
