import { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  Compass,
  Globe,
  Home,
  Landmark,
  Layers,
  Map as MapIcon,
  MapPin,
  Moon,
  Sun,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { CreateEntityModal } from './components/CreateEntityModal';
import { EntityWorkspace } from './components/EntityWorkspace';
import { GoogleTranslator } from './components/GoogleTranslator';
import { LevelGovernanceView } from './components/LevelGovernanceView';
import { ParticipationDirector } from './components/ParticipationDirector';
import { PlatformGuideView } from './components/PlatformGuideView';
import { ProfileView } from './components/ProfileView';
import { WorldGovernanceMap } from './components/WorldGovernanceMap';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { ensureUserProfile, markNotificationRead } from './lib/governanceService';
import { generateUniversalId } from './lib/universalId';
import {
  Candidate,
  CivicEntity,
  EntityMembership,
  ForceMember,
  GovernanceLevel,
  Jurisdiction,
  LEVEL_ORDER,
  LEVEL_SPECS,
  LevelSubTab,
  NotificationItem,
  PaymentRecord,
  Proposal,
  SEED_ENTITIES,
  SEED_JURISDICTIONS,
  UserProfile,
  VoteRecord,
} from './types/governance';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

type ActiveRoute =
  | { view: 'map' }
  | { view: 'director' }
  | { view: 'guide' }
  | { view: 'profile' }
  | { view: 'notifications' }
  | { view: 'level'; level: GovernanceLevel; scopeId: string; scopeName: string; tab: LevelSubTab }
  | { view: 'entity'; entityId: string };

const LEVEL_ICONS: Record<GovernanceLevel, typeof Globe> = {
  global: Globe,
  national: Landmark,
  city: MapPin,
  district: Layers,
  family: Home,
};

export default function App() {
  const [darkMode, setDarkMode] = useState(true);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [dbJurisdictions, setDbJurisdictions] = useState<Jurisdiction[]>([]);
  const [dbEntities, setDbEntities] = useState<CivicEntity[]>([]);
  const [entityMembers, setEntityMembers] = useState<EntityMembership[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [votes, setVotes] = useState<VoteRecord[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [forceMembers, setForceMembers] = useState<ForceMember[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [route, setRoute] = useState<ActiveRoute>({ view: 'map' });
  const [createEntityOpen, setCreateEntityOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<'levels' | 'translate' | null>(null);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Maps quota banner listener
  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          const profile = await ensureUserProfile({
            uid: fbUser.uid,
            displayName: fbUser.displayName,
            email: fbUser.email,
            photoURL: fbUser.photoURL,
          });
          setUserProfile(profile);
        } catch (err) {
          console.error(err);
        }
      } else {
        setUserProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Public governance streams (scoped to match Firestore security rule constraints)
  useEffect(() => {
    const ALL_LEVELS: GovernanceLevel[] = ['global', 'national', 'city', 'district', 'family'];
    const JURISDICTION_LEVELS: Array<Jurisdiction['level']> = ['national', 'city', 'district', 'family'];
    const MEMBERSHIP_STATUSES: Array<EntityMembership['status']> = ['pending', 'invited', 'approved', 'rejected'];
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'jurisdictions'), where('level', 'in', JURISDICTION_LEVELS)),
        (snap) => setDbJurisdictions(snap.docs.map((d) => d.data() as Jurisdiction)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'jurisdictions')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'entities'), where('level', 'in', ALL_LEVELS)),
        (snap) => setDbEntities(snap.docs.map((d) => d.data() as CivicEntity)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'entities')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'entityMembers'), where('status', 'in', MEMBERSHIP_STATUSES)),
        (snap) => setEntityMembers(snap.docs.map((d) => d.data() as EntityMembership)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'entityMembers')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'candidates'), where('level', 'in', ALL_LEVELS)),
        (snap) => setCandidates(snap.docs.map((d) => d.data() as Candidate)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'candidates')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'votes'), where('level', 'in', ALL_LEVELS)),
        (snap) => setVotes(snap.docs.map((d) => d.data() as VoteRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'votes')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'proposals'), where('level', 'in', ALL_LEVELS)),
        (snap) => {
          const toMs = (ts: unknown) => {
            if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
              return (ts as { toMillis: () => number }).toMillis();
            }
            const parsed = Date.parse(String(ts || ''));
            return Number.isFinite(parsed) ? parsed : 0;
          };
          const list = snap.docs.map((d) => d.data() as Proposal);
          list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
          setProposals(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'proposals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'forceMembers'), where('level', 'in', ALL_LEVELS)),
        (snap) => setForceMembers(snap.docs.map((d) => d.data() as ForceMember)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'forceMembers')
      )
    );

    return () => unsubs.forEach((u) => u());
  }, []);

  // Authenticated streams (users directory, owner payments, recipient notifications)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setAllUsers([]);
      setPayments([]);
      setNotifications([]);
      return;
    }

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'users'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as UserProfile);
          setAllUsers(list);
          const mine = list.find((u) => u.uid === firebaseUser.uid);
          if (mine) setUserProfile(mine);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'payments'), where('uid', '==', firebaseUser.uid)),
        (snap) => setPayments(snap.docs.map((d) => d.data() as PaymentRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientUid', '==', firebaseUser.uid)),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as NotificationItem)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [authReady, firebaseUser]);

  // Merge seed jurisdictions & entities with Firestore docs cleanly
  const jurisdictionsMap: Record<string, Jurisdiction> = {};
  for (const j of SEED_JURISDICTIONS) jurisdictionsMap[j.id] = j;
  for (const j of dbJurisdictions) jurisdictionsMap[j.id] = j;
  const jurisdictions = Object.values(jurisdictionsMap);

  const entitiesMap: Record<string, CivicEntity> = {};
  for (const e of SEED_ENTITIES) entitiesMap[e.id] = e;
  for (const e of dbEntities) entitiesMap[e.id] = e;
  const entities = Object.values(entitiesMap);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const getDefaultScopeForLevel = (level: GovernanceLevel): { scopeId: string; scopeName: string } => {
    if (level === 'global') return { scopeId: 'global', scopeName: 'Global Commons' };
    if (level === 'national') {
      if (userProfile?.countryId && userProfile?.countryName) {
        return { scopeId: userProfile.countryId, scopeName: userProfile.countryName };
      }
      const first = jurisdictions.find((j) => j.level === 'national');
      return first ? { scopeId: first.id, scopeName: first.name } : { scopeId: 'country_uk', scopeName: 'United Kingdom' };
    }
    if (level === 'city') {
      if (userProfile?.cityId && userProfile?.cityName) {
        return { scopeId: userProfile.cityId, scopeName: userProfile.cityName };
      }
      const first = jurisdictions.find((j) => j.level === 'city');
      return first ? { scopeId: first.id, scopeName: first.name } : { scopeId: 'city_london', scopeName: 'London' };
    }
    if (level === 'district') {
      if (userProfile?.districtId && userProfile?.districtName) {
        return { scopeId: userProfile.districtId, scopeName: userProfile.districtName };
      }
      const first = jurisdictions.find((j) => j.level === 'district');
      return first ? { scopeId: first.id, scopeName: first.name } : { scopeId: 'district_westminster', scopeName: 'Westminster' };
    }
    if (userProfile?.familyId && userProfile?.familyName) {
      return { scopeId: userProfile.familyId, scopeName: userProfile.familyName };
    }
    const first = jurisdictions.find((j) => j.level === 'family');
    return first ? { scopeId: first.id, scopeName: first.name } : { scopeId: 'family_sterling', scopeName: 'Sterling Household' };
  };

  const navigateToLevel = (level: GovernanceLevel, tab: LevelSubTab = 'overview', customScopeId?: string, customScopeName?: string) => {
    const def = getDefaultScopeForLevel(level);
    setRoute({
      view: 'level',
      level,
      scopeId: customScopeId || def.scopeId,
      scopeName: customScopeName || def.scopeName,
      tab,
    });
    setMobileMenuOpen(null);
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in error:', err);
    }
  };

  const activeEntity = route.view === 'entity' ? entities.find((e) => e.id === route.entityId) : undefined;

  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'places', 'geocoding']} language="en" region="US">
      <div className="min-h-[100dvh] flex flex-col md:flex-row overflow-x-clip bg-[#FAF9F5] dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-64 lg:w-72 md:flex-col md:fixed md:inset-y-0 border-r border-stone-200 dark:border-stone-800/90 bg-white dark:bg-[#10131B] z-30">
          <div className="p-5 border-b border-stone-200 dark:border-stone-800/90 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setRoute({ view: 'map' })}
              className="cursor-pointer bg-transparent border-0 p-0"
            >
              <BrandMark size="md" />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle dark and light theme"
              className="p-2 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-[#D4AF37] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {/* Primary Navigation */}
            <nav className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                Platform
              </div>
              <button
                type="button"
                onClick={() => setRoute({ view: 'map' })}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'map'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <MapIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">World Courts &amp; Entities</span>
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'director' })}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'director'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span className="truncate">Participation Director</span>
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'notifications' })}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'notifications'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>Notifications</span>
                </span>
                {unreadNotifCount > 0 && (
                  <span className="font-mono text-xs font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'profile' })}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'profile'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="truncate">Profile &amp; Belongings</span>
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'guide' })}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'guide'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">Platform Guide</span>
              </button>
            </nav>

            {/* 5 Governance Levels */}
            <nav className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                Five Governance Levels
              </div>
              {LEVEL_ORDER.map((lvl) => {
                const Icon = LEVEL_ICONS[lvl];
                const isActive = route.view === 'level' && route.level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => navigateToLevel(lvl)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{LEVEL_SPECS[lvl].label}</span>
                    </span>
                    <span className="font-mono text-[11px] opacity-70">
                      {LEVEL_SPECS[lvl].rank}
                    </span>
                  </button>
                );
              })}
            </nav>

            {/* Google Page Translator */}
            <div className="pt-2 border-t border-stone-200 dark:border-stone-800/90 space-y-2">
              <div className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                Google Translator
              </div>
              <GoogleTranslator />
            </div>
          </div>

          {/* Account Footer */}
          <div className="p-4 border-t border-stone-200 dark:border-stone-800/90">
            {userProfile ? (
              <button
                type="button"
                onClick={() => setRoute({ view: 'profile' })}
                className="w-full flex items-center gap-3 text-left p-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
              >
                {userProfile.photoURL ? (
                  <img
                    src={userProfile.photoURL}
                    alt={userProfile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]/50 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#D4AF37]/20 text-[#9A740B] dark:text-[#D4AF37] flex items-center justify-center font-cinzel font-bold text-sm shrink-0">
                    {userProfile.displayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {userProfile.displayName}
                  </div>
                  <div className="text-[10px] font-mono text-[#9A740B] dark:text-[#D4AF37] truncate notranslate" translate="no">
                    {userProfile.universalId || generateUniversalId(userProfile.uid)}
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                    {userProfile.countryName || 'Select Country'}
                  </div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
              >
                Sign in with Google
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 md:pl-64 lg:pl-72 flex flex-col min-h-[100dvh] pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0">
          {/* Maps Quota Defense Banner (Case A Demo Key) */}
          {mapsQuotaExceeded && (
            <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-950 hover:text-amber-800"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
          )}

          {/* Mobile Top Header (compact, <=15% combined sticky height) */}
          <header className="md:hidden sticky top-0 z-30 h-[52px] flex items-center justify-between gap-2 px-3.5 border-b border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#10131B]/95 backdrop-blur-md">
            <button
              type="button"
              onClick={() => {
                setRoute({ view: 'map' });
                setMobileMenuOpen(null);
              }}
              className="bg-transparent border-0 p-0 cursor-pointer shrink-0"
            >
              <BrandMark size="sm" />
            </button>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(mobileMenuOpen === 'translate' ? null : 'translate')}
                aria-label="Translate page language"
                className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  mobileMenuOpen === 'translate'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Globe className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label="Toggle theme"
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-[#D4AF37] cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoute({ view: 'notifications' });
                  setMobileMenuOpen(null);
                }}
                aria-label="Notifications"
                className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1 rounded bg-[#D4AF37] text-stone-950 font-mono text-[10px] font-bold">
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              {userProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    setRoute({ view: 'profile' });
                    setMobileMenuOpen(null);
                  }}
                  aria-label="Profile"
                  className="p-0.5 rounded-full border border-[#D4AF37]/50 cursor-pointer shrink-0"
                >
                  {userProfile.photoURL ? (
                    <img
                      src={userProfile.photoURL}
                      alt={userProfile.displayName}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#D4AF37]/20 text-[#9A740B] dark:text-[#D4AF37] flex items-center justify-center font-cinzel font-bold text-xs">
                      {userProfile.displayName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-2.5 min-h-[36px] rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          {/* Desktop Top Utility Bar */}
          <header className="hidden md:flex items-center justify-between gap-6 px-8 py-3.5 border-b border-stone-200 dark:border-stone-800/90 bg-white/75 dark:bg-[#10131B]/75 backdrop-blur-sm sticky top-0 z-20">
            <div className="text-sm font-medium text-stone-600 dark:text-stone-300 whitespace-nowrap truncate">
              <span key={route.view}>
                {route.view === 'map' && 'Interactive World Map of Courts & Entities'}
                {route.view === 'director' && 'Member Participation Director'}
                {route.view === 'guide' && 'Platform Guide — How Alselm Works'}
                {route.view === 'profile' && 'Citizen Profile & Four Lower Belongings'}
                {route.view === 'notifications' && 'Tagged Dialogs & Court Notifications'}
                {route.view === 'level' && `${LEVEL_SPECS[route.level].label} · ${route.scopeName}`}
                {route.view === 'entity' && (activeEntity ? `${activeEntity.name} (${activeEntity.department})` : 'Entity Workspace')}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setRoute({ view: 'guide' })}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route.view === 'guide'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Guide
              </button>
              <button
                type="button"
                onClick={() => setRoute({ view: 'director' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Participate / Petition
              </button>
            </div>
          </header>

          {/* Viewport Body */}
          <main className="flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8">
            {route.view === 'map' && (
              <div className="max-w-7xl mx-auto space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#9A740B] dark:text-[#D4AF37]">
                      Global · National · City · District · Family
                    </div>
                    <h1 className="font-cinzel text-3xl sm:text-4xl font-bold text-stone-900 dark:text-[#F4E7C1] tracking-tight">
                      Sovereign Courts &amp; Civic Entities
                    </h1>
                    <p className="text-sm text-stone-600 dark:text-stone-300 max-w-2xl">
                      Explore every court and map-pinned entity across all five governance tiers. Click any pin to inspect details and enter directly.
                    </p>
                  </div>
                </div>

                <WorldGovernanceMap
                  jurisdictions={jurisdictions}
                  entities={entities}
                  candidates={candidates}
                  votes={votes}
                  currentUserUid={userProfile?.uid || null}
                  onEnterCourt={(lvl, sId, sName, tab) => navigateToLevel(lvl, tab || 'court', sId, sName)}
                  onEnterEntity={(ent) => setRoute({ view: 'entity', entityId: ent.id })}
                  onCreateEntityClick={() => setCreateEntityOpen(true)}
                />
              </div>
            )}

            {route.view === 'director' && (
              <ParticipationDirector
                currentUser={userProfile}
                allUsers={allUsers}
                jurisdictions={jurisdictions}
                entities={entities}
                entityMembers={entityMembers}
                onSignIn={handleSignIn}
                onSubmitted={(prop) => {
                  if (prop.entityId) {
                    setRoute({ view: 'entity', entityId: prop.entityId });
                  } else {
                    const tabMap: Record<Proposal['kind'], LevelSubTab> = {
                      majority_law: 'majority_law',
                      sovereign_law: 'sovereign_law',
                      court_case: 'court',
                      command: 'command_report',
                      report: 'command_report',
                      force_command: 'force',
                      force_report: 'force',
                      department_discussion: 'departments',
                      entity_discussion: 'entities',
                    };
                    navigateToLevel(prop.level, tabMap[prop.kind], prop.scopeId, prop.scopeName);
                  }
                }}
              />
            )}

            {route.view === 'profile' && (
              <ProfileView
                userProfile={userProfile}
                userEmail={firebaseUser?.email}
                jurisdictions={jurisdictions}
                payments={payments}
                onSignIn={handleSignIn}
                onSignOut={() => signOutUser()}
              />
            )}

            {route.view === 'notifications' && (
              <div className="max-w-3xl mx-auto space-y-4">
                <h2 className="font-cinzel text-2xl font-semibold text-stone-900 dark:text-stone-100">
                  Notifications &amp; Tagged Dialogs
                </h2>
                {!userProfile ? (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center space-y-3">
                    <p className="text-sm text-stone-600 dark:text-stone-300">
                      Sign in with Google to receive court case tags, command notifications, and entity invitations.
                    </p>
                    <button
                      type="button"
                      onClick={handleSignIn}
                      className="px-4 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs cursor-pointer"
                    >
                      Sign in with Google
                    </button>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                    No notifications yet. When someone tags you in a Court Case, Command, Report, or Entity invitation, it appears here.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          n.read
                            ? 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720]'
                            : 'border-[#D4AF37] bg-[#D4AF37]/8'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
                            {n.title}
                          </div>
                          <p className="text-sm text-stone-700 dark:text-stone-200">{n.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!n.read) await markNotificationRead(n.id);
                            if (n.entityId) {
                              setRoute({ view: 'entity', entityId: n.entityId });
                            } else {
                              const j = jurisdictions.find((item) => item.id === n.scopeId);
                              const tab: LevelSubTab = n.type === 'court_tag' ? 'court' : 'command_report';
                              navigateToLevel(n.level, tab, n.scopeId, j?.name || 'Global Commons');
                            }
                          }}
                          className="px-3.5 py-2 rounded-lg bg-[#C59B27] text-stone-950 font-semibold text-xs shrink-0 cursor-pointer"
                        >
                          Open &amp; Respond
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {route.view === 'level' && (
              <LevelGovernanceView
                level={route.level}
                scopeId={route.scopeId}
                scopeName={route.scopeName}
                activeTab={route.tab}
                onTabChange={(tab) => setRoute({ ...route, tab })}
                onScopeChange={(scopeId, scopeName) => setRoute({ ...route, scopeId, scopeName })}
                currentUser={userProfile}
                userEmail={firebaseUser?.email}
                allUsers={allUsers}
                jurisdictions={jurisdictions}
                entities={entities}
                entityMembers={entityMembers}
                candidates={candidates}
                votes={votes}
                proposals={proposals}
                forceMembers={forceMembers}
                onEnterEntity={(ent) => setRoute({ view: 'entity', entityId: ent.id })}
                onOpenCreateEntity={() => setCreateEntityOpen(true)}
                onSignIn={handleSignIn}
              />
            )}

            {route.view === 'guide' && (
              <PlatformGuideView
                onNavigateMap={() => setRoute({ view: 'map' })}
                onNavigateProfile={() => setRoute({ view: 'profile' })}
                onNavigateDirector={() => setRoute({ view: 'director' })}
                onNavigateLevel={(lvl) => navigateToLevel(lvl)}
              />
            )}

            {route.view === 'entity' && activeEntity && (
              <EntityWorkspace
                entity={activeEntity}
                currentUser={userProfile}
                allUsers={allUsers}
                entityMembers={entityMembers}
                candidates={candidates}
                votes={votes}
                proposals={proposals}
                onBack={() =>
                  navigateToLevel(
                    activeEntity.level,
                    'entities',
                    activeEntity.scopeId,
                    activeEntity.scopeName
                  )
                }
                onSignIn={handleSignIn}
              />
            )}
          </main>
        </div>

        {/* Mobile Sticky Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#10131B]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5">
            <button
              type="button"
              onClick={() => {
                setRoute({ view: 'map' });
                setMobileMenuOpen(null);
              }}
              className={`min-h-[56px] w-full flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                route.view === 'map' && !mobileMenuOpen
                  ? 'text-[#B38714] dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <MapIcon className="w-4 h-4 shrink-0" />
              <span>Map</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(mobileMenuOpen === 'levels' ? null : 'levels')}
              className={`min-h-[56px] w-full flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                route.view === 'level' || mobileMenuOpen === 'levels'
                  ? 'text-[#B38714] dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>Levels</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute({ view: 'director' });
                setMobileMenuOpen(null);
              }}
              className={`min-h-[56px] w-full flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                route.view === 'director' && !mobileMenuOpen
                  ? 'text-[#B38714] dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>Participate</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute({ view: 'guide' });
                setMobileMenuOpen(null);
              }}
              className={`min-h-[56px] w-full flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                route.view === 'guide' && !mobileMenuOpen
                  ? 'text-[#B38714] dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Guide</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRoute({ view: 'profile' });
                setMobileMenuOpen(null);
              }}
              className={`min-h-[56px] w-full flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                route.view === 'profile' && !mobileMenuOpen
                  ? 'text-[#B38714] dark:text-[#D4AF37]'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <UserIcon className="w-4 h-4 shrink-0" />
              <span>Profile</span>
            </button>
          </div>
        </nav>

        {/* Mobile Levels / Language Sheet */}
        {mobileMenuOpen && (
          <>
            <button
              type="button"
              aria-label="Close mobile menu"
              onClick={() => setMobileMenuOpen(null)}
              className="md:hidden fixed inset-0 z-40 bg-black/40 border-0 p-0 cursor-default"
            />
            <div className="md:hidden fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-50 max-h-[65dvh] overflow-y-auto border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span
                  key={mobileMenuOpen}
                  className="font-cinzel text-sm font-semibold text-stone-900 dark:text-stone-100"
                >
                  {mobileMenuOpen === 'levels' ? 'Select Governance Level' : 'Google Page Translator'}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(null)}
                  aria-label="Close panel"
                  className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {mobileMenuOpen === 'levels' ? (
                <div className="grid grid-cols-1 gap-2">
                  {LEVEL_ORDER.map((lvl) => {
                    const Icon = LEVEL_ICONS[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => navigateToLevel(lvl)}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-stone-200 dark:border-stone-800 text-sm font-medium text-stone-800 dark:text-stone-100 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="w-4 h-4 text-[#D4AF37]" />
                          <span>{LEVEL_SPECS[lvl].label}</span>
                        </span>
                        <span className="font-mono text-xs text-[#9A740B] dark:text-[#D4AF37]">
                          Tier {LEVEL_SPECS[lvl].rank}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <GoogleTranslator />
              )}
            </div>
          </>
        )}

        {/* Create & Pin Entity Modal */}
        <CreateEntityModal
          open={createEntityOpen}
          onClose={() => setCreateEntityOpen(false)}
          defaultLevel={route.view === 'level' ? route.level : 'global'}
          defaultScopeId={route.view === 'level' ? route.scopeId : 'global'}
          currentUser={userProfile}
          jurisdictions={jurisdictions}
          onCreated={(ent) => setRoute({ view: 'entity', entityId: ent.id })}
        />
      </div>
    </APIProvider>
  );
}
