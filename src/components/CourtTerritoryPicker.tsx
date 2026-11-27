/// <reference types="google.maps" />
import { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  Rectangle,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Check, Gavel, Loader2, ShieldCheck } from 'lucide-react';
import { fallbackBoundsForLevel, isPointInBounds } from '../lib/geoUtils';
import { pinJurisdictionCourt } from '../lib/governanceService';
import { GeoBounds, Jurisdiction } from '../types/governance';

interface CourtTerritoryPickerProps {
  jurisdiction: Jurisdiction;
  leaderUid: string;
  leaderCandidateId: string;
  leaderVoteId: string;
  onSaved?: () => void;
}

function TerritoryBoundsCamera({ bounds }: { bounds: GeoBounds }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.fitBounds(bounds);
  }, [map, bounds]);

  return null;
}

function normalizeCountryLabel(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/\s+/g, ' ');
}

export function CourtTerritoryPicker({
  jurisdiction,
  leaderUid,
  leaderCandidateId,
  leaderVoteId,
  onSaved,
}: CourtTerritoryPickerProps) {
  const geocodingLib = useMapsLibrary('geocoding');

  const territoryBounds: GeoBounds =
    jurisdiction.bounds ||
    fallbackBoundsForLevel(jurisdiction.lat, jurisdiction.lng, jurisdiction.level);

  const initialPin =
    jurisdiction.courtPinned &&
    typeof jurisdiction.courtLat === 'number' &&
    typeof jurisdiction.courtLng === 'number'
      ? { lat: jurisdiction.courtLat, lng: jurisdiction.courtLng }
      : null;

  const [selectedPin, setSelectedPin] = useState<{ lat: number; lng: number } | null>(initialPin);
  const [checkingPoint, setCheckingPoint] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (
      jurisdiction.courtPinned &&
      typeof jurisdiction.courtLat === 'number' &&
      typeof jurisdiction.courtLng === 'number'
    ) {
      setSelectedPin({ lat: jurisdiction.courtLat, lng: jurisdiction.courtLng });
    } else {
      setSelectedPin(null);
    }
    setError(null);
  }, [jurisdiction.id, jurisdiction.courtPinned, jurisdiction.courtLat, jurisdiction.courtLng]);

  const handleMapClick = async (latLng: google.maps.LatLngLiteral) => {
    setError(null);
    setSavedNotice(false);

    if (!isPointInBounds(latLng, territoryBounds)) {
      setError(
        `Outside territory: as elected leader of ${jurisdiction.name}, you can only pin the Court inside ${jurisdiction.name}'s highlighted territory.`
      );
      return;
    }

    if (jurisdiction.level === 'national' && geocodingLib) {
      setCheckingPoint(true);
      try {
        const geocoder = new geocodingLib.Geocoder();
        const { results } = await geocoder.geocode({ location: latLng });
        const countryComp = results?.[0]?.address_components?.find((c) =>
          c.types?.includes('country')
        );
        if (countryComp?.long_name) {
          const foundNorm = normalizeCountryLabel(countryComp.long_name);
          const targetNorm = normalizeCountryLabel(jurisdiction.name);
          const shortNorm = normalizeCountryLabel(countryComp.short_name || '');
          if (foundNorm !== targetNorm && shortNorm !== targetNorm && !foundNorm.includes(targetNorm) && !targetNorm.includes(foundNorm)) {
            setError(
              `That point falls inside ${countryComp.long_name}, not ${jurisdiction.name}. Please click inside ${jurisdiction.name}'s borders.`
            );
            return;
          }
        }
      } catch {
        // Fallback to territory bounding box check if Geocoding API is unavailable for this coordinate
      } finally {
        setCheckingPoint(false);
      }
    }

    setSelectedPin({ lat: latLng.lat, lng: latLng.lng });
  };

  const handleSaveCourtPin = async () => {
    if (!selectedPin || saving) return;
    if (!isPointInBounds(selectedPin, territoryBounds)) {
      setError(`Court pin must stay inside ${jurisdiction.name}'s territory.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await pinJurisdictionCourt({
        jurisdiction: { ...jurisdiction, bounds: territoryBounds },
        courtLat: selectedPin.lat,
        courtLng: selectedPin.lng,
        leaderUid,
        leaderCandidateId,
        leaderVoteId,
      });
      setSavedNotice(true);
      onSaved?.();
      window.setTimeout(() => setSavedNotice(false), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save Court pin.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/5 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            <Gavel className="w-4 h-4" />
            <span>Elected Leader Authority — Pin Court Inside {jurisdiction.name} Territory</span>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-300">
            Click anywhere inside the highlighted gold territory on the map to place or update the official {jurisdiction.name} Court pin.
          </p>
        </div>
        {selectedPin && (
          <div className="text-xs font-mono tabular-nums text-[#9A740B] dark:text-[#D4AF37] shrink-0">
            {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)}
          </div>
        )}
      </div>

      <div className="w-full h-72 sm:h-80 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-200 dark:bg-[#0B0D12]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: jurisdiction.lat, lng: jurisdiction.lng }}
          defaultZoom={jurisdiction.level === 'national' ? 5 : jurisdiction.level === 'city' ? 11 : 14}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            if (ev.detail.latLng) {
              void handleMapClick({ lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng });
            }
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <TerritoryBoundsCamera bounds={territoryBounds} />
          <Rectangle
            bounds={territoryBounds}
            strokeColor="#D4AF37"
            strokeOpacity={0.95}
            strokeWeight={2}
            fillColor="#D4AF37"
            fillOpacity={0.14}
            clickable={false}
          />
          {selectedPin && (
            <AdvancedMarker position={selectedPin} title={`${jurisdiction.name} Court Pin`}>
              <Pin background="#D4AF37" borderColor="#8A6708" glyphColor="#111827" scale={1.2} />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
          {checkingPoint ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
              <span>Verifying coordinate inside {jurisdiction.name} territory...</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Territory bounds enforced for {jurisdiction.name}.</span>
            </>
          )}
        </div>

        <button
          type="button"
          disabled={!selectedPin || checkingPoint || saving}
          onClick={() => void handleSaveCourtPin()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        >
          {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Gavel className="w-3.5 h-3.5" />}
          {saving
            ? 'Saving Court Pin...'
            : savedNotice
            ? 'Court Pin Saved to Map'
            : jurisdiction.courtPinned
            ? 'Update Court Pin'
            : 'Pin Court Inside Territory'}
        </button>
      </div>
    </div>
  );
}
