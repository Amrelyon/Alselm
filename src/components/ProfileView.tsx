import { useEffect, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Check, CheckCircle2, Clock, Compass, Copy, Fingerprint, Globe2, Lock, LogOut, MapPin, Receipt, Save, Shield, User, UserMinus, Users, Wallet, XCircle } from 'lucide-react';
import { fallbackBoundsForLevel, isPointInBounds, normalizeBoundsLiteral } from '../lib/geoUtils';
import {
  completeApprovedFamilyJoin,
  confirmTreasuryFundingByReceiver,
  createJurisdiction,
  ensureSeededFamilyDoc,
  getFamilyMemberBreakdown,
  getMemberActivityStatus,
  rejectTreasuryFundingByReceiver,
  repairJurisdictionTerritory,
  requestJoinFamily,
  requestRemoveFamilyMember,
  updateUserProfile,
  voteFamilyJoinRequest,
  voteFamilyRemovalRequest,
} from '../lib/governanceService';
import { generateUniversalId } from '../lib/universalId';
import {
  FamilyJoinRequest,
  FamilyRemovalRequest,
  GeoBounds,
  Jurisdiction,
  PaymentRecord,
  PlatformPaymentConfig,
  TreasuryFunding,
  UserModerationRecord,
  UserProfile,
} from '../types/governance';
import {
  HierarchySelectionResult,
  JurisdictionMapPicker,
  PickerMode,
  SelectedPlaceResult,
} from './JurisdictionMapPicker';
import { UserBadge } from './UserProfileContext';

interface ProfileViewProps {
  userProfile: UserProfile | null;
  userEmail?: string | null;
  allUsers: UserProfile[];
  jurisdictions: Jurisdiction[];
  payments: PaymentRecord[];
  treasuryFundings?: TreasuryFunding[];
  familyJoinRequests: FamilyJoinRequest[];
  familyRemovalRequests: FamilyRemovalRequest[];
  userModerations: UserModerationRecord[];
  aliradaConfig: PlatformPaymentConfig;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function ProfileView({
  userProfile,
  userEmail,
  allUsers,
  jurisdictions,
  payments,
  treasuryFundings = [],
  familyJoinRequests,
  familyRemovalRequests,
  userModerations,
  aliradaConfig,
  onSignIn,
  onSignOut,
}: ProfileViewProps) {
  const placesLib = useMapsLibrary('places');

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [photoURL, setPhotoURL] = useState(userProfile?.photoURL || '');
  const [bio, setBio] = useState(userProfile?.bio || '');
  const [aliradaUid, setAliradaUid] = useState(userProfile?.aliradaUid || '');
  const [countryId, setCountryId] = useState(userProfile?.countryId || '');
  const [cityId, setCityId] = useState(userProfile?.cityId || '');
  const [districtId, setDistrictId] = useState(userProfile?.districtId || '');
  const [familyId, setFamilyId] = useState(userProfile?.familyId || '');

  const [addingLevel, setAddingLevel] = useState<PickerMode | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedUniversalId, setCopiedUniversalId] = useState(false);
  const [copiedAliradaUid, setCopiedAliradaUid] = useState(false);
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [treasuryActionBusyId, setTreasuryActionBusyId] = useState<string | null>(null);
  const [treasuryActionError, setTreasuryActionError] = useState<string | null>(null);

  // Sync form state when user signs in or switches accounts
  useEffect(() => {
    if (!userProfile) return;
    setDisplayName(userProfile.displayName || '');
    setPhotoURL(userProfile.photoURL || '');
    setBio(userProfile.bio || '');
    setAliradaUid(userProfile.aliradaUid || '');
    setCountryId(userProfile.countryId || '');
    setCityId(userProfile.cityId || '');
    setDistrictId(userProfile.districtId || '');
    setFamilyId(userProfile.familyId || '');
  }, [userProfile?.uid, userProfile?.aliradaUid]);

  if (!userProfile) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#D4AF37]/15 text-[#B38714] dark:text-[#D4AF37] flex items-center justify-center mx-auto">
            <User className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="font-cinzel text-2xl font-semibold text-stone-900 dark:text-stone-100">
              Citizen Identity & Belonging
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-300 max-w-md mx-auto leading-relaxed">
              Sign in with Google to configure your Country, City, District, and Family belongings, cast changeable votes, file petitions, and run for office.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const universalId = userProfile.universalId || generateUniversalId(userProfile.uid);
  const currentAliradaUid = (userProfile.aliradaUid || '').trim();

  const handleCopyUniversalId = async () => {
    try {
      await navigator.clipboard.writeText(universalId);
      setCopiedUniversalId(true);
      window.setTimeout(() => setCopiedUniversalId(false), 2000);
    } catch {
      // Clipboard API blocked
    }
  };

  const handleCopyAliradaUid = async () => {
    if (!currentAliradaUid) return;
    try {
      await navigator.clipboard.writeText(currentAliradaUid);
      setCopiedAliradaUid(true);
      window.setTimeout(() => setCopiedAliradaUid(false), 2000);
    } catch {
      // Clipboard API blocked
    }
  };

  const countries = jurisdictions.filter((j) => j.level === 'national');
  const cities = jurisdictions.filter((j) => j.level === 'city' && (!countryId || j.parentId === countryId));
  const districts = jurisdictions.filter((j) => j.level === 'district' && (!cityId || j.parentId === cityId));
  const families = jurisdictions.filter((j) => j.level === 'family' && (!districtId || j.parentId === districtId));

  const lookupGoogleTerritory = async (
    textQuery: string,
    includedType: 'country' | 'locality',
    fallback: { lat: number; lng: number }
  ): Promise<{ lat: number; lng: number; bounds: GeoBounds; placeId?: string }> => {
    const level = includedType === 'country' ? 'national' : 'city';
    const fbBounds = fallbackBoundsForLevel(fallback.lat, fallback.lng, level);
    if (!placesLib) return { ...fallback, bounds: fbBounds };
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
          : fallbackBoundsForLevel(lat, lng, level);
        return { lat, lng, bounds, placeId: first.id };
      }
    } catch {
      // ignore fallback
    }
    return { ...fallback, bounds: fbBounds };
  };

  const findOrCreateJurisdiction = async (
    level: 'national' | 'city' | 'district' | 'family',
    name: string,
    parentId: string,
    lat: number,
    lng: number,
    allowExistingMatch: boolean,
    bounds?: GeoBounds,
    placeId?: string
  ): Promise<{ jurisdiction: Jurisdiction; createdNew: boolean }> => {
    const normalized = name.trim().toLowerCase();
    if (allowExistingMatch) {
      const existing = jurisdictions.find(
        (j) =>
          j.level === level &&
          j.name.trim().toLowerCase() === normalized &&
          (level === 'national' || parentId === 'global' || j.parentId === parentId || j.parentId === 'global')
      );
      if (existing) {
        const resolvedBounds = bounds || fallbackBoundsForLevel(lat, lng, level);
        const centerOutOfBounds = !isPointInBounds({ lat: existing.lat, lng: existing.lng }, resolvedBounds);
        const needsParentRepair =
          parentId !== 'global' && existing.parentId === 'global';
        if (!existing.bounds || centerOutOfBounds || needsParentRepair) {
          const repaired = await repairJurisdictionTerritory(existing, {
            parentId: needsParentRepair ? parentId : undefined,
            lat,
            lng,
            bounds: resolvedBounds,
            placeId,
            resetCourtIfInvalid: centerOutOfBounds,
          });
          return { jurisdiction: repaired, createdNew: false };
        }
        return { jurisdiction: existing, createdNew: false };
      }
    }

    const created = await createJurisdiction({
      level,
      name: name.trim(),
      parentId,
      lat,
      lng,
      bounds,
      placeId,
      uid: userProfile.uid,
    });
    return { jurisdiction: created, createdNew: true };
  };

  const [familyBusy, setFamilyBusy] = useState(false);

  const selectedFamilyObj = jurisdictions.find((f) => f.level === 'family' && f.id === familyId);
  const targetFamilyBreakdown = selectedFamilyObj
    ? getFamilyMemberBreakdown(selectedFamilyObj.id, allUsers, userModerations, userProfile.uid)
    : { allMembers: [], activeMembers: [], inactiveMembers: [], votingPool: [], majorityThreshold: 0 };
  const existingTargetFamilyMembers = targetFamilyBreakdown.allMembers;
  const targetFamilyJoinReq = selectedFamilyObj
    ? familyJoinRequests.find(
        (r) => r.familyId === selectedFamilyObj.id && r.applicantUid === userProfile.uid
      )
    : undefined;
  const requiresMajorityForSelectedFamily = Boolean(
    selectedFamilyObj &&
      selectedFamilyObj.id !== userProfile.familyId &&
      selectedFamilyObj.createdBy !== userProfile.uid &&
      existingTargetFamilyMembers.length > 0 &&
      targetFamilyJoinReq?.status !== 'approved'
  );

  const myFamilyObj = userProfile.familyId
    ? jurisdictions.find((f) => f.level === 'family' && f.id === userProfile.familyId)
    : undefined;
  const myFamilyBreakdown = userProfile.familyId
    ? getFamilyMemberBreakdown(userProfile.familyId, allUsers, userModerations)
    : { allMembers: [], activeMembers: [], inactiveMembers: [], votingPool: [], majorityThreshold: 0 };
  const myActivityStatus = getMemberActivityStatus(userProfile, userModerations);
  const myFamilyPendingRequests = userProfile.familyId
    ? familyJoinRequests.filter(
        (r) => r.familyId === userProfile.familyId && r.status === 'pending'
      )
    : [];
  const myFamilyRemovalRequests = userProfile.familyId
    ? familyRemovalRequests.filter(
        (r) => r.familyId === userProfile.familyId && r.status === 'pending'
      )
    : [];
  const myFamilyMembersCount = Math.max(1, myFamilyBreakdown.votingPool.length);
  const myFamilyMajorityThreshold = Math.floor(myFamilyMembersCount / 2) + 1;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const cObj = jurisdictions.find((c) => c.level === 'national' && c.id === countryId);
      const ciObj = jurisdictions.find((c) => c.level === 'city' && c.id === cityId);
      const dObj = jurisdictions.find((d) => d.level === 'district' && d.id === districtId);
      const fObj = jurisdictions.find((f) => f.level === 'family' && f.id === familyId);

      let nextFamilyId = userProfile.familyId || '';
      let nextFamilyName = userProfile.familyName || '';
      let heldFamilyNotice: string | null = null;

      if (!fObj) {
        nextFamilyId = '';
        nextFamilyName = '';
      } else if (!requiresMajorityForSelectedFamily) {
        if (fObj.createdBy === 'system' && existingTargetFamilyMembers.length === 0) {
          await ensureSeededFamilyDoc(fObj, userProfile.uid);
        }
        nextFamilyId = fObj.id;
        nextFamilyName = fObj.name;
        if (targetFamilyJoinReq?.status === 'approved') {
          await completeApprovedFamilyJoin(targetFamilyJoinReq, userProfile);
        }
      } else {
        heldFamilyNotice = `Saved your other profile details. Joining "${fObj.name}" requires majority approval from its active members (${targetFamilyBreakdown.majorityThreshold} of ${targetFamilyBreakdown.votingPool.length} active · ${targetFamilyBreakdown.inactiveMembers.length} inactive) — click "Request to Join Family" below.`;
      }

      await updateUserProfile(userProfile.uid, {
        displayName: displayName || userProfile.displayName,
        photoURL,
        bio,
        aliradaUid: aliradaUid.trim(),
        countryId: cObj?.id || '',
        countryName: cObj?.name || '',
        cityId: ciObj?.id || '',
        cityName: ciObj?.name || '',
        districtId: dObj?.id || '',
        districtName: dObj?.name || '',
        familyId: nextFamilyId,
        familyName: nextFamilyName,
      });
      setSavedNotice(true);
      setMapNotice(heldFamilyNotice);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleSingleMapConfirm = async (result: SelectedPlaceResult) => {
    if (!addingLevel || addingLevel === 'hierarchy') return;

    if (addingLevel === 'national') {
      const { jurisdiction, createdNew } = await findOrCreateJurisdiction(
        'national',
        result.name,
        'global',
        result.lat,
        result.lng,
        true,
        result.bounds,
        result.placeId
      );
      setCountryId(jurisdiction.id);
      setCityId('');
      setDistrictId('');
      setFamilyId('');
      setMapNotice(
        `${createdNew ? 'Registered' : 'Selected'} Country territory "${jurisdiction.name}" from Google Maps. Click Save Profile to apply.`
      );
    } else if (addingLevel === 'city') {
      let resolvedCountryId = countryId;
      if (result.countryName) {
        const targetCountryLower = result.countryName.trim().toLowerCase();
        const currentCountry = countries.find((c) => c.id === resolvedCountryId);
        if (!currentCountry || currentCountry.name.trim().toLowerCase() !== targetCountryLower) {
          const matchedCountry = countries.find(
            (c) => c.name.trim().toLowerCase() === targetCountryLower
          );
          if (matchedCountry) {
            resolvedCountryId = matchedCountry.id;
            setCountryId(matchedCountry.id);
          } else {
            const cGeo = await lookupGoogleTerritory(result.countryName, 'country', {
              lat: result.lat,
              lng: result.lng,
            });
            const { jurisdiction: countryDoc } = await findOrCreateJurisdiction(
              'national',
              result.countryName,
              'global',
              cGeo.lat,
              cGeo.lng,
              true,
              cGeo.bounds,
              cGeo.placeId
            );
            resolvedCountryId = countryDoc.id;
            setCountryId(countryDoc.id);
          }
        }
      }
      const { jurisdiction, createdNew } = await findOrCreateJurisdiction(
        'city',
        result.name,
        resolvedCountryId || 'global',
        result.lat,
        result.lng,
        true,
        result.bounds,
        result.placeId
      );
      setCityId(jurisdiction.id);
      setDistrictId('');
      setFamilyId('');
      setMapNotice(
        `${createdNew ? 'Registered' : 'Selected'} City territory "${jurisdiction.name}" from Google Maps. Click Save Profile to apply.`
      );
    } else if (addingLevel === 'district') {
      let resolvedCountryId = countryId;
      if (result.countryName) {
        const targetCountryLower = result.countryName.trim().toLowerCase();
        const currentCountry = countries.find((c) => c.id === resolvedCountryId);
        if (!currentCountry || currentCountry.name.trim().toLowerCase() !== targetCountryLower) {
          const matchedCountry = countries.find(
            (c) => c.name.trim().toLowerCase() === targetCountryLower
          );
          if (matchedCountry) {
            resolvedCountryId = matchedCountry.id;
            setCountryId(matchedCountry.id);
          }
        }
      }
      let resolvedCityId = cityId;
      if (result.cityName) {
        const targetCityLower = result.cityName.trim().toLowerCase();
        const currentCity = jurisdictions.find((c) => c.level === 'city' && c.id === resolvedCityId);
        if (!currentCity || currentCity.name.trim().toLowerCase() !== targetCityLower) {
          const matchedCity = jurisdictions.find(
            (c) => c.level === 'city' && c.name.trim().toLowerCase() === targetCityLower
          );
          if (matchedCity) {
            resolvedCityId = matchedCity.id;
            setCityId(matchedCity.id);
            if (matchedCity.parentId !== 'global') {
              resolvedCountryId = matchedCity.parentId;
              setCountryId(matchedCity.parentId);
            }
          } else {
            const ciGeo = await lookupGoogleTerritory(
              result.countryName ? `${result.cityName}, ${result.countryName}` : result.cityName,
              'locality',
              { lat: result.lat, lng: result.lng }
            );
            const { jurisdiction: cityDoc } = await findOrCreateJurisdiction(
              'city',
              result.cityName,
              resolvedCountryId || 'global',
              ciGeo.lat,
              ciGeo.lng,
              true,
              ciGeo.bounds,
              ciGeo.placeId
            );
            resolvedCityId = cityDoc.id;
            setCityId(cityDoc.id);
          }
        }
      }
      const { jurisdiction, createdNew } = await findOrCreateJurisdiction(
        'district',
        result.name,
        resolvedCityId || resolvedCountryId || 'global',
        result.lat,
        result.lng,
        true,
        result.bounds,
        result.placeId
      );
      setDistrictId(jurisdiction.id);
      setFamilyId('');
      setMapNotice(
        `${createdNew ? 'Registered' : 'Selected'} District territory "${jurisdiction.name}" from Google Maps. Click Save Profile to apply.`
      );
    } else if (addingLevel === 'family') {
      const parentId = districtId || cityId || countryId || 'global';
      const { jurisdiction } = await findOrCreateJurisdiction(
        'family',
        result.name,
        parentId,
        result.lat,
        result.lng,
        false,
        result.bounds
      );
      setFamilyId(jurisdiction.id);
      setMapNotice(
        `Registered Family "${jurisdiction.name}" with your selected map pin. Click Save Profile to apply.`
      );
    }

    setAddingLevel(null);
  };

  const handleHierarchyMapConfirm = async (result: HierarchySelectionResult) => {
    let nextCountryId = countryId;
    let nextCityId = cityId;
    let nextDistrictId = districtId;
    const summaryParts: string[] = [];

    if (result.country) {
      const { jurisdiction } = await findOrCreateJurisdiction(
        'national',
        result.country.name,
        'global',
        result.country.lat,
        result.country.lng,
        true,
        result.country.bounds,
        result.country.placeId
      );
      nextCountryId = jurisdiction.id;
      summaryParts.push(jurisdiction.name);
    }

    if (result.city) {
      const { jurisdiction } = await findOrCreateJurisdiction(
        'city',
        result.city.name,
        nextCountryId || 'global',
        result.city.lat,
        result.city.lng,
        true,
        result.city.bounds,
        result.city.placeId
      );
      nextCityId = jurisdiction.id;
      summaryParts.push(jurisdiction.name);
    }

    if (result.district) {
      const { jurisdiction } = await findOrCreateJurisdiction(
        'district',
        result.district.name,
        nextCityId || nextCountryId || 'global',
        result.district.lat,
        result.district.lng,
        true,
        result.district.bounds,
        result.district.placeId
      );
      nextDistrictId = jurisdiction.id;
      summaryParts.push(jurisdiction.name);
    }

    if (result.country) setCountryId(nextCountryId);
    if (result.city) setCityId(nextCityId);
    if (result.district) setDistrictId(nextDistrictId);
    setFamilyId('');

    setAddingLevel(null);
    if (summaryParts.length > 0) {
      setMapNotice(
        `Applied territories from Google Maps: ${summaryParts.join(' → ')}. Now select or add your Family pin and click Save Profile.`
      );
    }
  };

  const selectedCountry = jurisdictions.find((j) => j.id === countryId);
  const selectedCity = jurisdictions.find((j) => j.id === cityId);
  const selectedDistrict = jurisdictions.find((j) => j.id === districtId);

  const parentForPicker =
    addingLevel === 'city'
      ? selectedCountry
      : addingLevel === 'district'
      ? selectedCity || selectedCountry
      : addingLevel === 'family'
      ? selectedDistrict || selectedCity || selectedCountry
      : undefined;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200 dark:border-stone-800">
        <div className="flex items-center gap-4">
          {photoURL || userProfile.photoURL ? (
            <img
              src={photoURL || userProfile.photoURL}
              alt={userProfile.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border border-[#D4AF37]/50"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center font-cinzel text-xl font-bold text-[#B38714] dark:text-[#D4AF37]">
              {userProfile.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="font-cinzel text-2xl font-semibold text-stone-900 dark:text-stone-100">
              {userProfile.displayName}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {userEmail || 'Verified Google Citizen'} · Level 5 Global Citizen
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <div className="flex items-center gap-2">
                <Fingerprint className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="text-stone-500 dark:text-stone-400">Universal ID:</span>
                <span className="font-mono font-semibold tracking-wider text-[#9A740B] dark:text-[#D4AF37] tabular-nums notranslate" translate="no">
                  {universalId}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyUniversalId()}
                  aria-label="Copy Universal ID"
                  className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-[#9A740B] dark:hover:text-[#D4AF37] cursor-pointer"
                >
                  {copiedUniversalId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedUniversalId ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Wallet className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span className="text-stone-500 dark:text-stone-400">Alirada UID:</span>
                {currentAliradaUid ? (
                  <>
                    <span className="font-mono font-semibold tracking-wider text-stone-800 dark:text-stone-200 tabular-nums notranslate" translate="no">
                      {currentAliradaUid}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyAliradaUid()}
                      aria-label="Copy Alirada UID"
                      className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-[#9A740B] dark:hover:text-[#D4AF37] cursor-pointer"
                    >
                      {copiedAliradaUid ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedAliradaUid ? 'Copied' : 'Copy'}</span>
                    </button>
                  </>
                ) : (
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Not added yet (required to pay or get paid)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>

      <form onSubmit={handleSaveProfile} className="space-y-6">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-5">
          <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
            Personal Details & Avatar
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Profile Picture URL
              </label>
              <input
                type="url"
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Universal ID (Assigned at Registration)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={universalId}
                  readOnly
                  className="w-full px-3.5 py-2 text-sm font-mono tracking-wider rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#0B0D12]/80 text-[#9A740B] dark:text-[#D4AF37] select-all focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyUniversalId()}
                  className="px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0 cursor-pointer"
                >
                  {copiedUniversalId ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
                Alirada UID Number (Required to Pay or Get Paid)
              </label>
              <input
                type="text"
                value={aliradaUid}
                onChange={(e) => setAliradaUid(e.target.value)}
                placeholder="e.g. UID-1234"
                maxLength={64}
                className="w-full px-3.5 py-2 text-sm font-mono tracking-wider rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                Required to pay candidacy fees, fund leaders, or get paid as a leader via Alirada.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
              Civic Bio / Role Statement
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share your civic focus across your levels..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                Your 5 Governance Levels of Belonging
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Register your Country, City, and District directly via Google Maps, then add your Family by clicking its pin location on the map.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAddingLevel(addingLevel === 'hierarchy' ? null : 'hierarchy')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Locate via Google Maps</span>
              </button>
              <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-[#9A740B] dark:text-[#D4AF37]">
                <Globe2 className="w-4 h-4" />
                <span>Global Included</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Country */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                  1. Country (National Level)
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLevel('national')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <MapPin className="w-3 h-3" /> Google Map
                </button>
              </div>
              <select
                value={countryId}
                onChange={(e) => {
                  setCountryId(e.target.value);
                  setCityId('');
                  setDistrictId('');
                  setFamilyId('');
                }}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Select Country...</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* City */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                  2. City (City Level)
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLevel('city')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <MapPin className="w-3 h-3" /> Google Map
                </button>
              </div>
              <select
                value={cityId}
                onChange={(e) => {
                  setCityId(e.target.value);
                  setDistrictId('');
                  setFamilyId('');
                }}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Select City...</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* District */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                  3. District (District Level)
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLevel('district')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <MapPin className="w-3 h-3" /> Google Map
                </button>
              </div>
              <select
                value={districtId}
                onChange={(e) => {
                  setDistrictId(e.target.value);
                  setFamilyId('');
                }}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Select District...</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Family */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                  4. Family (Family Level)
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLevel('family')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <MapPin className="w-3 h-3" /> Pick Pin on Map
                </button>
              </div>
              <select
                value={familyId}
                onChange={(e) => setFamilyId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Select Family...</option>
                {families.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {addingLevel && (
            <JurisdictionMapPicker
              key={addingLevel}
              mode={addingLevel}
              parentJurisdiction={parentForPicker}
              onCancel={() => setAddingLevel(null)}
              onConfirmSingle={handleSingleMapConfirm}
              onConfirmHierarchy={handleHierarchyMapConfirm}
            />
          )}

          {selectedFamilyObj && requiresMajorityForSelectedFamily && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Family Group Active-Member Majority Required — {selectedFamilyObj.name}</span>
                </div>
                <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                  Need {targetFamilyBreakdown.majorityThreshold} / {targetFamilyBreakdown.votingPool.length}{' '}
                  {targetFamilyBreakdown.activeMembers.length > 0 ? 'active members' : 'members'} (
                  {targetFamilyBreakdown.activeMembers.length} active ·{' '}
                  {targetFamilyBreakdown.inactiveMembers.length} inactive)
                </span>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Once a Family group is created, new citizens can only join after most of its <strong>active</strong> group members accept their request.
              </p>

              {/* Show active vs inactive members in selected target Family */}
              <div className="flex flex-wrap gap-2">
                {existingTargetFamilyMembers.map((member) => {
                  const status = getMemberActivityStatus(member, userModerations);
                  return (
                    <div
                      key={member.uid}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#0B0D12] text-xs"
                    >
                      <UserBadge
                        uid={member.uid}
                        displayName={member.displayName}
                        photoURL={member.photoURL}
                        size="xs"
                      />
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                          status.active
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            status.active ? 'bg-emerald-500' : 'bg-stone-400'
                          }`}
                        />
                        {status.statusLabel} ({status.detail})
                      </span>
                    </div>
                  );
                })}
              </div>

              {targetFamilyJoinReq?.status === 'pending' ? (
                <div className="text-xs font-medium text-[#9A740B] dark:text-[#D4AF37]">
                  Join request pending: {targetFamilyJoinReq.approvals.length} accept ·{' '}
                  {targetFamilyJoinReq.rejections.length} reject (threshold:{' '}
                  {targetFamilyBreakdown.majorityThreshold} of {targetFamilyBreakdown.votingPool.length}{' '}
                  {targetFamilyBreakdown.activeMembers.length > 0 ? 'active members' : 'members'})
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {targetFamilyJoinReq?.status === 'rejected' && (
                    <span className="text-xs text-red-600 dark:text-red-400">
                      Your previous request was declined by majority vote. You can request again.
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={familyBusy}
                    onClick={async () => {
                      setFamilyBusy(true);
                      try {
                        await requestJoinFamily({
                          family: selectedFamilyObj,
                          applicant: userProfile,
                          existingFamilyMembers: existingTargetFamilyMembers,
                          activeFamilyMembersCount: targetFamilyBreakdown.votingPool.length,
                        });
                        setMapNotice(
                          `Join request sent to ${selectedFamilyObj.name} (${targetFamilyBreakdown.activeMembers.length} active · ${targetFamilyBreakdown.inactiveMembers.length} inactive).`
                        );
                      } finally {
                        setFamilyBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                  >
                    <Users className="w-3.5 h-3.5" />
                    {familyBusy ? 'Sending Request...' : 'Request to Join Family'}
                  </button>
                </div>
              )}
            </div>
          )}

          {mapNotice && (
            <div className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2.5 text-xs text-[#8A6708] dark:text-[#F4E7C1]">
              {mapNotice}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <Shield className="w-4 h-4 text-[#D4AF37]" />
              <span>Your voting eligibility in National, City, District & Family elections follows these selections.</span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving...' : savedNotice ? 'Profile Saved' : 'Save Profile'}
            </button>
          </div>
        </div>
      </form>

      {/* Current Family Members (Active vs Inactive) & Removal Votes */}
      {userProfile.familyId && myFamilyObj && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                {userProfile.familyName || myFamilyObj.name} — Member Activity &amp; Removal Governance
              </h3>
            </div>
            <div className="text-xs font-mono text-stone-500 dark:text-stone-400">
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                {myFamilyBreakdown.activeMembers.length} Active
              </span>{' '}
              ·{' '}
              <span>{myFamilyBreakdown.inactiveMembers.length} Inactive</span> · Majority:{' '}
              {myFamilyMajorityThreshold}/{myFamilyMembersCount} active
            </div>
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400">
            Citizens with recent platform activity (within 7 days, not blocked/frozen) count as <strong>Active</strong>. Most active members can accept new joiners or remove any member.
          </p>

          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {myFamilyBreakdown.allMembers.map((member) => {
              const status = getMemberActivityStatus(member, userModerations);
              const pendingRemoval = myFamilyRemovalRequests.find((r) => r.targetUid === member.uid);
              const votedRemove = pendingRemoval?.approvals.includes(userProfile.uid);
              const votedKeep = pendingRemoval?.rejections.includes(userProfile.uid);
              const activeVoterUids = myFamilyBreakdown.activeMembers.map((m) => m.uid);
              const removalPoolCount = Math.max(1, activeVoterUids.length);
              const removalThreshold = Math.floor(removalPoolCount / 2) + 1;

              return (
                <div
                  key={member.uid}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <UserBadge
                        uid={member.uid}
                        displayName={member.displayName}
                        photoURL={member.photoURL}
                        subtitle={member.universalId || generateUniversalId(member.uid)}
                        size="md"
                      />
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          status.active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            status.active ? 'bg-emerald-500' : 'bg-stone-400'
                          }`}
                        />
                        {status.statusLabel} · {status.detail}
                      </span>
                    </div>
                    {pendingRemoval && (
                      <div className="text-xs text-amber-700 dark:text-amber-300">
                        Removal motion open by {pendingRemoval.initiatedByName}:{' '}
                        {pendingRemoval.approvals.length}/{removalThreshold} active votes to remove ·{' '}
                        {pendingRemoval.rejections.length} keep
                      </div>
                    )}
                  </div>

                  {member.uid !== userProfile.uid && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pendingRemoval ? (
                        <>
                          <button
                            type="button"
                            disabled={familyBusy || !myActivityStatus.active}
                            onClick={async () => {
                              setFamilyBusy(true);
                              try {
                                await voteFamilyRemovalRequest({
                                  request: pendingRemoval,
                                  voter: userProfile,
                                  approveRemoval: true,
                                  activeFamilyMemberUids: activeVoterUids,
                                });
                              } finally {
                                setFamilyBusy(false);
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                              votedRemove
                                ? 'bg-red-600 text-white'
                                : 'border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10'
                            }`}
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            {votedRemove ? 'Voted Remove' : 'Vote Remove'}
                          </button>
                          <button
                            type="button"
                            disabled={familyBusy || !myActivityStatus.active}
                            onClick={async () => {
                              setFamilyBusy(true);
                              try {
                                await voteFamilyRemovalRequest({
                                  request: pendingRemoval,
                                  voter: userProfile,
                                  approveRemoval: false,
                                  activeFamilyMemberUids: activeVoterUids,
                                });
                              } finally {
                                setFamilyBusy(false);
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                              votedKeep
                                ? 'bg-emerald-600 text-white'
                                : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {votedKeep ? 'Voted Keep' : 'Keep'}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={familyBusy || !myActivityStatus.active}
                          onClick={async () => {
                            setFamilyBusy(true);
                            try {
                              await requestRemoveFamilyMember({
                                family: myFamilyObj,
                                targetMember: member,
                                actor: userProfile,
                                activeFamilyMemberUids: activeVoterUids,
                              });
                            } finally {
                              setFamilyBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          Propose Removal
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Family Join Requests (for current active Family members to vote) */}
      {userProfile.familyId && myFamilyPendingRequests.length > 0 && (
        <div className="rounded-xl border border-[#D4AF37]/40 bg-white dark:bg-[#131720] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                Pending Join Requests for {userProfile.familyName || 'Your Family'}
              </h3>
            </div>
            <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
              Active majority threshold: {myFamilyMajorityThreshold} / {myFamilyMembersCount} active
            </span>
          </div>

          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {myFamilyPendingRequests.map((req) => {
              const iApproved = req.approvals.includes(userProfile.uid);
              const iRejected = req.rejections.includes(userProfile.uid);
              const applicantProfile = allUsers.find((u) => u.uid === req.applicantUid);
              const activeVoterUids = myFamilyBreakdown.activeMembers.map((m) => m.uid);
              return (
                <div
                  key={req.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <UserBadge
                      uid={req.applicantUid}
                      displayName={applicantProfile?.displayName || req.applicantName}
                      photoURL={applicantProfile?.photoURL || req.applicantPhoto}
                      subtitle={
                        req.applicantUniversalId || generateUniversalId(req.applicantUid)
                      }
                      size="md"
                    />
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      Active approvals: {req.approvals.length} · Rejections: {req.rejections.length} (Need{' '}
                      {myFamilyMajorityThreshold} of {myFamilyMembersCount}{' '}
                      {myFamilyBreakdown.activeMembers.length > 0 ? 'active members' : 'members'})
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={familyBusy || !myActivityStatus.active}
                      onClick={async () => {
                        setFamilyBusy(true);
                        try {
                          await voteFamilyJoinRequest({
                            request: req,
                            voter: userProfile,
                            accept: true,
                            activeFamilyMemberUids: activeVoterUids,
                            fallbackMembersCount: myFamilyBreakdown.allMembers.length,
                          });
                        } finally {
                          setFamilyBusy(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        iApproved
                          ? 'bg-emerald-600 text-white'
                          : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {iApproved ? 'Accepted' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      disabled={familyBusy || !myActivityStatus.active}
                      onClick={async () => {
                        setFamilyBusy(true);
                        try {
                          await voteFamilyJoinRequest({
                            request: req,
                            voter: userProfile,
                            accept: false,
                            activeFamilyMemberUids: activeVoterUids,
                            fallbackMembersCount: myFamilyBreakdown.allMembers.length,
                          });
                        } finally {
                          setFamilyBusy(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                        iRejected
                          ? 'bg-red-600 text-white'
                          : 'border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/10'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {iRejected ? 'Rejected' : 'Reject'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Payment Receipts (Alirada C2P & Quick-Pay Treasury) */}
      {(() => {
        const candidacyPayments = payments.filter((p) => p.purpose !== 'leader_treasury');
        const myTreasuryEntries = treasuryFundings.filter(
          (f) => f.funderUid === userProfile.uid || f.leaderUid === userProfile.uid
        );
        const pendingForReceiverCount = myTreasuryEntries.filter(
          (f) => f.leaderUid === userProfile.uid && f.status === 'PENDING'
        ).length;

        return (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-cinzel text-lg font-semibold text-stone-900 dark:text-stone-100">
                  Platform Payment Receipts (Alirada)
                </h3>
              </div>
              {pendingForReceiverCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Clock className="w-3.5 h-3.5" />
                  {pendingForReceiverCount} awaiting your Receiver confirmation
                </span>
              )}
            </div>

            {treasuryActionError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
                {treasuryActionError}
              </div>
            )}

            {candidacyPayments.length === 0 && myTreasuryEntries.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                No payments recorded yet. Run as a leader candidate ({aliradaConfig.pointsAmount} pts via Alirada) or fund an elected leader&apos;s Treasury to see your receipts and confirmations here.
              </p>
            ) : (
              <div className="space-y-4">
                {myTreasuryEntries.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-500 dark:text-stone-400">
                      Leader Treasury Transfers (Confirmed Exclusively by Receiver)
                    </div>
                    <div className="divide-y divide-stone-200 dark:divide-stone-800 rounded-lg border border-stone-200 dark:border-stone-800 px-3">
                      {myTreasuryEntries.map((entry) => {
                        const iAmReceiver = entry.leaderUid === userProfile.uid;
                        const statusLabel =
                          entry.status === 'COMPLETED'
                            ? 'Confirmed by Receiver'
                            : entry.status === 'REJECTED'
                            ? 'Rejected / Voided'
                            : 'Pending Receiver Confirmation';
                        const statusColor =
                          entry.status === 'COMPLETED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : entry.status === 'REJECTED'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-300';

                        return (
                          <div key={entry.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-stone-900 dark:text-stone-100">
                                  {iAmReceiver
                                    ? `Received from ${entry.funderName}`
                                    : `Sent to Leader ${entry.leaderName}`}
                                </span>
                                <span className="text-xs text-stone-500 dark:text-stone-400">
                                  · {entry.scopeName} ({entry.level})
                                </span>
                                <span className={`text-[11px] font-semibold ${statusColor}`}>
                                  · {statusLabel}
                                </span>
                              </div>
                              <div className="text-xs font-mono text-stone-500 dark:text-stone-400 break-all">
                                Ref: {entry.orderNumber || entry.transactionId} · Funder UID: {entry.funderAliradaUid}
                                {entry.leaderAliradaUid ? ` → Target UID: ${entry.leaderAliradaUid}` : ''}
                              </div>
                              {entry.note && (
                                <div className="text-xs text-stone-600 dark:text-stone-300">{entry.note}</div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span className="font-mono font-semibold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                                {entry.amountPts.toLocaleString()} PTS
                              </span>
                              {iAmReceiver && entry.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={treasuryActionBusyId === entry.id}
                                    onClick={async () => {
                                      setTreasuryActionBusyId(entry.id);
                                      setTreasuryActionError(null);
                                      try {
                                        await confirmTreasuryFundingByReceiver({
                                          funding: entry,
                                          receiver: userProfile,
                                        });
                                      } catch (err) {
                                        setTreasuryActionError(
                                          err instanceof Error ? err.message : 'Unable to confirm payment.'
                                        );
                                      } finally {
                                        setTreasuryActionBusyId(null);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {treasuryActionBusyId === entry.id ? 'Confirming...' : 'Confirm Receipt'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={treasuryActionBusyId === entry.id}
                                    onClick={async () => {
                                      setTreasuryActionBusyId(entry.id);
                                      setTreasuryActionError(null);
                                      try {
                                        await rejectTreasuryFundingByReceiver({
                                          funding: entry,
                                          actor: userProfile,
                                          rejectionNote: 'Not confirmed by Receiver.',
                                        });
                                      } catch (err) {
                                        setTreasuryActionError(
                                          err instanceof Error ? err.message : 'Unable to reject payment.'
                                        );
                                      } finally {
                                        setTreasuryActionBusyId(null);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-semibold text-xs cursor-pointer disabled:opacity-50"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {candidacyPayments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-500 dark:text-stone-400">
                      Candidacy &amp; Platform Service Receipts
                    </div>
                    <div className="divide-y divide-stone-200 dark:divide-stone-800 rounded-lg border border-stone-200 dark:border-stone-800 px-3">
                      {candidacyPayments.map((p) => (
                        <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                          <div>
                            <div className="font-medium text-stone-900 dark:text-stone-100">
                              {p.purpose === 'candidacy_fee'
                                ? 'Annual Leader Candidacy Fee'
                                : p.purpose === 'force_funding'
                                ? 'Force Funding Contribution'
                                : 'Platform Service Payment'}{' '}
                              · {p.level}
                            </div>
                            <div className="text-xs font-mono text-stone-500 dark:text-stone-400">
                              Alirada Ref: {p.aliradaOrderNumber || p.orderId || p.externalOrderId || p.id}
                              {p.aliradaRefCode ? ` · ${p.aliradaRefCode}` : ''}
                            </div>
                          </div>
                          <div className="font-mono font-semibold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                            {p.amountUsd} PTS
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
