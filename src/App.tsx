import { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  Bell,
  BookOpen,
  Compass,
  Globe,
  Home,
  Landmark,
  Layers,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Shield,
  ShieldAlert,
  Sun,
  User as UserIcon,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { BrandMark } from './components/BrandMark';
import { CreateEntityModal } from './components/CreateEntityModal';
import { EntityWorkspace } from './components/EntityWorkspace';
import { GoogleTranslator } from './components/GoogleTranslator';
import { LevelGovernanceView } from './components/LevelGovernanceView';
import { ParticipationDirector } from './components/ParticipationDirector';
import { PlatformGuideView } from './components/PlatformGuideView';
import { ProfileView } from './components/ProfileView';
import { UserProfileModalProvider } from './components/UserProfileContext';
import { WorldGovernanceMap } from './components/WorldGovernanceMap';
import { ALIRADA_CANDIDACY_CONFIG } from './lib/alirada';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  completeApprovedFamilyJoin,
  ensureUserProfile,
  getEffectiveUserLockout,
  isUserModerationActive,
  markNotificationRead,
  sendAdminContactMessage,
  syncGlobalCourtSeat,
  touchUserActivity,
} from './lib/governanceService';
import { getDisplayUniversalId } from './lib/universalId';
import {
  AdminContactMessage,
  AdminDelegateRecord,
  AdminLeadApprovalRecord,
  BlockedGroupRecord,
  Candidate,
  CivicEntity,
  EntityMembership,
  FamilyJoinRequest,
  FamilyRemovalRequest,
  ForceMember,
  GlobalCourtSeatRecord,
  GovernanceLevel,
  Jurisdiction,
  LeaderTreasuryConfig,
  LEVEL_ORDER,
  LEVEL_SPECS,
  LevelSubTab,
  NotificationItem,
  ParticipationHistoryEntry,
  PaymentRecord,
  PlatformPaymentConfig,
  Proposal,
  SEED_ENTITIES,
  SEED_JURISDICTIONS,
  TreasuryFunding,
  UserModerationRecord,
  UserProfile,
  UserReport,
  VoteRecord,
} from './types/governance';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

type ActiveRoute =
  | { view: 'map' }
  | { view: 'director' }
  | { view: 'guide' }
  | { view: 'profile' }
  | { view: 'notifications' }
  | { view: 'admin' }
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
  const [familyJoinRequests, setFamilyJoinRequests] = useState<FamilyJoinRequest[]>([]);
  const [familyRemovalRequests, setFamilyRemovalRequests] = useState<FamilyRemovalRequest[]>([]);
  const [userReports, setUserReports] = useState<UserReport[]>([]);
  const [userModerations, setUserModerations] = useState<UserModerationRecord[]>([]);
  const [blockedGroups, setBlockedGroups] = useState<BlockedGroupRecord[]>([]);
  const [platformAliradaConfig, setPlatformAliradaConfig] =
    useState<PlatformPaymentConfig | null>(null);
  const [adminDelegates, setAdminDelegates] = useState<AdminDelegateRecord[]>([]);
  const [adminLeadApprovals, setAdminLeadApprovals] = useState<AdminLeadApprovalRecord[]>([]);
  const [globalCourtSeats, setGlobalCourtSeats] = useState<GlobalCourtSeatRecord[]>([]);
  const [participationHistory, setParticipationHistory] = useState<ParticipationHistoryEntry[]>([]);
  const [treasuryFundings, setTreasuryFundings] = useState<TreasuryFunding[]>([]);
  const [leaderTreasuryConfigs, setLeaderTreasuryConfigs] = useState<LeaderTreasuryConfig[]>([]);
  const [adminMessages, setAdminMessages] = useState<AdminContactMessage[]>([]);
  const [lockoutMessageText, setLockoutMessageText] = useState('');
  const [lockoutSendBusy, setLockoutSendBusy] = useState(false);
  const [lockoutSendError, setLockoutSendError] = useState<string | null>(null);
  const [lockoutSendNotice, setLockoutSendNotice] = useState<string | null>(null);

  const [route, setRoute] = useState<ActiveRoute>({ view: 'map' });
  const [createEntityOpen, setCreateEntityOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<'levels' | 'translate' | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('alselm_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('alselm_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage restrictions
    }
  }, [sidebarCollapsed]);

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

  // Periodic activity heartbeat while signed in & visible
  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified) return;
    const uid = firebaseUser.uid;
    const ping = () => {
      if (document.visibilityState === 'visible') {
        void touchUserActivity(uid);
      }
    };
    const timer = window.setInterval(ping, 3 * 60_000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified]);

  // Core membership & block status listeners (always active so lockout & unblocking resolve in real time)
  useEffect(() => {
    const ALL_LEVELS: GovernanceLevel[] = ['global', 'national', 'city', 'district', 'family'];
    const MEMBERSHIP_STATUSES: Array<EntityMembership['status']> = ['pending', 'invited', 'approved', 'rejected'];
    const unsubs: Array<() => void> = [];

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
        query(collection(db, 'blockedGroups'), where('groupType', 'in', ['jurisdiction', 'entity'])),
        (snap) => setBlockedGroups(snap.docs.map((d) => d.data() as BlockedGroupRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'blockedGroups')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'platformSettings', 'alirada'),
        (snap) => {
          if (snap.exists()) {
            setPlatformAliradaConfig(snap.data() as PlatformPaymentConfig);
          }
        },
        () => {
          // Ignore if doc hasn't been initialized yet; fallback config stays active
        }
      )
    );

    return () => unsubs.forEach((u) => u());
  }, []);

  // Authenticated streams (users directory, owner payments, recipient notifications, moderation & admin)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setAllUsers([]);
      setPayments([]);
      setNotifications([]);
      setUserModerations([]);
      setAdminDelegates([]);
      setAdminLeadApprovals([]);
      setGlobalCourtSeats([]);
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

    unsubs.push(
      onSnapshot(
        query(collection(db, 'userModeration'), where('status', 'in', ['active', 'frozen', 'blocked'])),
        (snap) => setUserModerations(snap.docs.map((d) => d.data() as UserModerationRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'userModeration')
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'adminDelegates'),
          where('globalCourtStatus', 'in', ['pending', 'approved', 'rejected'])
        ),
        (snap) => setAdminDelegates(snap.docs.map((d) => d.data() as AdminDelegateRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adminDelegates')
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'adminLeadApprovals'),
          where('globalCourtStatus', 'in', ['pending', 'approved', 'rejected'])
        ),
        (snap) => setAdminLeadApprovals(snap.docs.map((d) => d.data() as AdminLeadApprovalRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'adminLeadApprovals')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'globalCourtSeats'), where('level', 'in', ['global', 'national'])),
        (snap) => setGlobalCourtSeats(snap.docs.map((d) => d.data() as GlobalCourtSeatRecord)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'globalCourtSeats')
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [authReady, firebaseUser]);

  const isBootstrapOwner = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email === 'amrelyon@gmail.com'
  );
  const myFirestoreSeat = firebaseUser
    ? globalCourtSeats.find((s) => s.uid === firebaseUser.uid)
    : undefined;
  const myApprovedAdminLead = firebaseUser
    ? adminLeadApprovals.find(
        (a) => a.uid === firebaseUser.uid && a.globalCourtStatus === 'approved'
      )
    : undefined;
  const myApprovedModDelegate = firebaseUser
    ? adminDelegates.find(
        (d) =>
          d.uid === firebaseUser.uid &&
          d.globalCourtStatus === 'approved' &&
          (d.tasks.includes('all_admin') ||
            d.tasks.includes('moderate_users') ||
            d.tasks.includes('moderate_groups'))
      )
    : undefined;
  const canQueryAllReports = Boolean(
    firebaseUser?.emailVerified &&
      (isBootstrapOwner || myFirestoreSeat || myApprovedAdminLead || myApprovedModDelegate)
  );

  const effectiveLockout = getEffectiveUserLockout({
    user: userProfile,
    userModerations,
    blockedGroups,
    entityMembers,
    entities: [...SEED_ENTITIES, ...dbEntities],
    exemptAdmin: isBootstrapOwner,
  });

  // Public governance data streams — suspended whenever user or user's Country/City/District/Family/Entity is blocked
  useEffect(() => {
    if (effectiveLockout.locked) {
      setDbJurisdictions([]);
      setCandidates([]);
      setVotes([]);
      setProposals([]);
      setForceMembers([]);
      setFamilyJoinRequests([]);
      setFamilyRemovalRequests([]);
      setParticipationHistory([]);
      setTreasuryFundings([]);
      setLeaderTreasuryConfigs([]);
      return;
    }

    const ALL_LEVELS: GovernanceLevel[] = ['global', 'national', 'city', 'district', 'family'];
    const JURISDICTION_LEVELS: Array<Jurisdiction['level']> = ['national', 'city', 'district', 'family'];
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

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'familyJoinRequests'),
          where('status', 'in', ['pending', 'approved', 'completed', 'rejected'])
        ),
        (snap) => setFamilyJoinRequests(snap.docs.map((d) => d.data() as FamilyJoinRequest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'familyJoinRequests')
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'familyRemovalRequests'),
          where('status', 'in', ['pending', 'removed', 'rejected'])
        ),
        (snap) => setFamilyRemovalRequests(snap.docs.map((d) => d.data() as FamilyRemovalRequest)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'familyRemovalRequests')
      )
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'participationHistory'),
          where('targetType', 'in', ['proposal', 'comment', 'candidate', 'entity'])
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as ParticipationHistoryEntry);
          list.sort((a, b) => (a.version || 0) - (b.version || 0));
          setParticipationHistory(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'participationHistory')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'treasuryFundings'), where('level', 'in', ALL_LEVELS)),
        (snap) => {
          const toMs = (ts: unknown) => {
            if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
              return (ts as { toMillis: () => number }).toMillis();
            }
            const parsed = Date.parse(String(ts || ''));
            return Number.isFinite(parsed) ? parsed : 0;
          };
          const list = snap.docs.map((d) => d.data() as TreasuryFunding);
          list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
          setTreasuryFundings(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'treasuryFundings')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'leaderTreasuryConfigs'), where('level', 'in', ALL_LEVELS)),
        (snap) => setLeaderTreasuryConfigs(snap.docs.map((d) => d.data() as LeaderTreasuryConfig)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'leaderTreasuryConfigs')
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [effectiveLockout.locked]);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setUserReports([]);
      return;
    }

    const reportsQuery = canQueryAllReports
      ? query(collection(db, 'userReports'), where('status', 'in', ['open', 'resolved', 'dismissed']))
      : query(collection(db, 'userReports'), where('reporterUid', '==', firebaseUser.uid));

    const unsub = onSnapshot(
      reportsQuery,
      (snap) => setUserReports(snap.docs.map((d) => d.data() as UserReport)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'userReports')
    );

    return () => unsub();
  }, [authReady, firebaseUser, canQueryAllReports]);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setAdminMessages([]);
      return;
    }

    const msgQuery = canQueryAllReports
      ? query(collection(db, 'adminMessages'), where('status', 'in', ['open', 'replied']))
      : query(collection(db, 'adminMessages'), where('senderUid', '==', firebaseUser.uid));

    const unsub = onSnapshot(
      msgQuery,
      (snap) => {
        const toMs = (ts: unknown) => {
          if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
            return (ts as { toMillis: () => number }).toMillis();
          }
          const parsed = Date.parse(String(ts || ''));
          return Number.isFinite(parsed) ? parsed : 0;
        };
        const list = snap.docs.map((d) => d.data() as AdminContactMessage);
        list.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
        setAdminMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'adminMessages')
    );

    return () => unsub();
  }, [authReady, firebaseUser, canQueryAllReports]);

  // Merge seed jurisdictions & entities with Firestore docs cleanly
  const jurisdictionsMap: Record<string, Jurisdiction> = {};
  for (const j of SEED_JURISDICTIONS) jurisdictionsMap[j.id] = j;
  for (const j of dbJurisdictions) jurisdictionsMap[j.id] = j;
  const jurisdictions = Object.values(jurisdictionsMap);

  const entitiesMap: Record<string, CivicEntity> = {};
  for (const e of SEED_ENTITIES) entitiesMap[e.id] = e;
  for (const e of dbEntities) entitiesMap[e.id] = e;
  const entities = Object.values(entitiesMap);

  const aliradaConfig: PlatformPaymentConfig = platformAliradaConfig || {
    id: 'alirada',
    refCode: ALIRADA_CANDIDACY_CONFIG.refCode,
    pointsAmount: ALIRADA_CANDIDACY_CONFIG.pointsAmount,
    previewToken: ALIRADA_CANDIDACY_CONFIG.previewToken,
    updatedBy: 'system',
  };

  const blockedGroupIds = new Set(blockedGroups.filter((b) => b.blocked).map((b) => b.id));

  // Derive Global Court Members (Elected National & Global Leaders + synced seats + bootstrap owner)
  const globalCourtMemberUids = new Set<string>();
  for (const s of globalCourtSeats) {
    globalCourtMemberUids.add(s.uid);
  }
  if (isBootstrapOwner && firebaseUser) {
    globalCourtMemberUids.add(firebaseUser.uid);
  }

  let myGlobalCourtProof: {
    level: 'global' | 'national';
    scopeId: string;
    scopeName: string;
    candidateId: string;
    voteId: string;
  } | null = null;

  const globalAndNationalScopes: Array<{
    level: 'global' | 'national';
    scopeId: string;
    scopeName: string;
  }> = [
    { level: 'global', scopeId: 'global', scopeName: 'Global Commons' },
    ...jurisdictions
      .filter((j) => j.level === 'national')
      .map((j) => ({ level: 'national' as const, scopeId: j.id, scopeName: j.name })),
  ];

  for (const scope of globalAndNationalScopes) {
    const scopeCands = candidates.filter(
      (c) =>
        c.targetType === 'level_leader' &&
        c.level === scope.level &&
        c.scopeId === scope.scopeId
    );
    const scopeVotes = votes.filter(
      (v) => v.targetKey === `elec_${scope.level}_${scope.scopeId}`
    );
    let topCand: Candidate | undefined;
    let topCount = 0;
    for (const c of scopeCands) {
      const cnt = scopeVotes.filter((v) => v.choice === c.uid).length;
      if (cnt > topCount) {
        topCount = cnt;
        topCand = c;
      }
    }
    if (topCand && topCount > 0) {
      globalCourtMemberUids.add(topCand.uid);
      if (firebaseUser && topCand.uid === firebaseUser.uid && !myGlobalCourtProof) {
        const proofVote = scopeVotes.find((v) => v.choice === topCand!.uid);
        if (proofVote) {
          myGlobalCourtProof = {
            level: scope.level,
            scopeId: scope.scopeId,
            scopeName: scope.scopeName,
            candidateId: topCand.id,
            voteId: proofVote.id,
          };
        }
      }
    }
  }

  const isGlobalCourtMember = Boolean(
    isBootstrapOwner || (firebaseUser && globalCourtMemberUids.has(firebaseUser.uid))
  );

  // Auto-sync Global Court Seat when an elected National/Global Leader is signed in
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser?.emailVerified ||
      !userProfile ||
      !myGlobalCourtProof ||
      myFirestoreSeat?.candidateId === myGlobalCourtProof.candidateId
    ) {
      return;
    }
    void syncGlobalCourtSeat({
      user: userProfile,
      ...myGlobalCourtProof,
    });
  }, [
    authReady,
    firebaseUser?.emailVerified,
    userProfile?.uid,
    myGlobalCourtProof?.candidateId,
    myFirestoreSeat?.candidateId,
  ]);

  // Auto-complete approved Family join requests once applicant signs in or loads
  useEffect(() => {
    if (!authReady || !firebaseUser?.emailVerified || !userProfile) return;
    const approvedReq = familyJoinRequests.find(
      (r) => r.applicantUid === userProfile.uid && r.status === 'approved'
    );
    if (approvedReq) {
      void completeApprovedFamilyJoin(approvedReq, userProfile);
    }
  }, [authReady, firebaseUser?.emailVerified, userProfile?.uid, familyJoinRequests]);

  // Elected Admin Panel Leader UID
  const adminCandidates = candidates.filter((c) => c.targetType === 'admin_lead');
  const adminVotes = votes.filter((v) => v.targetKey === 'elec_admin_panel');
  let electedAdminLeadUid: string | null = null;
  let topAdminCount = 0;
  for (const c of adminCandidates) {
    const cnt = adminVotes.filter((v) => v.choice === c.uid).length;
    if (cnt > topAdminCount) {
      topAdminCount = cnt;
      electedAdminLeadUid = c.uid;
    }
  }

  const myModerationRecord = userProfile
    ? userModerations.find((m) => m.uid === userProfile.uid)
    : undefined;
  const myModerationState = isUserModerationActive(myModerationRecord);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const openReportCount = userReports.filter((r) => r.status === 'open').length;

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

  const handleSendLockoutContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || lockoutSendBusy || !lockoutMessageText.trim()) return;
    setLockoutSendBusy(true);
    setLockoutSendError(null);
    setLockoutSendNotice(null);
    try {
      await sendAdminContactMessage({
        sender: userProfile,
        lockout: effectiveLockout,
        message: lockoutMessageText,
      });
      setLockoutMessageText('');
      setLockoutSendNotice('Your message was sent to the Admin Panel. Wait for an Admin reply or unblock review.');
    } catch (err) {
      setLockoutSendError(err instanceof Error ? err.message : 'Unable to send message to Admin.');
    } finally {
      setLockoutSendBusy(false);
    }
  };

  if (authReady && userProfile && effectiveLockout.locked) {
    const myAdminMessages = adminMessages.filter((m) => m.senderUid === userProfile.uid);
    return (
      <div className="min-h-[100dvh] bg-[#FAF9F5] dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100 flex flex-col">
        <header className="border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#10131B] px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <BrandMark size="sm" showText />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-[#D4AF37] cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-8 space-y-5">
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 space-y-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300 uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" />
              <span>Platform Access Suspended · Contact Admin Only</span>
            </div>
            <h1 className="font-cinzel text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">
              {effectiveLockout.source === 'user'
                ? 'Your Account Has Been Blocked'
                : `Your ${effectiveLockout.source?.toUpperCase()} Group (${effectiveLockout.scopeName}) Has Been Blocked`}
            </h1>
            <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200">
              Until unblocked by Admin or the Global Court, you cannot view or use any platform workspace, map, group, or vote. You may only contact Admin below.
            </p>
            {effectiveLockout.reason && (
              <div className="text-xs font-medium text-red-800 dark:text-red-200 bg-white/60 dark:bg-[#0B0D12]/60 rounded-lg px-3 py-2">
                Reason: {effectiveLockout.reason}
              </div>
            )}
            <div className="text-[11px] font-mono text-stone-600 dark:text-stone-400">
              Signed in as {userProfile.displayName} · Alirada UID: {getDisplayUniversalId(userProfile) || 'Not added'}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <MessageSquare className="w-4 h-4" />
              <span>Contact Admin ({myAdminMessages.length})</span>
            </div>

            {effectiveLockout.contactMuted ? (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                <VolumeX className="w-4 h-4 shrink-0" />
                <span>
                  You have been muted by Admin and cannot send messages right now. You will regain access once Admin unmutes or unblocks you or your group.
                </span>
              </div>
            ) : (
              <form onSubmit={handleSendLockoutContact} className="space-y-3">
                <textarea
                  rows={3}
                  required
                  value={lockoutMessageText}
                  onChange={(e) => setLockoutMessageText(e.target.value)}
                  placeholder="Write an appeal or message directly to the Admin Panel..."
                  maxLength={1500}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100"
                />
                {lockoutSendError && (
                  <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                    {lockoutSendError}
                  </div>
                )}
                {lockoutSendNotice && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                    {lockoutSendNotice}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={lockoutSendBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {lockoutSendBusy ? 'Sending...' : 'Send Message to Admin'}
                </button>
              </form>
            )}

            {myAdminMessages.length > 0 && (
              <div className="space-y-2.5 pt-3 border-t border-stone-200 dark:border-stone-800">
                {myAdminMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0B0D12] p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] text-stone-500">
                      <span>Your Message ({msg.lockoutScopeName})</span>
                      <span className="font-mono uppercase">{msg.status}</span>
                    </div>
                    <p className="text-stone-800 dark:text-stone-200 whitespace-pre-line">
                      {msg.message}
                    </p>
                    {msg.adminReply && (
                      <div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-2.5 space-y-1">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          Admin Reply ({msg.repliedByName || 'Admin'})
                        </div>
                        <p className="text-stone-700 dark:text-stone-200 whitespace-pre-line">
                          {msg.adminReply}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'places', 'geocoding']} language="en" region="US">
      <UserProfileModalProvider
        allUsers={allUsers}
        currentUser={userProfile}
        userModerations={userModerations}
        globalCourtMemberUids={globalCourtMemberUids}
        adminLeadApprovals={adminLeadApprovals}
        adminDelegates={adminDelegates}
        electedAdminLeadUid={electedAdminLeadUid}
        onNavigateProfile={() => setRoute({ view: 'profile' })}
      >
        <div className="min-h-[100dvh] flex flex-col md:flex-row overflow-x-clip bg-[#FAF9F5] dark:bg-[#0B0D12] text-stone-900 dark:text-stone-100">
          {/* Desktop Sidebar */}
          <aside
            className={`hidden md:flex ${
              sidebarCollapsed ? 'md:w-[76px]' : 'md:w-64 lg:w-72'
            } transition-[width] duration-200 md:flex-col md:fixed md:inset-y-0 border-r border-stone-200 dark:border-stone-800/90 bg-white dark:bg-[#10131B] z-30`}
          >
          <div
            className={`border-b border-stone-200 dark:border-stone-800/90 flex items-center ${
              sidebarCollapsed ? 'p-3 flex-col gap-2' : 'p-5 justify-between gap-2'
            }`}
          >
            <button
              type="button"
              onClick={() => setRoute({ view: 'map' })}
              title="Alselm — Sovereign Map"
              className="cursor-pointer bg-transparent border-0 p-0 shrink-0"
            >
              <BrandMark size={sidebarCollapsed ? 'sm' : 'md'} showText={!sidebarCollapsed} />
            </button>
            <div className={`flex items-center gap-1.5 ${sidebarCollapsed ? 'flex-col' : 'shrink-0'}`}>
              {!sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label="Toggle dark and light theme"
                  title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className="p-2 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-[#D4AF37] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-2 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className={`flex-1 overflow-y-auto space-y-5 ${sidebarCollapsed ? 'p-2.5' : 'p-4 space-y-6'}`}>
            {/* Primary Navigation */}
            <nav className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                  Platform
                </div>
              )}
              <button
                type="button"
                onClick={() => setRoute({ view: 'map' })}
                title="World Courts & Entities"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'map'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <MapIcon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">World Courts &amp; Entities</span>}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'director' })}
                title="Participation Director"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'director'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <Compass className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Participation Director</span>}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'notifications' })}
                title={
                  unreadNotifCount > 0 ? `Notifications (${unreadNotifCount})` : 'Notifications'
                }
                className={`relative w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'notifications'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Bell className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>Notifications</span>}
                </span>
                {unreadNotifCount > 0 &&
                  (sidebarCollapsed ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D4AF37]" />
                  ) : (
                    <span className="font-mono text-xs font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                      {unreadNotifCount}
                    </span>
                  ))}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'profile' })}
                title="Profile & Belongings"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'profile'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Profile &amp; Belongings</span>}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'guide' })}
                title="Platform Guide"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'guide'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">Platform Guide</span>}
              </button>

              <button
                type="button"
                onClick={() => setRoute({ view: 'admin' })}
                title={openReportCount > 0 ? `Admin Panel (${openReportCount} open)` : 'Admin Panel'}
                className={`relative w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-3 py-2'
                } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  route.view === 'admin'
                    ? 'bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Shield className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">Admin Panel</span>}
                </span>
                {openReportCount > 0 &&
                  (sidebarCollapsed ? (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
                  ) : (
                    <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {openReportCount}
                    </span>
                  ))}
              </button>
            </nav>

            {/* 5 Governance Levels */}
            <nav className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                  Five Governance Levels
                </div>
              )}
              {LEVEL_ORDER.map((lvl) => {
                const Icon = LEVEL_ICONS[lvl];
                const isActive = route.view === 'level' && route.level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => navigateToLevel(lvl)}
                    title={`${LEVEL_SPECS[lvl].label} (Tier ${LEVEL_SPECS[lvl].rank})`}
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-3 py-2'
                    } rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#D4AF37] text-stone-950 font-semibold'
                        : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span>{LEVEL_SPECS[lvl].label}</span>}
                    </span>
                    {!sidebarCollapsed && (
                      <span className="font-mono text-[11px] opacity-70">
                        {LEVEL_SPECS[lvl].rank}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Google Page Translator (keep mounted in DOM when collapsed to avoid removeChild issues) */}
            <div className="pt-2 border-t border-stone-200 dark:border-stone-800/90 space-y-2">
              {sidebarCollapsed && (
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSidebarCollapsed(false)}
                    title="Expand sidebar for Google Translator"
                    className="w-full flex items-center justify-center p-2.5 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDarkMode((d) => !d)}
                    aria-label="Toggle dark and light theme"
                    title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    className="w-full flex items-center justify-center p-2.5 rounded-lg text-stone-600 dark:text-[#D4AF37] hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
                  >
                    {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                  </button>
                </div>
              )}
              <div className={sidebarCollapsed ? 'hidden' : 'space-y-2'}>
                <div className="text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
                  Google Translator
                </div>
                <GoogleTranslator />
              </div>
            </div>
          </div>

          {/* Account Footer */}
          <div className={`${sidebarCollapsed ? 'p-2.5' : 'p-4'} border-t border-stone-200 dark:border-stone-800/90`}>
            {userProfile ? (
              <button
                type="button"
                onClick={() => setRoute({ view: 'profile' })}
                title={`${userProfile.displayName} (${getDisplayUniversalId(userProfile) || 'Add Alirada UID'})`}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center p-1.5' : 'gap-3 text-left p-2'
                } rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors cursor-pointer`}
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
                {!sidebarCollapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {userProfile.displayName}
                    </div>
                    <div className="text-[10px] font-mono text-[#9A740B] dark:text-[#D4AF37] truncate notranslate" translate="no">
                      {getDisplayUniversalId(userProfile) || 'Add Alirada UID'}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {userProfile.countryName || 'Select Country'}
                    </div>
                  </div>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                title="Sign in with Google"
                className={`w-full flex items-center justify-center ${
                  sidebarCollapsed ? 'p-2.5' : 'py-2.5 px-4'
                } rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors cursor-pointer`}
              >
                {sidebarCollapsed ? <UserIcon className="w-4 h-4" /> : 'Sign in with Google'}
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <div
          className={`flex-1 min-w-0 ${
            sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-64 lg:pl-72'
          } transition-[padding] duration-200 flex flex-col min-h-[100dvh] pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0`}
        >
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
                  setRoute({ view: 'admin' });
                  setMobileMenuOpen(null);
                }}
                aria-label="Admin Panel"
                className={`relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  route.view === 'admin'
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37]'
                    : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Shield className="w-4 h-4" />
                {openReportCount > 0 && (
                  <span className="absolute -top-1 -right-1 px-1 rounded bg-amber-600 text-white font-mono text-[10px] font-bold">
                    {openReportCount}
                  </span>
                )}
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
            <div className="flex items-center gap-3 min-w-0 text-sm font-medium text-stone-600 dark:text-stone-300 whitespace-nowrap">
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-800 text-stone-500 hover:text-[#9A740B] dark:hover:text-[#D4AF37] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors shrink-0 cursor-pointer"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
              <span key={route.view} className="truncate">
                {route.view === 'map' && 'Interactive World Map of Courts & Entities'}
                {route.view === 'director' && 'Member Participation Director'}
                {route.view === 'guide' && 'Platform Guide — How Alselm Works'}
                {route.view === 'profile' && 'Citizen Profile & Four Lower Belongings'}
                {route.view === 'notifications' && 'Tagged Dialogs & Court Notifications'}
                {route.view === 'admin' && 'Admin Panel & Global Court Highest Authority'}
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

          {/* Active User Moderation Notice */}
          {myModerationState.restricted && (
            <div className="bg-red-500/10 border-b border-red-500/30 text-red-700 dark:text-red-300 px-4 py-2.5 text-xs flex items-center justify-center gap-2 text-center">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                {myModerationState.kind === 'blocked'
                  ? 'Your account is currently blocked by the Admin Panel.'
                  : `Your account is frozen until ${new Date(
                      myModerationState.untilMs || 0
                    ).toLocaleString()}.`}
                {myModerationState.reason ? ` Reason: ${myModerationState.reason}` : ''}
              </span>
            </div>
          )}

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
                  blockedGroupIds={blockedGroupIds}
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
                blockedGroupIds={blockedGroupIds}
                isUserRestricted={myModerationState.restricted}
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
                      group_advice: 'advice',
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
                allUsers={allUsers}
                jurisdictions={jurisdictions}
                payments={payments}
                treasuryFundings={treasuryFundings}
                familyJoinRequests={familyJoinRequests}
                familyRemovalRequests={familyRemovalRequests}
                userModerations={userModerations}
                aliradaConfig={aliradaConfig}
                onSignIn={handleSignIn}
                onSignOut={() => signOutUser()}
              />
            )}

            {route.view === 'admin' && (
              <AdminPanelView
                currentUser={userProfile}
                userEmail={firebaseUser?.email}
                allUsers={allUsers}
                jurisdictions={jurisdictions}
                entities={entities}
                candidates={candidates}
                votes={votes}
                reports={userReports}
                userModerations={userModerations}
                blockedGroups={blockedGroups}
                aliradaConfig={aliradaConfig}
                adminDelegates={adminDelegates}
                adminLeadApprovals={adminLeadApprovals}
                globalCourtMemberUids={globalCourtMemberUids}
                isGlobalCourtMember={isGlobalCourtMember}
                myGlobalCourtProof={myGlobalCourtProof}
                hasSyncedGlobalCourtSeat={Boolean(myFirestoreSeat)}
                participationHistory={participationHistory}
                adminMessages={adminMessages}
                isUserRestricted={myModerationState.restricted}
                onSignIn={handleSignIn}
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
                            if (n.type === 'admin_moderation' || n.type === 'global_court_review') {
                              setRoute({ view: 'admin' });
                            } else if (n.type === 'admin_contact_reply') {
                              setRoute({ view: 'notifications' });
                            } else if (n.type === 'family_member_removed') {
                              setRoute({ view: 'profile' });
                            } else if (
                              n.type === 'treasury_payment_received' ||
                              n.type === 'treasury_payment_pending' ||
                              n.type === 'treasury_payment_confirmed'
                            ) {
                              const j = jurisdictions.find((item) => item.id === n.scopeId);
                              navigateToLevel(n.level, 'departments', n.scopeId, j?.name || 'Global Commons');
                            } else if (n.type === 'advice_submitted') {
                              const j = jurisdictions.find((item) => item.id === n.scopeId);
                              navigateToLevel(n.level, 'advice', n.scopeId, j?.name || 'Global Commons');
                            } else if (
                              n.type === 'family_join_request' ||
                              n.type === 'family_join_approved' ||
                              n.type === 'family_removal_vote'
                            ) {
                              const j = jurisdictions.find((item) => item.id === n.scopeId);
                              navigateToLevel('family', 'members', n.scopeId, j?.name || 'Family');
                            } else if (n.entityId) {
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
                aliradaConfig={aliradaConfig}
                familyJoinRequests={familyJoinRequests}
                familyRemovalRequests={familyRemovalRequests}
                userModerations={userModerations}
                blockedGroupIds={blockedGroupIds}
                isUserRestricted={myModerationState.restricted}
                participationHistory={participationHistory}
                treasuryFundings={treasuryFundings}
                leaderTreasuryConfigs={leaderTreasuryConfigs}
                globalCourtSeats={globalCourtSeats}
                onEnterEntity={(ent) => setRoute({ view: 'entity', entityId: ent.id })}
                onOpenCreateEntity={() => setCreateEntityOpen(true)}
                onNavigateProfile={() => setRoute({ view: 'profile' })}
                onSignIn={handleSignIn}
              />
            )}

            {route.view === 'guide' && (
              <PlatformGuideView
                aliradaPoints={aliradaConfig.pointsAmount}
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
                participationHistory={participationHistory}
                isUserRestricted={myModerationState.restricted}
                isBlockedGroup={blockedGroupIds.has(activeEntity.id)}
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
                  <button
                    type="button"
                    onClick={() => {
                      setRoute({ view: 'admin' });
                      setMobileMenuOpen(null);
                    }}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-sm font-semibold text-[#9A740B] dark:text-[#D4AF37] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Shield className="w-4 h-4" />
                      <span>Admin Panel &amp; Global Court</span>
                    </span>
                    <span className="font-mono text-xs">Oversight</span>
                  </button>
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
          blockedGroupIds={blockedGroupIds}
          isUserRestricted={myModerationState.restricted}
          onCreated={(ent) => setRoute({ view: 'entity', entityId: ent.id })}
        />
        </div>
      </UserProfileModalProvider>
    </APIProvider>
  );
}
