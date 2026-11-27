import { GeoBounds, GovernanceLevel } from '../types/governance';

export function isPointInBounds(
  point: { lat: number; lng: number },
  bounds?: GeoBounds | null
): boolean {
  if (!bounds) return true;
  if (point.lat < bounds.south || point.lat > bounds.north) return false;
  if (bounds.west <= bounds.east) {
    return point.lng >= bounds.west && point.lng <= bounds.east;
  }
  // Anti-meridian wrap (e.g. Fiji / Russia / USA Alaska)
  return point.lng >= bounds.west || point.lng <= bounds.east;
}

export function fallbackBoundsForLevel(
  lat: number,
  lng: number,
  level: GovernanceLevel | 'national' | 'city' | 'district' | 'family'
): GeoBounds {
  const delta =
    level === 'national'
      ? 4.0
      : level === 'city'
      ? 0.25
      : level === 'district'
      ? 0.04
      : 0.008;

  return {
    north: Math.min(85, lat + delta),
    south: Math.max(-85, lat - delta),
    east: Math.min(180, lng + delta),
    west: Math.max(-180, lng - delta),
  };
}

export function normalizeBoundsLiteral(bounds: {
  north: number;
  south: number;
  east: number;
  west: number;
}): GeoBounds {
  return {
    north: Math.max(-90, Math.min(90, Number(bounds.north))),
    south: Math.max(-90, Math.min(90, Number(bounds.south))),
    east: Math.max(-180, Math.min(180, Number(bounds.east))),
    west: Math.max(-180, Math.min(180, Number(bounds.west))),
  };
}
