import { Lang } from './translations';

/** Format an ISO date (or datetime) as local calendar date for the active language. */
export function formatLocalDate(
  value: string | null | undefined,
  lang: Lang,
): string {
  if (!value?.trim()) return '—';
  const raw = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return raw;
  const [, y, m, d] = match;
  return lang === 'pt-BR' ? `${d}/${m}/${y}` : `${m}/${d}/${y}`;
}
