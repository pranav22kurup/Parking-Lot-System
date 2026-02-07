export function nowIso() {
  return new Date().toISOString();
}

export function minutesDiff(startIso, endIso) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const diffMs = Math.max(0, end - start);
  const minutes = Math.ceil(diffMs / 60000);
  return Math.max(1, minutes);
}
