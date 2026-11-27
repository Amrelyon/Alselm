/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  Rectangle,
  useAdvancedMarkerRef,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ArrowRight, Building2, Compass, Crown, Gavel, MapPin, Search } from 'lucide-react';
import { fallbackBoundsForLevel, normalizeBoundsLiteral } from '../lib/geoUtils';
import { repairJurisdictionTerritory } from '../lib/governanceService';
import {
  Candidate,
  CivicEntity,
  GeoBounds,
  GLOBAL_COURT_COORDS,
  GovernanceLevel,
  Jurisdiction,
  LevelSubTab,
  VoteRecord,
} from '../types/governance';

export interface MapMarkerNode {
  id: string;
  kind: 'court' | 'territory' | 'entity';
  title: string;
  subtitle: string;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  department?: string;
  description: string;
  lat: number;
  lng: number;
  bounds?: GeoBounds;
  entityId?: string;
  leaderName?: string;
  leaderUid?: string;
}

interface WorldGovernanceMapProps {
  jurisdictions: Jurisdiction[];
  entities: CivicEntity[];
  candidates?: Candidate[];
  votes?: VoteRecord[];
  currentUserUid?: string | null;
  onEnterCourt: (level: GovernanceLevel, scopeId: string, scopeName: string, tab?: LevelSubTab) => void;
  onEnterEntity: (entity: CivicEntity) => void;
  onCreateEntityClick: () => void;
}

function GovernanceMarkerPin({
  node,
  isOpen,
  isPinned,
  isCurrentUserLeader,
  onHoverEnter,
  onHoverLeave,
  onPinClick,
  onEnter,
  onClose,
}: {
  node: MapMarkerNode;
  isOpen: boolean;
  isPinned: boolean;
  isCurrentUserLeader: boolean;
  onHoverEnter: () => void;
  onHoverLeave: () => void;
  onPinClick: () => void;
  onEnter: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isCourt = node.kind === 'court';
  const isTerritory = node.kind === 'territory';

  const pinBg = isCourt ? '#D4AF37' : isTerritory ? '#1E293B' : '#1E3A8A';
  const pinBorder = isCourt ? '#8A6708' : isTerritory ? '#D4AF37' : '#0F172A';
  const pinGlyph = isCourt ? '#111827' : isTerritory ? '#D4AF37' : '#F8FAFC';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: node.lat, lng: node.lng }}
        onClick={onPinClick}
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        title={node.title}
        zIndex={isOpen ? 100 : isCourt ? 50 : 20}
      >
        <Pin
          background={pinBg}
          borderColor={pinBorder}
          glyphColor={pinGlyph}
          scale={node.level === 'global' ? 1.25 : isCourt ? 1.05 : 0.95}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow
          anchor={marker}
          onCloseClick={onClose}
          shouldFocus={false}
          disableAutoPan={!isPinned}
          maxWidth={300}
        >
          <div
            onMouseEnter={onHoverEnter}
            onMouseLeave={onHoverLeave}
            className="p-1.5 text-stone-900 space-y-2 max-w-[270px]"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8A6708]">
              {isCourt ? (
                <Gavel className="w-3.5 h-3.5 shrink-0" />
              ) : isTerritory ? (
                <Compass className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Building2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{node.subtitle}</span>
            </div>
            <h4 className="font-cinzel font-bold text-sm text-stone-900 leading-snug">
              {node.title}
            </h4>
            {node.leaderName && (
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                <Crown className="w-3 h-3 shrink-0" />
                <span>Elected Leader: {node.leaderName}</span>
              </div>
            )}
            <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">
              {node.description}
            </p>
            <div className="text-[11px] text-stone-500 font-mono tabular-nums">
              {node.lat.toFixed(4)}, {node.lng.toFixed(4)}
            </div>
            <button
              type="button"
              onClick={onEnter}
              className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              <span>
                {isCourt
                  ? 'Enter Court'
                  : isTerritory
                  ? isCurrentUserLeader
                    ? 'Pin Court Inside Territory'
                    : 'Enter Territory & Elections'
                  : 'Enter Entity'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function WorldGovernanceMap({
  jurisdictions,
  entities,
  candidates = [],
  votes = [],
  currentUserUid,
  onEnterCourt,
  onEnterEntity,
  onCreateEntityClick,
}: WorldGovernanceMapProps) {
  const placesLib = useMapsLibrary('places');

  const [filterLevel, setFilterLevel] = useState<'all' | GovernanceLevel>('all');
  const [filterKind, setFilterKind] = useState<'all' | 'court' | 'territory' | 'entity'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredTerritoryId, setHoveredTerritoryId] = useState<string | null>(null);

  const hoverCloseTimerRef = useRef<number | null>(null);
  const attemptedResolveRef = useRef<Record<string, boolean>>({});
  const [resolvedBoundsMap, setResolvedBoundsMap] = useState<
    Record<string, { lat: number; lng: number; bounds: GeoBounds; placeId?: string }>
  >({});

  // Auto-resolve any legacy Firestore jurisdiction docs missing territory bounds (e.g. earlier Cairo-pinned docs)
  useEffect(() => {
    if (!placesLib || jurisdictions.length === 0) return;

    const toResolve = jurisdictions.filter(
      (j) =>
        j.level !== 'family' &&
        !j.bounds &&
        !attemptedResolveRef.current[j.id] &&
        !resolvedBoundsMap[j.id]
    );

    if (toResolve.length === 0) return;

    let cancelled = false;
    for (const item of toResolve) {
      attemptedResolveRef.current[item.id] = true;
    }

    (async () => {
      for (const j of toResolve) {
        if (cancelled) return;
        try {
          const parent = jurisdictions.find((p) => p.id === j.parentId);
          const textQuery = parent && parent.level !== 'national' ? `${j.name}, ${parent.name}` : j.name;
          const includedType =
            j.level === 'national' ? 'country' : j.level === 'city' ? 'locality' : undefined;

          const { places } = await placesLib.Place.searchByText({
            textQuery,
            fields: ['id', 'displayName', 'location', 'viewport'],
            ...(includedType ? { includedType } : {}),
            maxResultCount: 1,
          });

          const first = places?.[0];
          if (first?.location && !cancelled) {
            const lat = first.location.lat();
            const lng = first.location.lng();
            const bounds = first.viewport
              ? normalizeBoundsLiteral(first.viewport.toJSON())
              : fallbackBoundsForLevel(lat, lng, j.level);

            setResolvedBoundsMap((prev) => ({
              ...prev,
              [j.id]: { lat, lng, bounds, placeId: first.id },
            }));

            if (currentUserUid) {
              void repairJurisdictionTerritory(j, {
                lat,
                lng,
                bounds,
                placeId: first.id,
                resetCourtIfInvalid: !j.courtPinned,
              });
            }
          }
        } catch {
          // Keep current coordinates if lookup fails
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, jurisdictions, currentUserUid, resolvedBoundsMap]);

  const effectiveJurisdictions = useMemo(
    () =>
      jurisdictions.map((j) => {
        const resolved = resolvedBoundsMap[j.id];
        if (!resolved) return j;
        return {
          ...j,
          lat: resolved.lat,
          lng: resolved.lng,
          bounds: resolved.bounds,
          placeId: resolved.placeId || j.placeId,
        };
      }),
    [jurisdictions, resolvedBoundsMap]
  );

  // Determine current elected leader per (level, scopeId) from paid candidates + votes (>= 1 vote)
  const electedLeaderByScope = useMemo(() => {
    const leaders: Record<string, { uid: string; displayName: string }> = {};
    const scopes = new Set<string>();
    scopes.add('global::global');
    for (const j of effectiveJurisdictions) {
      scopes.add(`${j.level}::${j.id}`);
    }

    for (const key of scopes) {
      const [lvl, sId] = key.split('::');
      const scopeCands = candidates.filter(
        (c) => c.targetType === 'level_leader' && c.level === lvl && c.scopeId === sId
      );
      const tKey = `elec_${lvl}_${sId}`;
      const scopeVotes = votes.filter((v) => v.targetKey === tKey);
      let topVotes = 0;
      let winner: Candidate | undefined;
      for (const c of scopeCands) {
        const cnt = scopeVotes.filter((v) => v.choice === c.uid).length;
        if (cnt > topVotes) {
          topVotes = cnt;
          winner = c;
        }
      }
      if (winner) {
        leaders[key] = { uid: winner.uid, displayName: winner.displayName };
      }
    }
    return leaders;
  }, [effectiveJurisdictions, candidates, votes]);

  const courtNodes: MapMarkerNode[] = useMemo(() => {
    const globalLeader = electedLeaderByScope['global::global'];
    const list: MapMarkerNode[] = [
      {
        id: 'court_global',
        kind: 'court',
        title: 'Global Court of Alselm',
        subtitle: 'Global Court · Sovereign Seat',
        level: 'global',
        scopeId: 'global',
        scopeName: 'Global Commons',
        description:
          'Formed by elected National Leaders; majority vote settles global disputes and enforces Global Majority Law.',
        lat: GLOBAL_COURT_COORDS.lat,
        lng: GLOBAL_COURT_COORDS.lng,
        leaderName: globalLeader?.displayName,
        leaderUid: globalLeader?.uid,
      },
    ];

    for (const j of effectiveJurisdictions) {
      if (j.courtPinned === true) {
        const leader = electedLeaderByScope[`${j.level}::${j.id}`];
        list.push({
          id: `court_${j.id}`,
          kind: 'court',
          title: `${j.name} Court`,
          subtitle: `${j.level.charAt(0).toUpperCase() + j.level.slice(1)} Court`,
          level: j.level,
          scopeId: j.id,
          scopeName: j.name,
          description: `Civic court and council seat for ${j.name} (${j.level} level), pinned inside ${j.name}'s territory.`,
          lat: typeof j.courtLat === 'number' ? j.courtLat : j.lat,
          lng: typeof j.courtLng === 'number' ? j.courtLng : j.lng,
          bounds: j.bounds,
          leaderName: leader?.displayName,
          leaderUid: leader?.uid || j.leaderUid,
        });
      }
    }
    return list;
  }, [effectiveJurisdictions, electedLeaderByScope]);

  const territoryNodes: MapMarkerNode[] = useMemo(() => {
    const list: MapMarkerNode[] = [];
    for (const j of effectiveJurisdictions) {
      if (j.courtPinned === true) continue;
      const leader = electedLeaderByScope[`${j.level}::${j.id}`];
      list.push({
        id: `terr_${j.id}`,
        kind: 'territory',
        title: `${j.name} Territory`,
        subtitle: `${j.level.charAt(0).toUpperCase() + j.level.slice(1)} Territory · Court Unpinned`,
        level: j.level,
        scopeId: j.id,
        scopeName: j.name,
        description: leader
          ? `${leader.displayName} is the elected leader of ${j.name} and can pin this area's Court inside its territory.`
          : `Registered ${j.level} territory for ${j.name}. Once a leader is elected, they will pin its Court inside this territory.`,
        lat: j.lat,
        lng: j.lng,
        bounds: j.bounds,
        leaderName: leader?.displayName,
        leaderUid: leader?.uid,
      });
    }
    return list;
  }, [effectiveJurisdictions, electedLeaderByScope]);

  const entityNodes: MapMarkerNode[] = useMemo(
    () =>
      entities.map((e) => ({
        id: `ent_${e.id}`,
        kind: 'entity',
        title: e.name,
        subtitle: `${e.level.charAt(0).toUpperCase() + e.level.slice(1)} Entity · ${e.department}`,
        level: e.level,
        scopeId: e.scopeId,
        scopeName: e.scopeName,
        department: e.department,
        description: e.description || `${e.department} department entity in ${e.scopeName}.`,
        lat: e.lat,
        lng: e.lng,
        entityId: e.id,
      })),
    [entities]
  );

  const allNodes = useMemo(
    () =>
      [...courtNodes, ...territoryNodes, ...entityNodes].filter((node) => {
        if (filterLevel !== 'all' && node.level !== filterLevel) return false;
        if (filterKind !== 'all' && node.kind !== filterKind) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return (
            node.title.toLowerCase().includes(q) ||
            node.scopeName.toLowerCase().includes(q) ||
            node.subtitle.toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [courtNodes, territoryNodes, entityNodes, filterLevel, filterKind, searchQuery]
  );

  const visibleTerritoryRectangles = useMemo(
    () =>
      effectiveJurisdictions.filter((j) => {
        if (!j.bounds) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          if (!j.name.toLowerCase().includes(q)) return false;
        }
        if (filterLevel === 'all') {
          return (
            j.level === 'national' ||
            hoveredId === `court_${j.id}` ||
            hoveredId === `terr_${j.id}` ||
            pinnedId === `court_${j.id}` ||
            pinnedId === `terr_${j.id}`
          );
        }
        return j.level === filterLevel;
      }),
    [effectiveJurisdictions, filterLevel, searchQuery, hoveredId, pinnedId]
  );

  const handleHoverEnter = useCallback((id: string) => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setHoveredId(id);
  }, []);

  const handleHoverLeave = useCallback(() => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoveredId(null);
    }, 220);
  }, []);

  const handleClose = useCallback(() => {
    setPinnedId(null);
    setHoveredId(null);
  }, []);

  const navigateNode = useCallback(
    (node: MapMarkerNode) => {
      setPinnedId(null);
      setHoveredId(null);
      if (node.kind === 'court') {
        onEnterCourt(node.level, node.scopeId, node.scopeName, 'court');
      } else if (node.kind === 'territory') {
        const targetTab: LevelSubTab =
          currentUserUid && node.leaderUid === currentUserUid ? 'court' : 'leader';
        onEnterCourt(node.level, node.scopeId, node.scopeName, targetTab);
      } else if (node.entityId) {
        const ent = entities.find((item) => item.id === node.entityId);
        if (ent) onEnterEntity(ent);
      }
    },
    [currentUserUid, entities, onEnterCourt, onEnterEntity]
  );

  return (
    <div className="space-y-4">
      {/* Map Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-stone-100 dark:bg-[#131720] border border-stone-200 dark:border-stone-800">
            {(['all', 'court', 'territory', 'entity'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setFilterKind(kind)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filterKind === kind
                    ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {kind === 'all'
                  ? 'All Pins'
                  : kind === 'court'
                  ? 'Courts'
                  : kind === 'territory'
                  ? 'Territories'
                  : 'Entities'}
              </button>
            ))}
          </div>

          <select
            value={filterLevel}
            onChange={(e) => setFilterLevel(e.target.value as 'all' | GovernanceLevel)}
            aria-label="Filter map by governance level"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
          >
            <option value="all">All 5 Levels</option>
            <option value="global">Global Level</option>
            <option value="national">National Level</option>
            <option value="city">City Level</option>
            <option value="district">District Level</option>
            <option value="family">Family Level</option>
          </select>

          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search court, territory, or entity..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3">
          <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
            <span>{courtNodes.length} Courts</span>
            <span aria-hidden="true">·</span>
            <span>{territoryNodes.length} Territories</span>
            <span aria-hidden="true">·</span>
            <span>{entityNodes.length} Entities</span>
          </div>
          <button
            type="button"
            onClick={onCreateEntityClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            Pin New Entity
          </button>
        </div>
      </div>

      {/* Main Google Map Viewport */}
      <div className="relative w-full h-[460px] lg:h-[540px] rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-200 dark:bg-[#131720]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: 30.0, lng: 20.0 }}
          defaultZoom={2.5}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={() => setPinnedId(null)}
          style={{ width: '100%', height: '100%' }}
        >
          {visibleTerritoryRectangles.map((j) => {
            if (!j.bounds) return null;
            const nodeId = j.courtPinned ? `court_${j.id}` : `terr_${j.id}`;
            const isHighlighted =
              hoveredTerritoryId === j.id || hoveredId === nodeId || pinnedId === nodeId;
            return (
              <Rectangle
                key={`rect_${j.id}`}
                bounds={j.bounds}
                strokeColor={j.courtPinned ? '#D4AF37' : '#94A3B8'}
                strokeOpacity={isHighlighted ? 0.95 : 0.65}
                strokeWeight={isHighlighted ? 2.5 : 1.25}
                fillColor={j.courtPinned ? '#D4AF37' : '#64748B'}
                fillOpacity={isHighlighted ? 0.16 : 0.06}
                onMouseOver={() => setHoveredTerritoryId(j.id)}
                onMouseOut={() => setHoveredTerritoryId((prev) => (prev === j.id ? null : prev))}
                onClick={() => setPinnedId(nodeId)}
              />
            );
          })}

          {allNodes.map((node) => {
            const isPinned = pinnedId === node.id;
            const isOpen = isPinned || hoveredId === node.id;
            const isCurrentUserLeader = Boolean(currentUserUid && node.leaderUid === currentUserUid);
            return (
              <GovernanceMarkerPin
                key={node.id}
                node={node}
                isOpen={isOpen}
                isPinned={isPinned}
                isCurrentUserLeader={isCurrentUserLeader}
                onHoverEnter={() => handleHoverEnter(node.id)}
                onHoverLeave={handleHoverLeave}
                onPinClick={() => setPinnedId(node.id)}
                onClose={handleClose}
                onEnter={() => navigateNode(node)}
              />
            );
          })}
        </GoogleMap>
      </div>

      {/* Quick Directory Below Map */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {allNodes.slice(0, 9).map((node) => (
          <div
            key={node.id}
            className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <span className="font-medium text-[#9A740B] dark:text-[#D4AF37]">
                  {node.subtitle}
                </span>
                <span className="font-mono tabular-nums">
                  {node.lat.toFixed(2)}, {node.lng.toFixed(2)}
                </span>
              </div>
              <h4 className="font-cinzel font-semibold text-sm text-stone-900 dark:text-stone-100">
                {node.title}
              </h4>
              <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                {node.description}
              </p>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800/80">
              <button
                type="button"
                onClick={() => setPinnedId(node.id)}
                className="text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors cursor-pointer"
              >
                Focus Pin
              </button>
              <button
                type="button"
                onClick={() => navigateNode(node)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
              >
                <span>Enter</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface EntityLocationPickerMapProps {
  coords: { lat: number; lng: number };
  onChange: (coords: { lat: number; lng: number }) => void;
}

export function EntityLocationPickerMap({ coords, onChange }: EntityLocationPickerMapProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
        <span>Click anywhere on the map to pin the Entity&apos;s exact location</span>
        <span className="font-mono tabular-nums text-[#9A740B] dark:text-[#D4AF37]">
          {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
        </span>
      </div>
      <div className="w-full h-64 rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={coords}
          center={coords}
          defaultZoom={4}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            if (ev.detail.latLng) {
              onChange({ lat: ev.detail.latLng.lat, lng: ev.detail.latLng.lng });
            }
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker position={coords} title="Selected Entity Pin">
            <Pin background="#D4AF37" borderColor="#8A6708" glyphColor="#111827" scale={1.15} />
          </AdvancedMarker>
        </GoogleMap>
      </div>
    </div>
  );
}
