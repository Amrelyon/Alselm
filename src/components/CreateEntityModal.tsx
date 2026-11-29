import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { createEntity } from '../lib/governanceService';
import {
  CivicEntity,
  DEPARTMENTS,
  DepartmentName,
  GovernanceLevel,
  Jurisdiction,
  LEVEL_ORDER,
  LEVEL_SPECS,
  UserProfile,
} from '../types/governance';
import { EntityLocationPickerMap } from './WorldGovernanceMap';

interface CreateEntityModalProps {
  open: boolean;
  onClose: () => void;
  defaultLevel?: GovernanceLevel;
  defaultScopeId?: string;
  currentUser: UserProfile | null;
  jurisdictions: Jurisdiction[];
  blockedGroupIds?: Set<string>;
  isUserRestricted?: boolean;
  onCreated: (entity: CivicEntity) => void;
}

export function CreateEntityModal({
  open,
  onClose,
  defaultLevel = 'global',
  defaultScopeId,
  currentUser,
  jurisdictions,
  blockedGroupIds,
  isUserRestricted = false,
  onCreated,
}: CreateEntityModalProps) {
  const [level, setLevel] = useState<GovernanceLevel>(defaultLevel);
  const [department, setDepartment] = useState<DepartmentName>('Govern');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scopeId, setScopeId] = useState(defaultScopeId || 'global');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 46.2044, lng: 6.1432 });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const availableScopes =
    level === 'global'
      ? [{ id: 'global', name: 'Global Commons', lat: 46.2044, lng: 6.1432 }]
      : jurisdictions
          .filter((j) => j.level === level)
          .map((j) => ({ id: j.id, name: j.name, lat: j.lat, lng: j.lng }));

  const resolvedScope = availableScopes.find((s) => s.id === scopeId) || availableScopes[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setError('Please sign in with Google to create and pin an entity.');
      return;
    }
    if (isUserRestricted) {
      setError('Your account is currently blocked or frozen by the Admin Panel.');
      return;
    }
    if (!name.trim() || !resolvedScope) {
      setError('Enter an entity name and select its jurisdiction.');
      return;
    }
    if (blockedGroupIds?.has(resolvedScope.id)) {
      setError(`"${resolvedScope.name}" is currently blocked by the Admin Panel.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const entity = await createEntity({
        name,
        description,
        level,
        scopeId: resolvedScope.id,
        scopeName: resolvedScope.name,
        department,
        lat: coords.lat,
        lng: coords.lng,
        creator: currentUser,
      });
      setName('');
      setDescription('');
      onCreated(entity);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create entity.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-[#131720] border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <h3 className="font-cinzel text-base sm:text-lg font-semibold text-stone-900 dark:text-stone-100 truncate">
              Create & Pin New Entity on World Map
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Governance Level
              </label>
              <select
                value={level}
                onChange={(e) => {
                  const lvl = e.target.value as GovernanceLevel;
                  setLevel(lvl);
                  if (lvl === 'global') {
                    setScopeId('global');
                    setCoords({ lat: 46.2044, lng: 6.1432 });
                  } else {
                    const first = jurisdictions.find((j) => j.level === lvl);
                    if (first) {
                      setScopeId(first.id);
                      setCoords({ lat: first.lat, lng: first.lng });
                    }
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {LEVEL_ORDER.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {LEVEL_SPECS[lvl].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Jurisdiction Scope
              </label>
              <select
                value={resolvedScope?.id || ''}
                onChange={(e) => {
                  setScopeId(e.target.value);
                  const found = availableScopes.find((s) => s.id === e.target.value);
                  if (found) setCoords({ lat: found.lat, lng: found.lng });
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {availableScopes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value as DepartmentName)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
              Entity Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Westminster Civic Education Guild"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
              Charter & Purpose
            </label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe how members collaborate and elect the Entity Leader..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>

          <EntityLocationPickerMap coords={coords} department={department} onChange={setCoords} />

          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-600 dark:text-stone-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Pinning Entity...' : 'Create & Pin Entity on Map'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
