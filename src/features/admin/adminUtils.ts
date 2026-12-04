import type { ManagedAccount } from '../../types/study';

export function formatAdminTimestamp(ts: unknown): string {
  const sec = (ts as { seconds?: number } | undefined)?.seconds;
  if (!sec) return '—';
  return new Date(sec * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateAccessKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SG-';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseRosterCsv(
  rawCsv: string
): Array<Omit<ManagedAccount, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>> {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const firstCells = splitLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader =
    firstCells.some((c) => c.includes('email') || c.includes('name')) && lines.length > 1;
  const dataLines = looksLikeHeader ? lines.slice(1) : lines;

  const out: Array<Omit<ManagedAccount, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>> = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const line of dataLines.slice(0, 200)) {
    const cols = splitLine(line);
    const fullName = (cols[0] || '').trim();
    const email = (cols[1] || '').trim().toLowerCase();
    if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;

    const rawRole = (cols[3] || 'student').toLowerCase();
    const role: ManagedAccount['role'] =
      rawRole === 'admin' || rawRole === 'instructor' ? rawRole : 'student';

    const rawStatus = (cols[6] || 'active').toLowerCase();
    const status: ManagedAccount['status'] =
      rawStatus === 'pending' || rawStatus === 'suspended' ? rawStatus : 'active';

    out.push({
      fullName: fullName.slice(0, 120),
      email: email.slice(0, 254),
      studentCode: (cols[2] || `STU-${Math.floor(1000 + Math.random() * 9000)}`).slice(0, 40),
      accessKey: generateAccessKey(),
      role,
      educationLevel: (cols[4] || 'Undergraduate').slice(0, 60),
      gradeOrClass: (cols[5] || '').slice(0, 60),
      subjects: (cols[7] || '')
        .split(/[;|]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20),
      status,
      notes: 'Imported via CSV',
      lastSeenAt: today,
    });
  }

  return out;
}
