export function getDisplayUniversalId(
  user?: { aliradaUid?: string; universalId?: string } | null
): string {
  const alirada = user?.aliradaUid?.trim();
  if (alirada) return alirada;
  const stored = user?.universalId?.trim();
  if (stored && !stored.startsWith('ALS-')) return stored;
  return '';
}
