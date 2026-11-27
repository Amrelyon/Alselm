/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  Rectangle,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Check, Compass, Globe2, Loader2, MapPin, Search, ShieldCheck, X } from 'lucide-react';
import { fallbackBoundsForLevel, normalizeBoundsLiteral } from '../lib/geoUtils';
import { GeoBounds, Jurisdiction } from '../types/governance';

export type PickerMode = 'national' | 'city' | 'district' | 'family' | 'hierarchy';

export interface SelectedPlaceResult {
  name: string;
  formattedAddress?: string;
  lat: number;
  lng: number;
  bounds?: GeoBounds;
  placeId?: string;
  countryName?: string;
  cityName?: string;
  districtName?: string;
}

export interface HierarchySelectionResult {
  country?: { name: string; lat: number; lng: number; bounds: GeoBounds; placeId?: string };
  city?: { name: string; lat: number; lng: number; bounds: GeoBounds; placeId?: string };
  district?: { name: string; lat: number; lng: number; bounds: GeoBounds; placeId?: string };
}

interface JurisdictionMapPickerProps {
  mode: PickerMode;
  parentJurisdiction?: Jurisdiction;
  initialCenter?: { lat: number; lng: number };
  initialZoom?: number;
  onCancel: () => void;
  onConfirmSingle?: (result: SelectedPlaceResult) => Promise<void> | void;
  onConfirmHierarchy?: (result: HierarchySelectionResult) => Promise<void> | void;
}

const DEFAULT_WORLD_CENTER = { lat: 26.0, lng: 14.0 };

function extractHierarchyFromComponents(
  components?: google.maps.places.AddressComponent[],
  fallbackDisplayName?: string
): { countryName?: string; cityName?: string; districtName?: string } {
  if (!components || components.length === 0) {
    return {};
  }
  let countryName: string | undefined;
  let cityName: string | undefined;
  let districtName: string | undefined;

  for (const comp of components) {
    const types = comp.types || [];
    const text = comp.longText || comp.shortText || '';
    if (!text) continue;

    if (!countryName && types.includes('country')) {
      countryName = text;
    }
    if (
      !cityName &&
      (types.includes('locality') ||
        types.includes('postal_town') ||
        types.includes('administrative_area_level_2'))
    ) {
      cityName = text;
    }
    if (
      !districtName &&
      (types.includes('sublocality_level_1') ||
        types.includes('sublocality') ||
        types.includes('neighborhood') ||
        types.includes('administrative_area_level_3') ||
        types.includes('administrative_area_level_4'))
    ) {
      districtName = text;
    }
  }

  if (!cityName) {
    const admin1 = components.find((c) => c.types?.includes('administrative_area_level_1'));
    if (admin1?.longText && admin1.longText !== countryName) {
      cityName = admin1.longText;
    }
  }

  if (!districtName && fallbackDisplayName && fallbackDisplayName !== cityName && fallbackDisplayName !== countryName) {
    districtName = fallbackDisplayName;
  }

  return { countryName, cityName, districtName };
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota') ||
    msg.includes('429')
  );
}

function MapCameraController({
  viewport,
  targetCenter,
  targetZoom,
}: {
  viewport: google.maps.LatLngBounds | GeoBounds | null;
  targetCenter: { lat: number; lng: number } | null;
  targetZoom: number | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (viewport) {
      map.fitBounds(viewport);
    } else if (targetCenter) {
      map.panTo(targetCenter);
      if (targetZoom !== null) {
        map.setZoom(targetZoom);
      }
    }
  }, [map, viewport, targetCenter, targetZoom]);

  return null;
}

export function JurisdictionMapPicker({
  mode,
  parentJurisdiction,
  initialCenter,
  initialZoom,
  onCancel,
  onConfirmSingle,
  onConfirmHierarchy,
}: JurisdictionMapPickerProps) {
  const placesLib = useMapsLibrary('places');

  const [searchQuery, setSearchQuery] = useState('');
  const [broadSearch, setBroadSearch] = useState(false);
  const [biasToParent, setBiasToParent] = useState(mode === 'district' || mode === 'family');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // For Country / City / District / Hierarchy: resolved Google Maps territory
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceResult | null>(null);

  // For Family mode ONLY: name input + pin strictly null by default (never pre-placed)
  const [familyName, setFamilyName] = useState('');
  const [familyPin, setFamilyPin] = useState<{ lat: number; lng: number } | null>(null);

  // Map camera state
  const [viewport, setViewport] = useState<google.maps.LatLngBounds | GeoBounds | null>(
    mode === 'family' && parentJurisdiction?.bounds ? parentJurisdiction.bounds : null
  );
  const [targetCenter, setTargetCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [targetZoom, setTargetZoom] = useState<number | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const requestIdRef = useRef(0);

  const startCenter =
    initialCenter ||
    (parentJurisdiction ? { lat: parentJurisdiction.lat, lng: parentJurisdiction.lng } : DEFAULT_WORLD_CENTER);

  const startZoom =
    initialZoom ??
    (mode === 'family'
      ? parentJurisdiction?.level === 'district'
        ? 15
        : parentJurisdiction?.level === 'city'
        ? 12
        : parentJurisdiction?.level === 'national'
        ? 5
        : 2.5
      : parentJurisdiction && biasToParent
      ? parentJurisdiction.level === 'national'
        ? 5
        : 11
      : 2.5);

  const getIncludedPrimaryTypes = (): string[] | undefined => {
    if (broadSearch || mode === 'family') return undefined;
    if (mode === 'national') return ['country'];
    if (mode === 'city') return ['locality', 'administrative_area_level_2', 'postal_town'];
    if (mode === 'district') {
      return [
        'sublocality',
        'sublocality_level_1',
        'neighborhood',
        'administrative_area_level_3',
        'administrative_area_level_4',
      ];
    }
    return [
      'sublocality',
      'sublocality_level_1',
      'neighborhood',
      'locality',
      'administrative_area_level_3',
    ];
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setSearching(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }

        const includedPrimaryTypes = getIncludedPrimaryTypes();
        const request: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          ...(includedPrimaryTypes ? { includedPrimaryTypes } : {}),
          ...(biasToParent && parentJurisdiction && (mode === 'city' || mode === 'district' || mode === 'family')
            ? {
                locationBias: parentJurisdiction.bounds
                  ? parentJurisdiction.bounds
                  : {
                      center: { lat: parentJurisdiction.lat, lng: parentJurisdiction.lng },
                      radius: 50000,
                    },
              }
            : {}),
        };

        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (reqId !== requestIdRef.current) return;
        setSuggestions(res.suggestions || []);
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setError('Unable to fetch Google Maps suggestions right now. Please try again.');
        setSuggestions([]);
      } finally {
        if (reqId === requestIdRef.current) {
          setSearching(false);
        }
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [placesLib, searchQuery, mode, broadSearch, biasToParent, parentJurisdiction]);

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    setResolving(true);
    setError(null);

    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'addressComponents'],
      });

      sessionTokenRef.current = null;
      setSuggestions([]);

      if (!place.location) {
        setError('Selected Google Maps place has no coordinates. Please choose another result.');
        return;
      }

      const lat = place.location.lat();
      const lng = place.location.lng();
      const displayName = place.displayName || suggestion.placePrediction.mainText?.text || '';
      const formattedAddress = place.formattedAddress || suggestion.placePrediction.text.text;
      const hierarchy = extractHierarchyFromComponents(place.addressComponents, displayName);
      const targetLevel = mode === 'hierarchy' ? 'district' : mode;
      const bounds: GeoBounds = place.viewport
        ? normalizeBoundsLiteral(place.viewport.toJSON())
        : fallbackBoundsForLevel(lat, lng, targetLevel);

      if (mode === 'family') {
        setSearchQuery(formattedAddress || displayName);
        if (place.viewport) {
          setViewport(place.viewport);
          setTargetCenter(null);
          setTargetZoom(null);
        } else {
          setViewport(null);
          setTargetCenter({ lat, lng });
          setTargetZoom(16);
        }
        return;
      }

      const resolvedName =
        mode === 'national'
          ? hierarchy.countryName || displayName
          : mode === 'city'
          ? hierarchy.cityName || displayName
          : mode === 'district'
          ? hierarchy.districtName || displayName
          : displayName;

      setSearchQuery(formattedAddress || resolvedName);
      setSelectedPlace({
        name: resolvedName,
        formattedAddress,
        lat,
        lng,
        bounds,
        placeId: place.id,
        countryName: hierarchy.countryName,
        cityName: hierarchy.cityName,
        districtName: hierarchy.districtName,
      });

      if (place.viewport) {
        setViewport(place.viewport);
        setTargetCenter(null);
        setTargetZoom(null);
      } else {
        setViewport(bounds);
        setTargetCenter(null);
        setTargetZoom(null);
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError('Could not load details for that Google Maps location.');
    } finally {
      setResolving(false);
    }
  };

  const lookupTerritory = async (
    textQuery: string,
    includedType: 'country' | 'locality',
    fallbackCoords: { lat: number; lng: number },
    fallbackLevel: 'national' | 'city'
  ): Promise<{ lat: number; lng: number; bounds: GeoBounds; placeId?: string }> => {
    const fallbackBounds = fallbackBoundsForLevel(fallbackCoords.lat, fallbackCoords.lng, fallbackLevel);
    if (!placesLib) return { ...fallbackCoords, bounds: fallbackBounds };
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery,
        fields: ['id', 'displayName', 'location', 'viewport'],
        includedType,
        maxResultCount: 1,
      });
      const first = places?.[0];
      if (first?.location) {
        const lat = first.location.lat();
        const lng = first.location.lng();
        const bounds = first.viewport
          ? normalizeBoundsLiteral(first.viewport.toJSON())
          : fallbackBoundsForLevel(lat, lng, fallbackLevel);
        return { lat, lng, bounds, placeId: first.id };
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
    return { ...fallbackCoords, bounds: fallbackBounds };
  };

  const handleConfirm = async () => {
    setError(null);
    if (mode === 'family') {
      if (!familyName.trim() || !familyPin || !onConfirmSingle) return;
      setSubmitting(true);
      try {
        await onConfirmSingle({
          name: familyName.trim(),
          lat: familyPin.lat,
          lng: familyPin.lng,
          bounds: fallbackBoundsForLevel(familyPin.lat, familyPin.lng, 'family'),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to register family.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'hierarchy' && onConfirmHierarchy) {
      if (!selectedPlace) return;
      setSubmitting(true);
      try {
        const baseCoords = { lat: selectedPlace.lat, lng: selectedPlace.lng };
        const result: HierarchySelectionResult = {};

        if (selectedPlace.countryName) {
          const cData = await lookupTerritory(selectedPlace.countryName, 'country', baseCoords, 'national');
          result.country = { name: selectedPlace.countryName, ...cData };
        }
        if (selectedPlace.cityName) {
          const cityQuery = selectedPlace.countryName
            ? `${selectedPlace.cityName}, ${selectedPlace.countryName}`
            : selectedPlace.cityName;
          const ciData = await lookupTerritory(cityQuery, 'locality', baseCoords, 'city');
          result.city = { name: selectedPlace.cityName, ...ciData };
        }
        if (selectedPlace.districtName && selectedPlace.districtName !== selectedPlace.cityName) {
          result.district = {
            name: selectedPlace.districtName,
            lat: selectedPlace.lat,
            lng: selectedPlace.lng,
            bounds:
              selectedPlace.bounds ||
              fallbackBoundsForLevel(selectedPlace.lat, selectedPlace.lng, 'district'),
            placeId: selectedPlace.placeId,
          };
        }

        await onConfirmHierarchy(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to apply Google Maps territory.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedPlace || !onConfirmSingle) return;
    setSubmitting(true);
    try {
      await onConfirmSingle(selectedPlace);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register territory.');
    } finally {
      setSubmitting(false);
    }
  };

  const modeTitle =
    mode === 'national'
      ? 'Register Country Territory via Google Maps'
      : mode === 'city'
      ? 'Register City Territory via Google Maps'
      : mode === 'district'
      ? 'Register District Territory via Google Maps'
      : mode === 'hierarchy'
      ? 'Locate Country, City & District Territories on Google Maps'
      : 'Register Family & Select Pin on Google Maps';

  const searchPlaceholder =
    mode === 'national'
      ? 'Search country on Google Maps (e.g., Saudi Arabia, Egypt, Japan)...'
      : mode === 'city'
      ? 'Search any city on Google Maps (e.g., Riyadh, Cairo, London)...'
      : mode === 'district'
      ? `Search district${parentJurisdiction && biasToParent ? ` in ${parentJurisdiction.name}` : ''} on Google Maps...`
      : mode === 'hierarchy'
      ? 'Search your district, city, or country on Google Maps...'
      : 'Optional: search street or neighborhood to pan map (does not place pin)...';

  const territoryBoundsToShow: GeoBounds | undefined =
    mode === 'family' ? parentJurisdiction?.bounds : selectedPlace?.bounds;

  return (
    <div className="rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/5 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {mode === 'hierarchy' ? (
            <Compass className="w-4 h-4 text-[#C59B27] dark:text-[#D4AF37] shrink-0" />
          ) : (
            <MapPin className="w-4 h-4 text-[#C59B27] dark:text-[#D4AF37] shrink-0" />
          )}
          <span className="text-sm font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            {modeTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Cancel</span>
        </button>
      </div>

      {mode === 'family' && (
        <div>
          <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
            Family / Household Name
          </label>
          <input
            type="text"
            value={familyName}
            onChange={(e) => setFamilyName(e.target.value)}
            placeholder="e.g., Al-Nile Family or Sterling Household"
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
          />
        </div>
      )}

      {/* Google Maps Place Search */}
      <div className="space-y-1.5 relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
            {mode === 'family' ? 'Pan Map to Area (Optional)' : 'Search Territory on Google Maps'}
          </label>
          <div className="flex flex-wrap items-center gap-3">
            {parentJurisdiction && (mode === 'city' || mode === 'district') && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={biasToParent}
                  onChange={(e) => setBiasToParent(e.target.checked)}
                  className="rounded border-stone-300 text-[#C59B27] focus:ring-[#D4AF37]"
                />
                <span>Prioritize within {parentJurisdiction.name}</span>
              </label>
            )}
            {mode !== 'family' && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 dark:text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={broadSearch}
                  onChange={(e) => setBroadSearch(e.target.checked)}
                  className="rounded border-stone-300 text-[#C59B27] focus:ring-[#D4AF37]"
                />
                <span>Include all place types</span>
              </label>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={searchPlaceholder}
            autoComplete="off"
            className="w-full pl-9 pr-9 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
          />
          {(searching || resolving) && (
            <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          )}
        </div>

        {suggestions.length > 0 && (
          <ul className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] shadow-xl divide-y divide-stone-100 dark:divide-stone-800">
            {suggestions.map((s, idx) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || idx}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-[#D4AF37]/10 transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#C59B27] dark:text-[#D4AF37] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-medium text-stone-900 dark:text-stone-100 truncate">
                        {pred.mainText?.text || pred.text.text}
                      </div>
                      {pred.secondaryText?.text && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {pred.secondaryText.text}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Selected Google Maps Territory Metadata (for Country/City/District/Hierarchy) */}
      {mode !== 'family' && selectedPlace && (
        <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#0B0D12] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                {selectedPlace.name} Territory
              </div>
              {selectedPlace.formattedAddress && (
                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                  {selectedPlace.formattedAddress}
                </div>
              )}
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#9A740B] dark:text-[#D4AF37]">
              Center: {selectedPlace.lat.toFixed(4)}, {selectedPlace.lng.toFixed(4)}
            </span>
          </div>

          {(selectedPlace.countryName || selectedPlace.cityName || selectedPlace.districtName) && (
            <div className="flex flex-wrap gap-2 pt-1 border-t border-stone-100 dark:border-stone-800 text-[11px]">
              {selectedPlace.countryName && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                  <Globe2 className="w-3 h-3 text-[#D4AF37]" />
                  Country: {selectedPlace.countryName}
                </span>
              )}
              {selectedPlace.cityName && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                  City: {selectedPlace.cityName}
                </span>
              )}
              {selectedPlace.districtName && selectedPlace.districtName !== selectedPlace.cityName && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                  District: {selectedPlace.districtName}
                </span>
              )}
            </div>
          )}

          <div className="flex items-start gap-2 pt-1 text-[11px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Territory boundary mapped from Google Maps. Only the elected Leader of this area can pin its Court inside this territory.
            </span>
          </div>
        </div>
      )}

      {/* Family Pin Instructions (No default pin) */}
      {mode === 'family' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#0B0D12] px-3 py-2 text-xs">
          {familyPin ? (
            <>
              <span className="text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>
                  Family pin selected on map:{' '}
                  <strong className="font-mono tabular-nums text-[#9A740B] dark:text-[#D4AF37]">
                    {familyPin.lat.toFixed(5)}, {familyPin.lng.toFixed(5)}
                  </strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => setFamilyPin(null)}
                className="text-[11px] font-medium text-stone-500 hover:text-red-500 cursor-pointer"
              >
                Clear Pin
              </button>
            </>
          ) : (
            <span className="text-amber-700 dark:text-amber-300 font-medium">
              No pin added by default — click anywhere on the Google Map below to select your Family&apos;s location.
            </span>
          )}
        </div>
      )}

      {/* Embedded Interactive Google Map */}
      <div className="w-full h-72 sm:h-80 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-200 dark:bg-[#0B0D12]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={startCenter}
          defaultZoom={startZoom}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            if (mode !== 'family' || !ev.detail.latLng) return;
            setFamilyPin({ lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng });
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <MapCameraController
            viewport={viewport}
            targetCenter={targetCenter}
            targetZoom={targetZoom}
          />
          {territoryBoundsToShow && (
            <Rectangle
              bounds={territoryBoundsToShow}
              strokeColor="#D4AF37"
              strokeOpacity={0.9}
              strokeWeight={2}
              fillColor="#D4AF37"
              fillOpacity={0.12}
              clickable={false}
            />
          )}
          {mode === 'family' && familyPin && (
            <AdvancedMarker
              position={familyPin}
              title={familyName || 'Selected Family Pin'}
            >
              <Pin background="#D4AF37" borderColor="#8A6708" glyphColor="#111827" scale={1.15} />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={
            submitting ||
            resolving ||
            (mode === 'family' ? !familyName.trim() || !familyPin : !selectedPlace)
          }
          className="px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting
            ? 'Saving...'
            : mode === 'family'
            ? 'Create Family & Save Pin'
            : mode === 'hierarchy'
            ? 'Apply Country, City & District'
            : 'Register Territory & Select'}
        </button>
      </div>
    </div>
  );
}
