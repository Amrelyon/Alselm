import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AdminContactMessage,
  AdminDelegateRecord,
  AdminDelegateTask,
  AdminLeadApprovalRecord,
  BallotOption,
  BlockedGroupRecord,
  Candidate,
  CivicEntity,
  CommandType,
  DepartmentName,
  EntityMembership,
  FamilyJoinRequest,
  FamilyRemovalRequest,
  ForceMember,
  GeoBounds,
  GlobalCourtApprovalStatus,
  GlobalCourtSeatRecord,
  GovernanceLevel,
  GuideStep,
  Jurisdiction,
  LeaderCauseDepartment,
  LeaderFundingCause,
  LeaderTreasuryConfig,
  ModerationReportReason,
  NotificationItem,
  ParticipationHistoryEntry,
  PaymentRecord,
  PlatformPaymentConfig,
  Proposal,
  ProposalComment,
  ProposalKind,
  ReportTarget,
  TreasuryFunding,
  UserModerationRecord,
  UserProfile,
  UserReport,
  VoteRecord,
} from '../types/governance';
import { db, handleFirestoreError, OperationType, safeExternalUrl } from './firebase';
import { fallbackBoundsForLevel, normalizeBoundsLiteral } from './geoUtils';
import { getDisplayUniversalId } from './universalId';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  const parsed = Date.parse(String(ts));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sanitizeSteps(steps: GuideStep[]): GuideStep[] {
  return steps
    .filter(
      (s) =>
        s.title.trim() ||
        s.text.trim() ||
        safeExternalUrl(s.videoUrl) ||
        safeExternalUrl(s.imageUrl) ||
        safeExternalUrl(s.linkUrl)
    )
    .slice(0, 15)
    .map((s) => {
      const cleaned: GuideStep = {
        title: s.title.trim().slice(0, 140) || 'Step',
        text: s.text.trim().slice(0, 1500),
      };
      const v = safeExternalUrl(s.videoUrl);
      if (v) cleaned.videoUrl = v.slice(0, 500);
      const img = safeExternalUrl(s.imageUrl);
      if (img) cleaned.imageUrl = img.slice(0, 500);
      const lnk = safeExternalUrl(s.linkUrl);
      if (lnk) {
        cleaned.linkUrl = lnk.slice(0, 500);
        if (s.linkLabel?.trim()) cleaned.linkLabel = s.linkLabel.trim().slice(0, 80);
      }
      return cleaned;
    });
}

export async function ensureUserProfile(firebaseUser: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'account');

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      const nowMs = Date.now();
      const aliradaUid = data.aliradaUid?.trim() || '';
      const needsUniversalSync =
        Boolean(aliradaUid) && data.universalId?.trim() !== aliradaUid;
      const clearLegacyUniversal =
        !aliradaUid && Boolean(data.universalId?.startsWith('ALS-'));
      const staleActivity = !data.lastActiveMs || nowMs - data.lastActiveMs > 15 * 60_000;

      if (needsUniversalSync || clearLegacyUniversal || staleActivity) {
        try {
          const patch: Record<string, unknown> = {
            lastActiveMs: nowMs,
            updatedAt: serverTimestamp(),
          };
          if (needsUniversalSync) {
            patch.universalId = aliradaUid.slice(0, 64);
            data.universalId = aliradaUid.slice(0, 64);
          } else if (clearLegacyUniversal) {
            patch.universalId = '';
            data.universalId = '';
          }
          data.lastActiveMs = nowMs;
          await updateDoc(userRef, patch);
        } catch {
          if (needsUniversalSync) data.universalId = aliradaUid.slice(0, 64);
        }
      }
      // Ensure private PII doc exists
      try {
        const privSnap = await getDoc(privateRef);
        if (!privSnap.exists() && firebaseUser.email) {
          await setDoc(privateRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email.slice(0, 200),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // non-blocking
      }
      return data;
    }

    const nowMs = Date.now();
    const newProfile: Record<string, unknown> = {
      uid: firebaseUser.uid,
      displayName: (firebaseUser.displayName || 'Citizen').slice(0, 120),
      bio: '',
      lastActiveMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (firebaseUser.photoURL) {
      newProfile.photoURL = firebaseUser.photoURL.slice(0, 1000);
    }

    await setDoc(userRef, newProfile);
    if (firebaseUser.email) {
      await setDoc(privateRef, {
        uid: firebaseUser.uid,
        email: firebaseUser.email.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const createdSnap = await getDoc(userRef);
    return (createdSnap.data() as UserProfile) || {
      uid: firebaseUser.uid,
      displayName: (firebaseUser.displayName || 'Citizen').slice(0, 120),
      photoURL: firebaseUser.photoURL || '',
      bio: '',
      lastActiveMs: nowMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function touchUserActivity(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastActiveMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking activity heartbeat
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'photoURL'
      | 'bio'
      | 'countryId'
      | 'countryName'
      | 'cityId'
      | 'cityName'
      | 'districtId'
      | 'districtName'
      | 'familyId'
      | 'familyName'
      | 'aliradaUid'
    >
  >
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
    lastActiveMs: Date.now(),
    updatedAt: serverTimestamp(),
  };

  if (updates.displayName !== undefined) payload.displayName = updates.displayName.trim().slice(0, 120);
  if (updates.photoURL !== undefined) {
    const safePhoto = safeExternalUrl(updates.photoURL);
    payload.photoURL = (safePhoto || updates.photoURL.trim()).slice(0, 1000);
  }
  if (updates.bio !== undefined) payload.bio = updates.bio.trim().slice(0, 500);
  if (updates.countryId !== undefined) payload.countryId = updates.countryId.slice(0, 128);
  if (updates.countryName !== undefined) payload.countryName = updates.countryName.slice(0, 120);
  if (updates.cityId !== undefined) payload.cityId = updates.cityId.slice(0, 128);
  if (updates.cityName !== undefined) payload.cityName = updates.cityName.slice(0, 120);
  if (updates.districtId !== undefined) payload.districtId = updates.districtId.slice(0, 128);
  if (updates.districtName !== undefined) payload.districtName = updates.districtName.slice(0, 120);
  if (updates.familyId !== undefined) payload.familyId = updates.familyId.slice(0, 128);
  if (updates.familyName !== undefined) payload.familyName = updates.familyName.slice(0, 120);
  if (updates.aliradaUid !== undefined) {
    const cleanedAlirada = updates.aliradaUid.trim().slice(0, 64);
    payload.aliradaUid = cleanedAlirada;
    payload.universalId = cleanedAlirada;
  }

  try {
    await updateDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function saveMyAliradaUid(uid: string, aliradaUid: string): Promise<string> {
  const cleaned = aliradaUid.trim().slice(0, 64);
  if (!cleaned) {
    throw new Error('Please enter your Alirada UID number.');
  }
  try {
    await updateDoc(doc(db, 'users', uid), {
      aliradaUid: cleaned,
      universalId: cleaned,
      lastActiveMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createJurisdiction(params: {
  level: 'national' | 'city' | 'district' | 'family';
  name: string;
  parentId: string;
  lat: number;
  lng: number;
  bounds?: GeoBounds;
  placeId?: string;
  uid: string;
}): Promise<Jurisdiction> {
  const id = makeId(params.level);
  const safeLat = Math.max(-90, Math.min(90, Number(params.lat) || 0));
  const safeLng = Math.max(-180, Math.min(180, Number(params.lng) || 0));
  const bounds = params.bounds
    ? normalizeBoundsLiteral(params.bounds)
    : fallbackBoundsForLevel(safeLat, safeLng, params.level);

  const payload: Record<string, unknown> = {
    id,
    level: params.level,
    name: params.name.trim().slice(0, 120),
    parentId: params.parentId.slice(0, 128),
    lat: safeLat,
    lng: safeLng,
    bounds,
    courtPinned: false,
    createdBy: params.uid,
    createdAt: serverTimestamp(),
  };
  if (params.placeId) {
    payload.placeId = params.placeId.slice(0, 256);
  }

  try {
    await setDoc(doc(db, 'jurisdictions', id), payload);
    return {
      id,
      level: params.level,
      name: params.name.trim().slice(0, 120),
      parentId: params.parentId.slice(0, 128),
      lat: safeLat,
      lng: safeLng,
      bounds,
      placeId: params.placeId?.slice(0, 256),
      courtPinned: false,
      createdBy: params.uid,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `jurisdictions/${id}`);
  }
}

export async function repairJurisdictionTerritory(
  existing: Jurisdiction,
  updates: {
    name?: string;
    parentId?: string;
    lat: number;
    lng: number;
    bounds: GeoBounds;
    placeId?: string;
    resetCourtIfInvalid?: boolean;
  }
): Promise<Jurisdiction> {
  const ref = doc(db, 'jurisdictions', existing.id);
  const safeLat = Math.max(-90, Math.min(90, Number(updates.lat) || 0));
  const safeLng = Math.max(-180, Math.min(180, Number(updates.lng) || 0));
  const safeBounds = normalizeBoundsLiteral(updates.bounds);

  const payload: Record<string, unknown> = {
    lat: safeLat,
    lng: safeLng,
    bounds: safeBounds,
  };
  if (updates.name) payload.name = updates.name.trim().slice(0, 120);
  if (updates.parentId) payload.parentId = updates.parentId.slice(0, 128);
  if (updates.placeId) payload.placeId = updates.placeId.slice(0, 256);
  if (updates.resetCourtIfInvalid || !existing.courtPinned) {
    payload.courtPinned = false;
  }

  try {
    await updateDoc(ref, payload);
    return {
      ...existing,
      name: updates.name ? updates.name.trim().slice(0, 120) : existing.name,
      parentId: updates.parentId ? updates.parentId.slice(0, 128) : existing.parentId,
      lat: safeLat,
      lng: safeLng,
      bounds: safeBounds,
      placeId: updates.placeId?.slice(0, 256) || existing.placeId,
      courtPinned: updates.resetCourtIfInvalid || !existing.courtPinned ? false : existing.courtPinned,
    };
  } catch {
    // Non-blocking fallback if user lacks update permissions on someone else's already-bounded doc
    return {
      ...existing,
      lat: safeLat,
      lng: safeLng,
      bounds: safeBounds,
      placeId: updates.placeId?.slice(0, 256) || existing.placeId,
    };
  }
}

export async function pinJurisdictionCourt(params: {
  jurisdiction: Jurisdiction;
  courtLat: number;
  courtLng: number;
  leaderUid: string;
  leaderCandidateId: string;
  leaderVoteId: string;
}): Promise<void> {
  const j = params.jurisdiction;
  const ref = doc(db, 'jurisdictions', j.id);
  const safeLat = Math.max(-90, Math.min(90, Number(params.courtLat)));
  const safeLng = Math.max(-180, Math.min(180, Number(params.courtLng)));
  const bounds = j.bounds
    ? normalizeBoundsLiteral(j.bounds)
    : fallbackBoundsForLevel(j.lat, j.lng, j.level);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      // Seeded jurisdiction being pinned in Firestore for the first time by its elected leader
      await setDoc(ref, {
        id: j.id,
        level: j.level,
        name: j.name.slice(0, 120),
        parentId: j.parentId.slice(0, 128),
        lat: j.lat,
        lng: j.lng,
        bounds,
        ...(j.placeId ? { placeId: j.placeId.slice(0, 256) } : {}),
        courtPinned: true,
        courtLat: safeLat,
        courtLng: safeLng,
        courtPinnedBy: params.leaderUid,
        leaderUid: params.leaderUid,
        leaderCandidateId: params.leaderCandidateId.slice(0, 260),
        leaderVoteId: params.leaderVoteId.slice(0, 300),
        createdBy: params.leaderUid,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        courtPinned: true,
        courtLat: safeLat,
        courtLng: safeLng,
        courtPinnedBy: params.leaderUid,
        leaderUid: params.leaderUid,
        leaderCandidateId: params.leaderCandidateId.slice(0, 260),
        leaderVoteId: params.leaderVoteId.slice(0, 300),
      };
      if (!snap.data()?.bounds) {
        updatePayload.bounds = bounds;
      }
      await updateDoc(ref, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `jurisdictions/${j.id}`);
  }
}

export async function createEntity(params: {
  name: string;
  description: string;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  department: DepartmentName;
  lat: number;
  lng: number;
  creator: UserProfile;
}): Promise<CivicEntity> {
  const id = makeId('entity');
  const membershipId = `${id}_${params.creator.uid}`;
  const batch = writeBatch(db);

  const entityData = {
    id,
    name: params.name.trim().slice(0, 140),
    description: params.description.trim().slice(0, 1000),
    level: params.level,
    scopeId: params.scopeId.slice(0, 128),
    scopeName: params.scopeName.slice(0, 120),
    department: params.department,
    lat: Math.max(-90, Math.min(90, Number(params.lat) || 0)),
    lng: Math.max(-180, Math.min(180, Number(params.lng) || 0)),
    leaderUid: params.creator.uid,
    createdBy: params.creator.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const memberData: Record<string, unknown> = {
    id: membershipId,
    entityId: id,
    uid: params.creator.uid,
    displayName: params.creator.displayName.slice(0, 120),
    status: 'approved',
    role: 'leader',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.creator.photoURL) memberData.photoURL = params.creator.photoURL.slice(0, 1000);

  batch.set(doc(db, 'entities', id), entityData);
  batch.set(doc(db, 'entityMembers', membershipId), memberData);

  try {
    await batch.commit();
    return { ...entityData, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `entities/${id}`);
  }
}

export async function requestJoinEntity(entityId: string, user: UserProfile): Promise<void> {
  const id = `${entityId}_${user.uid}`;
  const payload: Record<string, unknown> = {
    id,
    entityId,
    uid: user.uid,
    displayName: user.displayName.slice(0, 120),
    status: 'pending',
    role: 'member',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (user.photoURL) payload.photoURL = user.photoURL.slice(0, 1000);

  try {
    await setDoc(doc(db, 'entityMembers', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `entityMembers/${id}`);
  }
}

export async function inviteUserToEntity(params: {
  entity: CivicEntity;
  targetUser: UserProfile;
  inviter: UserProfile;
}): Promise<void> {
  const id = `${params.entity.id}_${params.targetUser.uid}`;
  const notifId = makeId('notif');
  const batch = writeBatch(db);

  const memberData: Record<string, unknown> = {
    id,
    entityId: params.entity.id,
    uid: params.targetUser.uid,
    displayName: params.targetUser.displayName.slice(0, 120),
    status: 'invited',
    role: 'member',
    invitedBy: params.inviter.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.targetUser.photoURL) memberData.photoURL = params.targetUser.photoURL.slice(0, 1000);

  batch.set(doc(db, 'entityMembers', id), memberData);
  batch.set(doc(db, 'notifications', notifId), {
    id: notifId,
    recipientUid: params.targetUser.uid,
    senderUid: params.inviter.uid,
    senderName: params.inviter.displayName.slice(0, 120),
    type: 'entity_invite',
    title: `Invited to ${params.entity.name}`,
    message: `${params.inviter.displayName} invited you to join the ${params.entity.department} entity "${params.entity.name}".`,
    level: params.entity.level,
    scopeId: params.entity.scopeId,
    entityId: params.entity.id,
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `entityMembers/${id}`);
  }
}

export async function updateEntityMembershipStatus(
  membership: EntityMembership,
  newStatus: 'approved' | 'rejected'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'entityMembers', membership.id), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `entityMembers/${membership.id}`);
  }
}

export async function castChangeableVote(params: {
  targetType: 'election' | 'proposal' | 'ballot';
  targetKey: string;
  level: GovernanceLevel;
  scopeId: string;
  unitKey?: string;
  choice: string;
  user: UserProfile;
}): Promise<void> {
  const safeKey = params.targetKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 160);
  const voteId = `${safeKey}_${params.user.uid}`;
  const voteRef = doc(db, 'votes', voteId);

  try {
    const existingSnap = await getDoc(voteRef);
    if (existingSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        choice: params.choice.slice(0, 160),
        voterName: params.user.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      };
      if (params.unitKey) updatePayload.unitKey = params.unitKey.slice(0, 128);
      await updateDoc(voteRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id: voteId,
        targetType: params.targetType,
        targetKey: safeKey,
        level: params.level,
        scopeId: params.scopeId.slice(0, 128),
        choice: params.choice.slice(0, 160),
        uid: params.user.uid,
        voterName: params.user.displayName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.unitKey) createPayload.unitKey = params.unitKey.slice(0, 128);
      await setDoc(voteRef, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `votes/${voteId}`);
  }
}

export async function syncEntityWinner(entity: CivicEntity, winnerUid: string): Promise<void> {
  if (!winnerUid || entity.leaderUid === winnerUid) return;
  try {
    await updateDoc(doc(db, 'entities', entity.id), {
      leaderUid: winnerUid,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Only creator/leader/member can update; silently ignore if observer
  }
}

export async function recordAliradaPayment(params: {
  purpose: 'candidacy_fee' | 'force_funding';
  level: GovernanceLevel;
  scopeId: string;
  pointsAmount: number;
  refCode: string;
  orderId: string;
  orderNumber?: string;
  externalOrderId: string;
  uid: string;
}): Promise<PaymentRecord> {
  const safeOrderKey = (params.orderNumber || params.orderId || params.externalOrderId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_');
  const paymentId = safeOrderKey
    ? `pay_${params.uid}_${safeOrderKey}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128)
    : makeId('pay');
  const payload: Record<string, unknown> = {
    id: paymentId,
    uid: params.uid,
    provider: 'alirada',
    purpose: params.purpose,
    level: params.level,
    scopeId: params.scopeId.slice(0, 128),
    amountUsd: params.pointsAmount,
    currency: 'PTS',
    orderId: (params.orderId || params.externalOrderId).slice(0, 128),
    aliradaRefCode: params.refCode.slice(0, 64),
    externalOrderId: params.externalOrderId.slice(0, 128),
    status: 'COMPLETED',
    createdAt: serverTimestamp(),
  };
  if (params.orderNumber) {
    payload.aliradaOrderNumber = String(params.orderNumber).slice(0, 128);
  }
  try {
    const ref = doc(db, 'payments', paymentId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return existingSnap.data() as PaymentRecord;
    }
    await setDoc(ref, payload);
    return {
      ...(payload as unknown as PaymentRecord),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `payments/${paymentId}`);
  }
}

export async function registerCandidate(params: {
  targetType: 'level_leader' | 'entity_leader' | 'admin_lead';
  level: GovernanceLevel;
  scopeId: string;
  entityId?: string;
  user: UserProfile;
  manifesto: string;
  steps: GuideStep[];
  paymentId?: string;
  paymentProvider?: 'alirada';
  amountUsd: number;
}): Promise<Candidate> {
  const year = new Date().getFullYear();
  const baseKey =
    params.targetType === 'admin_lead'
      ? `cand_admin_${year}_${params.user.uid}`
      : params.targetType === 'entity_leader' && params.entityId
      ? `cand_ent_${params.entityId}_${year}_${params.user.uid}`
      : `cand_lvl_${params.level}_${params.scopeId}_${year}_${params.user.uid}`;
  const id = baseKey.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 260);

  const cleanSteps = sanitizeSteps(params.steps);
  const payload: Record<string, unknown> = {
    id,
    targetType: params.targetType,
    level: params.level,
    scopeId: params.scopeId.slice(0, 128),
    uid: params.user.uid,
    displayName: params.user.displayName.slice(0, 120),
    manifesto: params.manifesto.trim().slice(0, 1500),
    steps: cleanSteps,
    paidYear: year,
    amountUsd: params.amountUsd,
    createdAt: serverTimestamp(),
  };
  if (params.entityId) payload.entityId = params.entityId.slice(0, 128);
  if (params.user.photoURL) payload.photoURL = params.user.photoURL.slice(0, 1000);
  if (params.paymentId) payload.paymentId = params.paymentId.slice(0, 128);
  if (params.paymentProvider) payload.paymentProvider = params.paymentProvider;

  try {
    const candRef = doc(db, 'candidates', id);
    const existingSnap = await getDoc(candRef);
    if (existingSnap.exists()) {
      const existingCand = existingSnap.data() as Candidate;
      await editCandidateWithHistory({
        candidate: existingCand,
        editor: params.user,
        manifesto: params.manifesto,
        steps: cleanSteps,
        editReason: 'Updated candidacy platform',
      });
      return {
        ...existingCand,
        manifesto: params.manifesto.trim().slice(0, 1500),
        steps: cleanSteps,
        displayName: params.user.displayName.slice(0, 120),
        ...(params.user.photoURL ? { photoURL: params.user.photoURL.slice(0, 1000) } : {}),
        editCount: (existingCand.editCount || 0) + 1,
        updatedAt: new Date().toISOString(),
      };
    }

    await setDoc(candRef, payload);
    return {
      ...(payload as unknown as Candidate),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `candidates/${id}`);
  }
}

export async function joinOrFundForce(params: {
  level: GovernanceLevel;
  scopeId: string;
  user: UserProfile;
  additionalUsd: number;
  existingMember?: ForceMember;
}): Promise<void> {
  const id = `${params.level}_${params.scopeId}_${params.user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 260);
  const ref = doc(db, 'forceMembers', id);

  try {
    if (params.existingMember) {
      await updateDoc(ref, {
        totalFundedUsd: (params.existingMember.totalFundedUsd || 0) + params.additionalUsd,
        displayName: params.user.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        id,
        level: params.level,
        scopeId: params.scopeId.slice(0, 128),
        uid: params.user.uid,
        displayName: params.user.displayName.slice(0, 120),
        role: 'member',
        totalFundedUsd: params.additionalUsd,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.user.photoURL) payload.photoURL = params.user.photoURL.slice(0, 1000);
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `forceMembers/${id}`);
  }
}

export const DEFAULT_FORCE_CAUSE: LeaderFundingCause = {
  id: 'force_funding',
  title: 'Force Funding',
  department: 'Force',
  description: 'Civic Force enforcement operations, personnel readiness, and equipment.',
  percentage: 25,
  isForce: true,
};

export function getEffectiveLeaderCauses(
  config?: LeaderTreasuryConfig | null
): LeaderFundingCause[] {
  const existing = Array.isArray(config?.causes) ? config!.causes : [];
  if (existing.length === 0) {
    return [{ ...DEFAULT_FORCE_CAUSE }];
  }
  const hasForce = existing.some((c) => c.isForce || c.id === 'force_funding');
  const normalized = existing.slice(0, 20).map((c, idx) => ({
    id: String(c.id || `cause_${idx + 1}`).slice(0, 64),
    title: String(c.title || 'Project').slice(0, 120),
    department: (c.department || (c.isForce ? 'Force' : 'General')) as LeaderCauseDepartment,
    ...(c.description ? { description: String(c.description).slice(0, 300) } : {}),
    percentage: Math.max(0, Math.min(100, Number(c.percentage) || 0)),
    ...(c.isForce || c.id === 'force_funding' ? { isForce: true } : {}),
  }));
  if (!hasForce) {
    return [{ ...DEFAULT_FORCE_CAUSE, percentage: 0 }, ...normalized].slice(0, 20);
  }
  return normalized;
}

export async function saveLeaderTreasuryConfig(params: {
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  leaderUid: string;
  leaderCandidateId?: string;
  leaderVoteId?: string;
  targetAliradaUid: string;
  triggerEnabled: boolean;
  triggerType: LeaderTreasuryConfig['triggerType'];
  targetLockMode: 'flexible' | 'locked';
  enabledServices?: LeaderTreasuryConfig['enabledServices'];
  clientFields?: LeaderTreasuryConfig['clientFields'];
  widgetCode?: string;
  previewToken?: string;
  causes: LeaderFundingCause[];
  actor: UserProfile;
}): Promise<void> {
  const configId = `${params.level}_${params.scopeId}`.slice(0, 300);
  const ref = doc(db, 'leaderTreasuryConfigs', configId);

  const sanitizedCauses = params.causes
    .filter((c) => c.title.trim() || c.isForce || c.id === 'force_funding')
    .slice(0, 20)
    .map((c, idx) => {
      const pct = Math.round(Math.max(0, Math.min(100, Number(c.percentage) || 0)) * 100) / 100;
      const item: LeaderFundingCause = {
        id: (c.isForce || c.id === 'force_funding' ? 'force_funding' : c.id || `cause_${idx + 1}`)
          .replace(/[^a-zA-Z0-9_\-]/g, '_')
          .slice(0, 64),
        title: (c.title.trim() || (c.isForce ? 'Force Funding' : 'Leader Cause')).slice(0, 120),
        department: c.department || (c.isForce ? 'Force' : 'General'),
        percentage: pct,
      };
      if (c.description?.trim()) {
        item.description = c.description.trim().slice(0, 300);
      }
      if (c.isForce || item.id === 'force_funding') {
        item.isForce = true;
      }
      return item;
    });

  const hasForce = sanitizedCauses.some((c) => c.isForce || c.id === 'force_funding');
  const finalCauses = hasForce
    ? sanitizedCauses
    : [{ ...DEFAULT_FORCE_CAUSE, percentage: 0 }, ...sanitizedCauses].slice(0, 20);

  const totalPct =
    Math.round(finalCauses.reduce((sum, c) => sum + c.percentage, 0) * 100) / 100;
  if (totalPct > 100.001) {
    throw new Error(`Total cause allocation (${totalPct}%) cannot exceed 100%.`);
  }

  const cleanServices = (params.enabledServices || [])
    .filter((s) => typeof s === 'string' && s.trim())
    .slice(0, 8);
  const cleanClientFields = (params.clientFields || [])
    .filter((f) => f.name.trim())
    .slice(0, 10)
    .map((f) => ({
      name: f.name.trim().slice(0, 80),
      mandatory: Boolean(f.mandatory),
    }));

  try {
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      scopeName: params.scopeName.trim().slice(0, 120) || params.scopeId.slice(0, 120),
      leaderUid: params.leaderUid.slice(0, 128),
      targetAliradaUid: params.targetAliradaUid.trim().slice(0, 64),
      triggerEnabled: Boolean(params.triggerEnabled),
      triggerType: params.triggerType || 'None',
      targetLockMode: params.targetLockMode,
      enabledServices: cleanServices.length > 0 ? cleanServices : ['p2p_transfer'],
      clientFields: cleanClientFields,
      causes: finalCauses,
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.leaderCandidateId) {
      payload.leaderCandidateId = params.leaderCandidateId.slice(0, 260);
    }
    if (params.leaderVoteId) {
      payload.leaderVoteId = params.leaderVoteId.slice(0, 300);
    }
    if (params.widgetCode && params.widgetCode.trim().length >= 2) {
      payload.widgetCode = params.widgetCode.trim().slice(0, 64);
    }
    if (params.previewToken && params.previewToken.trim().length >= 10) {
      payload.previewToken = params.previewToken.trim().slice(0, 4000);
    }

    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: configId,
        level: params.level,
        scopeId: params.scopeId.slice(0, 128),
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaderTreasuryConfigs/${configId}`);
  }
}

export function buildTreasuryFundingId(
  level: GovernanceLevel,
  scopeId: string,
  txOrOrderKey: string
): string {
  const cleanScope = scopeId.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 40);
  const cleanTx = txOrOrderKey.trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 70);
  return `tfund_${level}_${cleanScope}_${cleanTx || Date.now().toString(36)}`
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
}

function normalizeTxMatch(val?: string): string {
  return (val || '').trim().toLowerCase();
}

function findMatchingExistingFunding(
  candidates: TreasuryFunding[],
  transactionId: string,
  orderNumber?: string
): TreasuryFunding | undefined {
  const targetTx = normalizeTxMatch(transactionId);
  const targetOrder = normalizeTxMatch(orderNumber);
  return candidates.find((item) => {
    const itemTx = normalizeTxMatch(item.transactionId);
    const itemOrder = normalizeTxMatch(item.orderNumber);
    if (targetTx && (itemTx === targetTx || (itemOrder && itemOrder === targetTx))) return true;
    if (targetOrder && (itemOrder === targetOrder || itemTx === targetOrder)) return true;
    return false;
  });
}

export async function recordLeaderTreasuryFunding(params: {
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  leaderUid: string;
  leaderName: string;
  leaderPhoto?: string;
  leaderAliradaUid?: string;
  funder: UserProfile;
  funderAliradaUid: string;
  amountPts: number;
  widgetCode: string;
  transactionId: string;
  orderNumber?: string;
  triggerSource?: string;
  serviceType?: string;
  aliradaStatus?: string;
  clientInfoSummary?: string;
  note?: string;
  existingLevelFundings?: TreasuryFunding[];
}): Promise<TreasuryFunding> {
  const cleanAmount = Math.max(1, Math.min(1000000, Math.round(Number(params.amountPts) || 1)));
  const cleanFunderAliradaUid = (params.funderAliradaUid || getDisplayUniversalId(params.funder))
    .trim()
    .slice(0, 64);
  if (!cleanFunderAliradaUid) {
    throw new Error('Your Alirada UID is required before paying through Alirada.');
  }

  const cleanTxId = params.transactionId.trim().slice(0, 128);
  const cleanOrderNum = (params.orderNumber?.trim() || cleanTxId).slice(0, 128);
  const fundingId = buildTreasuryFundingId(params.level, params.scopeId, cleanOrderNum || cleanTxId);

  // Deduplicate cleanly so the same Alirada receipt / transaction is never written twice
  const localMatch = params.existingLevelFundings
    ? findMatchingExistingFunding(params.existingLevelFundings, cleanTxId, cleanOrderNum)
    : undefined;
  if (localMatch) {
    return localMatch;
  }

  const ref = doc(db, 'treasuryFundings', fundingId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return existingSnap.data() as TreasuryFunding;
    }
  } catch {
    // Proceed to create
  }

  const fundingPayload: Record<string, unknown> = {
    id: fundingId,
    level: params.level,
    scopeId: params.scopeId.slice(0, 128),
    scopeName: params.scopeName.slice(0, 120),
    leaderUid: params.leaderUid.slice(0, 128),
    leaderName: params.leaderName.slice(0, 120),
    funderUid: params.funder.uid,
    funderName: params.funder.displayName.slice(0, 120),
    funderAliradaUid: cleanFunderAliradaUid,
    funderUniversalId: cleanFunderAliradaUid,
    amountPts: cleanAmount,
    currency: 'PTS',
    widgetCode: params.widgetCode.trim().slice(0, 64),
    transactionId: cleanTxId,
    orderNumber: cleanOrderNum,
    aliradaStatus: (params.aliradaStatus || 'Pending Confirmation').trim().slice(0, 64),
    status: 'PENDING',
    createdAt: serverTimestamp(),
  };
  if (params.leaderPhoto) fundingPayload.leaderPhoto = params.leaderPhoto.slice(0, 1000);
  if (params.leaderAliradaUid) {
    fundingPayload.leaderAliradaUid = params.leaderAliradaUid.trim().slice(0, 64);
  }
  if (params.funder.photoURL) fundingPayload.funderPhoto = params.funder.photoURL.slice(0, 1000);
  if (params.triggerSource?.trim()) {
    fundingPayload.triggerSource = params.triggerSource.trim().slice(0, 40);
  }
  if (params.serviceType?.trim()) {
    fundingPayload.serviceType = params.serviceType.trim().slice(0, 64);
  }
  if (params.clientInfoSummary?.trim()) {
    fundingPayload.clientInfoSummary = params.clientInfoSummary.trim().slice(0, 500);
  }
  if (params.note?.trim()) fundingPayload.note = params.note.trim().slice(0, 300);

  const batch = writeBatch(db);
  batch.set(ref, fundingPayload);

  // Notify the elected Leader so they can confirm the incoming transfer through Alirada Payment
  if (params.leaderUid && params.leaderUid !== params.funder.uid) {
    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.leaderUid,
      senderUid: params.funder.uid,
      senderName: params.funder.displayName.slice(0, 120),
      type: 'treasury_payment_pending',
      title: `Confirm Incoming Alirada Funding (${cleanAmount.toLocaleString()} PTS)`,
      message: `${params.funder.displayName} (Alirada UID: ${cleanFunderAliradaUid}) sent ${cleanAmount.toLocaleString()} PTS for ${params.scopeName}. Ref: ${cleanOrderNum}. Open Departments Treasury to confirm it via Alirada Payment so it is counted in the ledger.`,
      level: params.level,
      scopeId: params.scopeId.slice(0, 128),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ...(fundingPayload as unknown as TreasuryFunding),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `treasuryFundings/${fundingId}`);
  }
}

export async function confirmLeaderTreasuryFunding(params: {
  funding: TreasuryFunding;
  leader: UserProfile;
  confirmRef?: string;
  aliradaStatus?: string;
}): Promise<TreasuryFunding> {
  if (params.funding.leaderUid !== params.leader.uid) {
    throw new Error('Only the elected leader receiving this payment can confirm it.');
  }
  if (params.funding.status === 'COMPLETED') {
    return params.funding;
  }

  const ref = doc(db, 'treasuryFundings', params.funding.id);
  const cleanConfirmRef = (
    params.confirmRef?.trim() ||
    params.funding.orderNumber ||
    params.funding.transactionId
  ).slice(0, 128);
  const cleanAliradaStatus = (params.aliradaStatus?.trim() || 'Confirmed').slice(0, 64);

  const batch = writeBatch(db);
  batch.update(ref, {
    status: 'COMPLETED',
    confirmedByUid: params.leader.uid,
    confirmedByName: params.leader.displayName.slice(0, 120),
    aliradaConfirmRef: cleanConfirmRef,
    aliradaStatus: cleanAliradaStatus,
    confirmedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.funding.funderUid && params.funding.funderUid !== params.leader.uid) {
    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.funding.funderUid,
      senderUid: params.leader.uid,
      senderName: params.leader.displayName.slice(0, 120),
      type: 'treasury_payment_confirmed',
      title: `Alirada Funding Confirmed (${params.funding.amountPts.toLocaleString()} PTS)`,
      message: `${params.leader.displayName} confirmed your ${params.funding.amountPts.toLocaleString()} PTS transfer (${cleanConfirmRef}) via Alirada Payment. It is now counted in the ${params.funding.scopeName} ledger.`,
      level: params.funding.level,
      scopeId: params.funding.scopeId.slice(0, 128),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ...params.funding,
      status: 'COMPLETED',
      confirmedByUid: params.leader.uid,
      confirmedByName: params.leader.displayName.slice(0, 120),
      aliradaConfirmRef: cleanConfirmRef,
      aliradaStatus: cleanAliradaStatus,
      confirmedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `treasuryFundings/${params.funding.id}`);
  }
}

export async function createProposal(params: {
  kind: ProposalKind;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  department?: DepartmentName;
  entityId?: string;
  commandType?: CommandType;
  reportTarget?: ReportTarget;
  title: string;
  summary: string;
  steps: GuideStep[];
  ballotOptions: BallotOption[];
  taggedUsers: UserProfile[];
  author: UserProfile;
}): Promise<Proposal> {
  const id = makeId('prop');
  const cleanSteps = sanitizeSteps(params.steps);
  const cleanOptions = params.ballotOptions
    .filter((o) => o.label.trim())
    .slice(0, 8)
    .map((o, idx) => ({
      id: o.id || `opt_${idx + 1}`,
      label: o.label.trim().slice(0, 140),
    }));

  const taggedIds = params.taggedUsers.slice(0, 20).map((u) => u.uid);
  const taggedNames = params.taggedUsers.slice(0, 20).map((u) => u.displayName.slice(0, 120));

  const batch = writeBatch(db);
  const proposalPayload: Record<string, unknown> = {
    id,
    kind: params.kind,
    level: params.level,
    scopeId: params.scopeId.slice(0, 128),
    scopeName: params.scopeName.slice(0, 120),
    title: params.title.trim().slice(0, 200),
    summary: params.summary.trim().slice(0, 3000),
    steps: cleanSteps,
    ballotOptions: cleanOptions,
    taggedUserIds: taggedIds,
    taggedUsersSummary: taggedNames,
    status: params.kind === 'report' || params.kind === 'force_report' ? 'reported' : 'open',
    authorUid: params.author.uid,
    authorName: params.author.displayName.slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.department) proposalPayload.department = params.department;
  if (params.entityId) proposalPayload.entityId = params.entityId.slice(0, 128);
  if (params.commandType) proposalPayload.commandType = params.commandType;
  if (params.reportTarget) proposalPayload.reportTarget = params.reportTarget;
  if (params.author.photoURL) proposalPayload.authorPhoto = params.author.photoURL.slice(0, 1000);

  batch.set(doc(db, 'proposals', id), proposalPayload);

  const notifType: NotificationItem['type'] =
    params.kind === 'court_case'
      ? 'court_tag'
      : params.kind === 'report' || params.kind === 'force_report'
      ? 'report_tag'
      : params.kind === 'group_advice'
      ? 'advice_submitted'
      : 'command_tag';

  const notifHeading =
    params.kind === 'group_advice'
      ? `New Advice for ${params.scopeName}`
      : params.reportTarget === 'higher_court'
      ? `Higher-Level Court Report from ${params.scopeName}`
      : params.commandType === 'higher_court'
      ? `Higher-Level Court Command for ${params.scopeName}`
      : `Tagged in ${params.level.toUpperCase()} ${params.kind.replace('_', ' ')}`;

  for (const tagged of params.taggedUsers.slice(0, 20)) {
    if (tagged.uid === params.author.uid) continue;
    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: tagged.uid,
      senderUid: params.author.uid,
      senderName: params.author.displayName.slice(0, 120),
      type: notifType,
      title: notifHeading,
      message: `${params.author.displayName} posted "${params.title.trim().slice(0, 100)}" in ${params.scopeName}.`,
      level: params.level,
      scopeId: params.scopeId.slice(0, 128),
      proposalId: id,
      ...(params.entityId ? { entityId: params.entityId.slice(0, 128) } : {}),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ...(proposalPayload as unknown as Proposal),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `proposals/${id}`);
  }
}

export async function updateProposalStatus(
  proposalId: string,
  status: 'open' | 'settled' | 'approved' | 'rejected' | 'reported'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'proposals', proposalId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `proposals/${proposalId}`);
  }
}

export async function fetchProposalComments(proposalId: string): Promise<ProposalComment[]> {
  try {
    const q = query(
      collection(db, 'proposals', proposalId, 'comments'),
      where('proposalId', '==', proposalId)
    );
    const snap = await getDocs(q);
    const toMs = (ts: unknown) => {
      if (ts && typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
        return (ts as { toMillis: () => number }).toMillis();
      }
      const parsed = Date.parse(String(ts || ''));
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const list = snap.docs.map((d) => d.data() as ProposalComment);
    list.sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `proposals/${proposalId}/comments`);
  }
}

export async function addProposalComment(params: {
  proposal: Proposal;
  author: UserProfile;
  text: string;
  parentComment?: ProposalComment;
}): Promise<ProposalComment> {
  const commentId = makeId('cmt');
  const isPosterReply = Boolean(
    params.parentComment && params.proposal.authorUid === params.author.uid
  );

  const payload: Record<string, unknown> = {
    id: commentId,
    proposalId: params.proposal.id,
    authorUid: params.author.uid,
    authorName: params.author.displayName.slice(0, 120),
    text: params.text.trim().slice(0, 2000),
    isPosterReply,
    createdAt: serverTimestamp(),
  };
  if (params.author.photoURL) payload.authorPhoto = params.author.photoURL.slice(0, 1000);
  if (params.parentComment) payload.parentCommentId = params.parentComment.id;

  const batch = writeBatch(db);
  batch.set(doc(db, 'proposals', params.proposal.id, 'comments', commentId), payload);

  if (params.parentComment && params.parentComment.authorUid !== params.author.uid) {
    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.parentComment.authorUid,
      senderUid: params.author.uid,
      senderName: params.author.displayName.slice(0, 120),
      type: 'reply',
      title: isPosterReply ? `Poster replied on "${params.proposal.title.slice(0, 60)}"` : `New reply on "${params.proposal.title.slice(0, 60)}"`,
      message: params.text.trim().slice(0, 200),
      level: params.proposal.level,
      scopeId: params.proposal.scopeId,
      proposalId: params.proposal.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return {
      ...(payload as unknown as ProposalComment),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `proposals/${params.proposal.id}/comments/${commentId}`);
  }
}

export async function editProposalWithHistory(params: {
  proposal: Proposal;
  editor: UserProfile;
  title: string;
  summary: string;
  steps: GuideStep[];
  ballotOptions: BallotOption[];
  editReason?: string;
}): Promise<void> {
  const propRef = doc(db, 'proposals', params.proposal.id);
  const cleanTitle = params.title.trim().slice(0, 200);
  const cleanSummary = params.summary.trim().slice(0, 3000);
  if (cleanTitle.length < 2 || cleanSummary.length < 2) {
    throw new Error('Title and description must each be at least 2 characters.');
  }

  const cleanSteps = sanitizeSteps(params.steps);
  const cleanOptions = params.ballotOptions
    .filter((o) => o.label.trim())
    .slice(0, 8)
    .map((o, idx) => ({
      id: o.id || `opt_${idx + 1}`,
      label: o.label.trim().slice(0, 140),
    }));

  try {
    const snap = await getDoc(propRef);
    if (!snap.exists()) {
      throw new Error('Participation record could not be found.');
    }
    const stored = snap.data() as Proposal;
    const nextVersion = (stored.editCount || 0) + 1;
    const historyId = makeId('hist');
    const prevTimeMs = timestampToMs(stored.lastEditedAt || stored.updatedAt || stored.createdAt);

    const historyPayload: Record<string, unknown> = {
      id: historyId,
      targetType: 'proposal',
      targetId: stored.id,
      targetKind: stored.kind,
      level: stored.level,
      scopeId: stored.scopeId.slice(0, 128),
      version: nextVersion,
      editorUid: params.editor.uid,
      editorName: params.editor.displayName.slice(0, 120),
      previousTitle: stored.title,
      previousSummary: stored.summary,
      previousSteps: stored.steps || [],
      previousBallotOptions: stored.ballotOptions || [],
      createdAt: serverTimestamp(),
    };
    if (params.editor.photoURL) historyPayload.editorPhoto = params.editor.photoURL.slice(0, 1000);
    if (params.editReason?.trim()) historyPayload.editReason = params.editReason.trim().slice(0, 400);
    if (prevTimeMs > 0) historyPayload.previousVersionAtMs = prevTimeMs;

    const batch = writeBatch(db);
    batch.set(doc(db, 'participationHistory', historyId), historyPayload);
    batch.update(propRef, {
      title: cleanTitle,
      summary: cleanSummary,
      steps: cleanSteps,
      ballotOptions: cleanOptions,
      editCount: nextVersion,
      lastEditedAt: serverTimestamp(),
      lastHistoryId: historyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `proposals/${params.proposal.id}`);
  }
}

export async function editCommentWithHistory(params: {
  proposal: Proposal;
  comment: ProposalComment;
  editor: UserProfile;
  text: string;
  editReason?: string;
}): Promise<{ updatedComment: ProposalComment; historyEntry: ParticipationHistoryEntry }> {
  const commentRef = doc(db, 'proposals', params.proposal.id, 'comments', params.comment.id);
  const cleanText = params.text.trim().slice(0, 2000);
  if (!cleanText) {
    throw new Error('Comment text cannot be empty.');
  }

  try {
    const snap = await getDoc(commentRef);
    if (!snap.exists()) {
      throw new Error('Comment record could not be found.');
    }
    const stored = snap.data() as ProposalComment;
    const nextVersion = (stored.editCount || 0) + 1;
    const historyId = makeId('hist');
    const prevTimeMs = timestampToMs(stored.lastEditedAt || stored.updatedAt || stored.createdAt);

    const historyPayload: Record<string, unknown> = {
      id: historyId,
      targetType: 'comment',
      targetId: stored.id,
      parentProposalId: params.proposal.id,
      targetKind: stored.isPosterReply ? 'poster_reply' : 'comment',
      level: params.proposal.level,
      scopeId: params.proposal.scopeId.slice(0, 128),
      version: nextVersion,
      editorUid: params.editor.uid,
      editorName: params.editor.displayName.slice(0, 120),
      previousSummary: stored.text,
      createdAt: serverTimestamp(),
    };
    if (params.editor.photoURL) historyPayload.editorPhoto = params.editor.photoURL.slice(0, 1000);
    if (params.editReason?.trim()) historyPayload.editReason = params.editReason.trim().slice(0, 400);
    if (prevTimeMs > 0) historyPayload.previousVersionAtMs = prevTimeMs;

    const batch = writeBatch(db);
    batch.set(doc(db, 'participationHistory', historyId), historyPayload);
    batch.update(commentRef, {
      text: cleanText,
      editCount: nextVersion,
      lastEditedAt: serverTimestamp(),
      lastHistoryId: historyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const nowIso = new Date().toISOString();
    return {
      updatedComment: {
        ...stored,
        text: cleanText,
        editCount: nextVersion,
        lastEditedAt: nowIso,
        lastHistoryId: historyId,
        updatedAt: nowIso,
      },
      historyEntry: {
        ...(historyPayload as unknown as ParticipationHistoryEntry),
        createdAt: nowIso,
      },
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `proposals/${params.proposal.id}/comments/${params.comment.id}`
    );
  }
}

export async function editCandidateWithHistory(params: {
  candidate: Candidate;
  editor: UserProfile;
  manifesto: string;
  steps: GuideStep[];
  editReason?: string;
}): Promise<void> {
  const candRef = doc(db, 'candidates', params.candidate.id);
  const cleanManifesto = params.manifesto.trim().slice(0, 1500);
  if (!cleanManifesto) {
    throw new Error('Candidacy manifesto cannot be empty.');
  }
  const cleanSteps = sanitizeSteps(params.steps).slice(0, 10);

  try {
    const snap = await getDoc(candRef);
    if (!snap.exists()) {
      throw new Error('Candidacy record could not be found.');
    }
    const stored = snap.data() as Candidate;
    const nextVersion = (stored.editCount || 0) + 1;
    const historyId = makeId('hist');
    const prevTimeMs = timestampToMs(stored.lastEditedAt || stored.updatedAt || stored.createdAt);

    const historyPayload: Record<string, unknown> = {
      id: historyId,
      targetType: 'candidate',
      targetId: stored.id,
      targetKind: stored.targetType,
      level: stored.level,
      scopeId: stored.scopeId.slice(0, 128),
      version: nextVersion,
      editorUid: params.editor.uid,
      editorName: params.editor.displayName.slice(0, 120),
      previousSummary: stored.manifesto,
      previousSteps: stored.steps || [],
      createdAt: serverTimestamp(),
    };
    if (params.editor.photoURL) historyPayload.editorPhoto = params.editor.photoURL.slice(0, 1000);
    if (params.editReason?.trim()) historyPayload.editReason = params.editReason.trim().slice(0, 400);
    if (prevTimeMs > 0) historyPayload.previousVersionAtMs = prevTimeMs;

    const batch = writeBatch(db);
    batch.set(doc(db, 'participationHistory', historyId), historyPayload);
    const candUpdate: Record<string, unknown> = {
      manifesto: cleanManifesto,
      steps: cleanSteps,
      displayName: params.editor.displayName.slice(0, 120),
      editCount: nextVersion,
      lastEditedAt: serverTimestamp(),
      lastHistoryId: historyId,
      updatedAt: serverTimestamp(),
    };
    if (params.editor.photoURL) {
      candUpdate.photoURL = params.editor.photoURL.slice(0, 1000);
    }
    batch.update(candRef, candUpdate);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `candidates/${params.candidate.id}`);
  }
}

export async function editEntityWithHistory(params: {
  entity: CivicEntity;
  editor: UserProfile;
  name: string;
  description: string;
  editReason?: string;
}): Promise<void> {
  const entRef = doc(db, 'entities', params.entity.id);
  const cleanName = params.name.trim().slice(0, 140);
  const cleanDescription = params.description.trim().slice(0, 1000);
  if (cleanName.length < 2) {
    throw new Error('Entity name must be at least 2 characters.');
  }

  try {
    const snap = await getDoc(entRef);
    if (!snap.exists()) {
      throw new Error('Entity record could not be found.');
    }
    const stored = snap.data() as CivicEntity;
    const nextVersion = (stored.editCount || 0) + 1;
    const historyId = makeId('hist');
    const prevTimeMs = timestampToMs(stored.lastEditedAt || stored.updatedAt || stored.createdAt);

    const historyPayload: Record<string, unknown> = {
      id: historyId,
      targetType: 'entity',
      targetId: stored.id,
      targetKind: stored.department,
      level: stored.level,
      scopeId: stored.scopeId.slice(0, 128),
      version: nextVersion,
      editorUid: params.editor.uid,
      editorName: params.editor.displayName.slice(0, 120),
      previousTitle: stored.name,
      previousSummary: stored.description,
      createdAt: serverTimestamp(),
    };
    if (params.editor.photoURL) historyPayload.editorPhoto = params.editor.photoURL.slice(0, 1000);
    if (params.editReason?.trim()) historyPayload.editReason = params.editReason.trim().slice(0, 400);
    if (prevTimeMs > 0) historyPayload.previousVersionAtMs = prevTimeMs;

    const batch = writeBatch(db);
    batch.set(doc(db, 'participationHistory', historyId), historyPayload);
    batch.update(entRef, {
      name: cleanName,
      description: cleanDescription,
      editCount: nextVersion,
      lastEditedAt: serverTimestamp(),
      lastHistoryId: historyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `entities/${params.entity.id}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export function getMembersForLevel(
  level: GovernanceLevel,
  scopeId: string,
  allUsers: UserProfile[],
  entityMembers?: EntityMembership[],
  entityId?: string
): UserProfile[] {
  if (entityId && entityMembers) {
    const approvedIds = new Set(
      entityMembers
        .filter((m) => m.entityId === entityId && m.status === 'approved')
        .map((m) => m.uid)
    );
    return allUsers.filter((u) => approvedIds.has(u.uid));
  }
  if (level === 'global') {
    return allUsers;
  }
  if (level === 'national') {
    return allUsers.filter((u) => u.countryId === scopeId);
  }
  if (level === 'city') {
    return allUsers.filter((u) => u.cityId === scopeId);
  }
  if (level === 'district') {
    return allUsers.filter((u) => u.districtId === scopeId);
  }
  return allUsers.filter((u) => u.familyId === scopeId);
}

export function isEligibleToVoteLevelLeader(
  level: GovernanceLevel,
  scopeId: string,
  profile: UserProfile | null
): { eligible: boolean; reason?: string } {
  if (!profile) {
    return { eligible: false, reason: 'Sign in with Google to vote.' };
  }
  if (level === 'global') {
    return { eligible: true };
  }
  if (level === 'national') {
    if (profile.countryId === scopeId) return { eligible: true };
    return { eligible: false, reason: 'Only citizens belonging to this Nation can elect its National Leader.' };
  }
  if (level === 'city') {
    if (profile.cityId === scopeId) return { eligible: true };
    return { eligible: false, reason: 'Only citizens belonging to this City can elect its City Leader.' };
  }
  if (level === 'district') {
    if (profile.districtId === scopeId) return { eligible: true };
    return { eligible: false, reason: 'Only citizens belonging to this District can elect its District Leader.' };
  }
  if (profile.familyId === scopeId) return { eligible: true };
  return { eligible: false, reason: 'Only members belonging to this Family can elect its Family Leader.' };
}

export function computeMajorityTally(votes: VoteRecord[]) {
  let approve = 0;
  let reject = 0;
  const byUnit: Record<string, { approve: number; reject: number }> = {};

  for (const v of votes) {
    const unit = v.unitKey || 'General';
    if (!byUnit[unit]) byUnit[unit] = { approve: 0, reject: 0 };
    if (v.choice === 'approve') {
      approve += 1;
      byUnit[unit].approve += 1;
    } else if (v.choice === 'reject') {
      reject += 1;
      byUnit[unit].reject += 1;
    }
  }

  let unitApprove = 0;
  let unitReject = 0;
  for (const u of Object.values(byUnit)) {
    if (u.approve > u.reject) unitApprove += 1;
    else if (u.reject > u.approve) unitReject += 1;
  }

  return { approve, reject, byUnit, unitApprove, unitReject };
}

export function isUserModerationActive(record?: UserModerationRecord | null): {
  restricted: boolean;
  kind: 'blocked' | 'frozen' | null;
  untilMs?: number;
  reason?: string;
} {
  if (!record || record.status === 'active') {
    return { restricted: false, kind: null };
  }
  if (record.status === 'blocked') {
    return { restricted: true, kind: 'blocked', reason: record.reason };
  }
  if (record.status === 'frozen' && Number(record.frozenUntilMs) > Date.now()) {
    return {
      restricted: true,
      kind: 'frozen',
      untilMs: Number(record.frozenUntilMs),
      reason: record.reason,
    };
  }
  return { restricted: false, kind: null };
}

export const FAMILY_ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function formatRelativeActivity(lastActiveMs?: number, nowMs = Date.now()): string {
  if (!lastActiveMs || lastActiveMs <= 0) return 'No recorded activity';
  const diff = Math.max(0, nowMs - lastActiveMs);
  if (diff < 5 * 60_000) return 'Online now';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function getMemberActivityStatus(
  user: UserProfile,
  userModerations: UserModerationRecord[] = [],
  nowMs = Date.now()
): {
  active: boolean;
  statusLabel: 'Active' | 'Inactive';
  detail: string;
  lastSeenText: string;
} {
  const modRecord = userModerations.find((m) => m.uid === user.uid);
  const modState = isUserModerationActive(modRecord);
  const lastSeenText = formatRelativeActivity(user.lastActiveMs, nowMs);

  if (modState.restricted) {
    return {
      active: false,
      statusLabel: 'Inactive',
      detail: modState.kind === 'blocked' ? 'Blocked by Admin' : 'Frozen by Admin',
      lastSeenText,
    };
  }

  if (!user.lastActiveMs || nowMs - user.lastActiveMs > FAMILY_ACTIVE_WINDOW_MS) {
    return {
      active: false,
      statusLabel: 'Inactive',
      detail: user.lastActiveMs ? `Inactive (${lastSeenText})` : 'No recent activity',
      lastSeenText,
    };
  }

  return {
    active: true,
    statusLabel: 'Active',
    detail: lastSeenText,
    lastSeenText,
  };
}

export function getFamilyMemberBreakdown(
  familyId: string,
  allUsers: UserProfile[],
  userModerations: UserModerationRecord[] = [],
  excludeUid?: string
) {
  const allMembers = allUsers.filter(
    (u) => u.familyId === familyId && (!excludeUid || u.uid !== excludeUid)
  );
  const activeMembers = allMembers.filter((u) => getMemberActivityStatus(u, userModerations).active);
  const inactiveMembers = allMembers.filter((u) => !getMemberActivityStatus(u, userModerations).active);
  const votingPool = activeMembers.length > 0 ? activeMembers : allMembers;
  const majorityThreshold = votingPool.length > 0 ? Math.floor(votingPool.length / 2) + 1 : 0;

  return {
    allMembers,
    activeMembers,
    inactiveMembers,
    votingPool,
    majorityThreshold,
  };
}

export async function ensureSeededFamilyDoc(family: Jurisdiction, creatorUid: string): Promise<void> {
  const ref = doc(db, 'jurisdictions', family.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: family.id,
        level: 'family',
        name: family.name.slice(0, 120),
        parentId: family.parentId.slice(0, 128),
        lat: family.lat,
        lng: family.lng,
        ...(family.bounds ? { bounds: normalizeBoundsLiteral(family.bounds) } : {}),
        courtPinned: Boolean(family.courtPinned),
        ...(typeof family.courtLat === 'number' ? { courtLat: family.courtLat } : {}),
        ...(typeof family.courtLng === 'number' ? { courtLng: family.courtLng } : {}),
        createdBy: creatorUid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `jurisdictions/${family.id}`);
  }
}

export async function requestJoinFamily(params: {
  family: Jurisdiction;
  applicant: UserProfile;
  existingFamilyMembers: UserProfile[];
  activeFamilyMembersCount?: number;
}): Promise<void> {
  const reqId = `${params.family.id}_${params.applicant.uid}`.slice(0, 260);
  const reqRef = doc(db, 'familyJoinRequests', reqId);
  const trackedMemberCount =
    params.activeFamilyMembersCount !== undefined
      ? params.activeFamilyMembersCount
      : params.existingFamilyMembers.length;

  try {
    const snap = await getDoc(reqRef);
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      id: reqId,
      familyId: params.family.id,
      familyName: params.family.name.slice(0, 120),
      applicantUid: params.applicant.uid,
      applicantName: params.applicant.displayName.slice(0, 120),
      approvals: [],
      rejections: [],
      status: 'pending',
      totalMembersAtAction: trackedMemberCount,
      updatedAt: serverTimestamp(),
    };
    if (params.applicant.photoURL) {
      payload.applicantPhoto = params.applicant.photoURL.slice(0, 1000);
    }
    if (params.applicant.universalId || params.applicant.aliradaUid) {
      payload.applicantUniversalId = getDisplayUniversalId(params.applicant).slice(0, 64);
    }

    if (snap.exists()) {
      batch.update(reqRef, {
        approvals: [],
        rejections: [],
        status: 'pending',
        totalMembersAtAction: trackedMemberCount,
        applicantName: params.applicant.displayName.slice(0, 120),
        ...(params.applicant.photoURL ? { applicantPhoto: params.applicant.photoURL.slice(0, 1000) } : {}),
        ...(getDisplayUniversalId(params.applicant)
          ? { applicantUniversalId: getDisplayUniversalId(params.applicant).slice(0, 64) }
          : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reqRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    for (const member of params.existingFamilyMembers.slice(0, 20)) {
      if (member.uid === params.applicant.uid) continue;
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: member.uid,
        senderUid: params.applicant.uid,
        senderName: params.applicant.displayName.slice(0, 120),
        type: 'family_join_request',
        title: `Family Join Request: ${params.family.name}`,
        message: `${params.applicant.displayName} requested to join "${params.family.name}". Majority approval from active Family members is required.`,
        level: 'family',
        scopeId: params.family.id,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `familyJoinRequests/${reqId}`);
  }
}

export async function voteFamilyJoinRequest(params: {
  request: FamilyJoinRequest;
  voter: UserProfile;
  accept: boolean;
  activeFamilyMemberUids: string[];
  fallbackMembersCount?: number;
}): Promise<void> {
  const reqRef = doc(db, 'familyJoinRequests', params.request.id);
  const nextApprovals = params.request.approvals.filter((u) => u !== params.voter.uid);
  const nextRejections = params.request.rejections.filter((u) => u !== params.voter.uid);

  if (params.accept) {
    nextApprovals.push(params.voter.uid);
  } else {
    nextRejections.push(params.voter.uid);
  }

  const activeSet = new Set(params.activeFamilyMemberUids);
  if (activeSet.size > 0) activeSet.add(params.voter.uid);

  const countedApprovals =
    activeSet.size > 0 ? nextApprovals.filter((u) => activeSet.has(u)) : nextApprovals;
  const countedRejections =
    activeSet.size > 0 ? nextRejections.filter((u) => activeSet.has(u)) : nextRejections;

  const activePoolCount = Math.max(
    1,
    activeSet.size > 0 ? activeSet.size : params.fallbackMembersCount || 1
  );
  const majorityThreshold = Math.floor(activePoolCount / 2) + 1;

  let nextStatus: FamilyJoinRequest['status'] = 'pending';
  if (countedApprovals.length >= majorityThreshold) {
    nextStatus = 'approved';
  } else if (countedRejections.length >= majorityThreshold) {
    nextStatus = 'rejected';
  }

  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      approvals: countedApprovals.slice(0, 100),
      rejections: countedRejections.slice(0, 100),
      status: nextStatus,
      totalMembersAtAction: activePoolCount,
      updatedAt: serverTimestamp(),
    });

    if (nextStatus === 'approved' && params.request.status !== 'approved') {
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.request.applicantUid,
        senderUid: params.voter.uid,
        senderName: params.voter.displayName.slice(0, 120),
        type: 'family_join_approved',
        title: `Accepted into ${params.request.familyName}`,
        message: `Majority of active ${params.request.familyName} members (${countedApprovals.length}/${activePoolCount}) accepted your request to join.`,
        level: 'family',
        scopeId: params.request.familyId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `familyJoinRequests/${params.request.id}`);
  }
}

export async function completeApprovedFamilyJoin(
  req: FamilyJoinRequest,
  user: UserProfile
): Promise<void> {
  if (req.applicantUid !== user.uid || req.status !== 'approved') return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), {
      familyId: req.familyId,
      familyName: req.familyName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'familyJoinRequests', req.id), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `familyJoinRequests/${req.id}`);
  }
}

export async function requestRemoveFamilyMember(params: {
  family: Jurisdiction;
  targetMember: UserProfile;
  actor: UserProfile;
  reason?: string;
  activeFamilyMemberUids: string[];
}): Promise<void> {
  if (params.targetMember.uid === params.actor.uid) return;
  const reqId = `${params.family.id}_${params.targetMember.uid}`.slice(0, 260);
  const reqRef = doc(db, 'familyRemovalRequests', reqId);

  const activeSet = new Set(params.activeFamilyMemberUids);
  activeSet.add(params.actor.uid);
  const activeCount = Math.max(1, activeSet.size);
  const majorityThreshold = Math.floor(activeCount / 2) + 1;

  const initialApprovals = [params.actor.uid];
  const nextStatus: FamilyRemovalRequest['status'] =
    initialApprovals.length >= majorityThreshold ? 'removed' : 'pending';

  try {
    const snap = await getDoc(reqRef);
    const batch = writeBatch(db);
    const baseFields: Record<string, unknown> = {
      familyId: params.family.id,
      familyName: params.family.name.slice(0, 120),
      targetUid: params.targetMember.uid,
      targetName: params.targetMember.displayName.slice(0, 120),
      initiatedByUid: params.actor.uid,
      initiatedByName: params.actor.displayName.slice(0, 120),
      approvals: initialApprovals,
      rejections: [],
      status: nextStatus,
      activeMembersAtAction: activeCount,
      updatedAt: serverTimestamp(),
    };
    if (params.targetMember.photoURL) {
      baseFields.targetPhoto = params.targetMember.photoURL.slice(0, 1000);
    }
    if (getDisplayUniversalId(params.targetMember)) {
      baseFields.targetUniversalId = getDisplayUniversalId(params.targetMember).slice(0, 64);
    }
    if (params.reason?.trim()) {
      baseFields.reason = params.reason.trim().slice(0, 500);
    }

    if (snap.exists()) {
      batch.update(reqRef, {
        initiatedByUid: params.actor.uid,
        initiatedByName: params.actor.displayName.slice(0, 120),
        reason: (params.reason || '').trim().slice(0, 500),
        approvals: initialApprovals,
        rejections: [],
        status: nextStatus,
        activeMembersAtAction: activeCount,
        targetName: params.targetMember.displayName.slice(0, 120),
        ...(params.targetMember.photoURL
          ? { targetPhoto: params.targetMember.photoURL.slice(0, 1000) }
          : {}),
        ...(getDisplayUniversalId(params.targetMember)
          ? { targetUniversalId: getDisplayUniversalId(params.targetMember).slice(0, 64) }
          : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reqRef, {
        id: reqId,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }

    if (nextStatus === 'removed') {
      batch.update(doc(db, 'users', params.targetMember.uid), {
        familyId: '',
        familyName: '',
        updatedAt: serverTimestamp(),
      });
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.targetMember.uid,
        senderUid: params.actor.uid,
        senderName: params.actor.displayName.slice(0, 120),
        type: 'family_member_removed',
        title: `Removed from ${params.family.name}`,
        message: `Majority of active members (${initialApprovals.length}/${activeCount}) removed you from "${params.family.name}".`,
        level: 'family',
        scopeId: params.family.id,
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      const recipients = Array.from(activeSet)
        .filter((uid) => uid !== params.actor.uid && uid !== params.targetMember.uid)
        .slice(0, 20);
      for (const uid of recipients) {
        const notifId = makeId('notif');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: uid,
          senderUid: params.actor.uid,
          senderName: params.actor.displayName.slice(0, 120),
          type: 'family_removal_vote',
          title: `Family Removal Motion: ${params.targetMember.displayName}`,
          message: `${params.actor.displayName} proposed removing ${params.targetMember.displayName} from "${params.family.name}" (majority of active members required).`,
          level: 'family',
          scopeId: params.family.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `familyRemovalRequests/${reqId}`);
  }
}

export async function voteFamilyRemovalRequest(params: {
  request: FamilyRemovalRequest;
  voter: UserProfile;
  approveRemoval: boolean;
  activeFamilyMemberUids: string[];
}): Promise<void> {
  if (params.voter.uid === params.request.targetUid) return;
  const reqRef = doc(db, 'familyRemovalRequests', params.request.id);

  const activeSet = new Set(params.activeFamilyMemberUids);
  activeSet.add(params.voter.uid);

  const nextApprovals = params.request.approvals.filter(
    (u) => u !== params.voter.uid && u !== params.request.targetUid
  );
  const nextRejections = params.request.rejections.filter(
    (u) => u !== params.voter.uid && u !== params.request.targetUid
  );

  if (params.approveRemoval) {
    nextApprovals.push(params.voter.uid);
  } else {
    nextRejections.push(params.voter.uid);
  }

  const countedApprovals = nextApprovals.filter((u) => activeSet.has(u));
  const countedRejections = nextRejections.filter((u) => activeSet.has(u));

  const activeCount = Math.max(1, activeSet.size);
  const majorityThreshold = Math.floor(activeCount / 2) + 1;

  let nextStatus: FamilyRemovalRequest['status'] = 'pending';
  if (countedApprovals.length >= majorityThreshold) {
    nextStatus = 'removed';
  } else if (countedRejections.length >= majorityThreshold) {
    nextStatus = 'rejected';
  }

  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      approvals: countedApprovals.slice(0, 100),
      rejections: countedRejections.slice(0, 100),
      status: nextStatus,
      activeMembersAtAction: activeCount,
      updatedAt: serverTimestamp(),
    });

    if (nextStatus === 'removed') {
      batch.update(doc(db, 'users', params.request.targetUid), {
        familyId: '',
        familyName: '',
        updatedAt: serverTimestamp(),
      });
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.request.targetUid,
        senderUid: params.voter.uid,
        senderName: params.voter.displayName.slice(0, 120),
        type: 'family_member_removed',
        title: `Removed from ${params.request.familyName}`,
        message: `Majority of active members (${countedApprovals.length}/${activeCount}) removed you from "${params.request.familyName}".`,
        level: 'family',
        scopeId: params.request.familyId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `familyRemovalRequests/${params.request.id}`);
  }
}

export async function submitModerationReport(params: {
  targetType: 'user' | 'group' | 'entity' | 'proposal';
  targetId: string;
  targetUid?: string;
  targetName: string;
  reason: ModerationReportReason;
  details: string;
  reporter: UserProfile;
}): Promise<UserReport> {
  const id = makeId('rep');
  const payload: Record<string, unknown> = {
    id,
    targetType: params.targetType,
    targetId: params.targetId.slice(0, 260),
    targetName: params.targetName.trim().slice(0, 200) || 'Target',
    reason: params.reason,
    details: params.details.trim().slice(0, 1500),
    reporterUid: params.reporter.uid,
    reporterName: params.reporter.displayName.slice(0, 120),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.targetUid) payload.targetUid = params.targetUid.slice(0, 128);

  try {
    await setDoc(doc(db, 'userReports', id), payload);
    return {
      ...(payload as unknown as UserReport),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `userReports/${id}`);
  }
}

export async function updateModerationReportStatus(params: {
  reportId: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  reviewer: UserProfile;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'userReports', params.reportId), {
      status: params.status,
      ...(params.resolutionNote !== undefined
        ? { resolutionNote: params.resolutionNote.trim().slice(0, 500) }
        : {}),
      reviewedBy: params.reviewer.uid,
      reviewedByName: params.reviewer.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `userReports/${params.reportId}`);
  }
}

export async function setUserModerationStatus(params: {
  targetUid: string;
  targetName: string;
  status: 'active' | 'frozen' | 'blocked';
  freezeHours?: number;
  freezeDurationLabel?: string;
  reason?: string;
  actor: UserProfile;
}): Promise<void> {
  const ref = doc(db, 'userModeration', params.targetUid);
  const frozenUntilMs =
    params.status === 'frozen'
      ? Date.now() + Math.max(1, Math.round((params.freezeHours || 24) * 3600_000))
      : 0;

  try {
    const snap = await getDoc(ref);
    const batch = writeBatch(db);
    const baseFields: Record<string, unknown> = {
      displayName: params.targetName.slice(0, 120),
      status: params.status,
      frozenUntilMs,
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.freezeDurationLabel !== undefined) {
      baseFields.freezeDurationLabel = params.freezeDurationLabel.slice(0, 80);
    }
    if (params.reason !== undefined) {
      baseFields.reason = params.reason.trim().slice(0, 500);
    }

    if (snap.exists()) {
      batch.update(ref, baseFields);
    } else {
      batch.set(ref, {
        uid: params.targetUid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }

    if (params.targetUid !== params.actor.uid) {
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: params.targetUid,
        senderUid: params.actor.uid,
        senderName: params.actor.displayName.slice(0, 120),
        type: 'admin_moderation',
        title:
          params.status === 'blocked'
            ? 'Account Blocked by Admin Panel'
            : params.status === 'frozen'
            ? `Account Frozen (${params.freezeDurationLabel || `${params.freezeHours || 24}h`})`
            : 'Account Moderation Cleared (Unblocked)',
        message:
          params.reason?.trim() ||
          (params.status === 'active'
            ? 'Your account participation access has been restored.'
            : 'Admin Panel updated your participation status.'),
        level: 'global',
        scopeId: 'global',
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userModeration/${params.targetUid}`);
  }
}

export async function setGroupBlockStatus(params: {
  groupId: string;
  groupType: 'jurisdiction' | 'entity';
  level: GovernanceLevel;
  name: string;
  blocked: boolean;
  reason?: string;
  actor: UserProfile;
}): Promise<void> {
  const ref = doc(db, 'blockedGroups', params.groupId);
  try {
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      level: params.level,
      name: params.name.slice(0, 140),
      blocked: params.blocked,
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.reason !== undefined) {
      payload.reason = params.reason.trim().slice(0, 500);
    }
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: params.groupId,
        groupType: params.groupType,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `blockedGroups/${params.groupId}`);
  }
}

export async function saveAliradaPaymentConfig(params: {
  refCode: string;
  pointsAmount: number;
  previewToken: string;
  quickPayWidgetCode?: string;
  quickPayPreviewToken?: string;
  actor: UserProfile;
}): Promise<void> {
  const ref = doc(db, 'platformSettings', 'alirada');
  try {
    const snap = await getDoc(ref);
    const baseFields: Record<string, unknown> = {
      refCode: params.refCode.trim().slice(0, 64),
      pointsAmount: Math.max(1, Math.min(100000, Number(params.pointsAmount) || 60)),
      previewToken: params.previewToken.trim().slice(0, 4000),
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.quickPayWidgetCode?.trim()) {
      baseFields.quickPayWidgetCode = params.quickPayWidgetCode.trim().slice(0, 64);
    }
    if (params.quickPayPreviewToken?.trim()) {
      baseFields.quickPayPreviewToken = params.quickPayPreviewToken.trim().slice(0, 4000);
    }
    if (snap.exists()) {
      await updateDoc(ref, baseFields);
    } else {
      await setDoc(ref, {
        id: 'alirada',
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformSettings/alirada');
  }
}

export async function submitAdminLeadForGlobalCourt(params: {
  user: UserProfile;
  candidateId?: string;
}): Promise<void> {
  const ref = doc(db, 'adminLeadApprovals', params.user.uid);
  try {
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      displayName: params.user.displayName.slice(0, 120),
      globalCourtStatus: 'pending',
      updatedAt: serverTimestamp(),
    };
    if (params.user.photoURL) payload.photoURL = params.user.photoURL.slice(0, 1000);
    if (getDisplayUniversalId(params.user)) {
      payload.universalId = getDisplayUniversalId(params.user).slice(0, 64);
    }
    if (params.candidateId) payload.candidateId = params.candidateId.slice(0, 260);

    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        uid: params.user.uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminLeadApprovals/${params.user.uid}`);
  }
}

export async function delegateAdminTasks(params: {
  targetUser: UserProfile;
  tasks: AdminDelegateTask[];
  actor: UserProfile;
  approveImmediately?: boolean;
}): Promise<void> {
  const ref = doc(db, 'adminDelegates', params.targetUser.uid);
  const cleanTasks: AdminDelegateTask[] =
    params.tasks.length > 0 ? params.tasks.slice(0, 4) : ['moderate_users'];
  const status: GlobalCourtApprovalStatus = params.approveImmediately ? 'approved' : 'pending';

  try {
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      displayName: params.targetUser.displayName.slice(0, 120),
      delegatedBy: params.actor.uid,
      delegatedByName: params.actor.displayName.slice(0, 120),
      tasks: cleanTasks,
      globalCourtStatus: status,
      updatedAt: serverTimestamp(),
    };
    if (params.targetUser.photoURL) payload.photoURL = params.targetUser.photoURL.slice(0, 1000);
    if (getDisplayUniversalId(params.targetUser)) {
      payload.universalId = getDisplayUniversalId(params.targetUser).slice(0, 64);
    }
    if (params.approveImmediately) {
      payload.reviewedByUid = params.actor.uid;
      payload.reviewedByName = params.actor.displayName.slice(0, 120);
    }

    const batch = writeBatch(db);
    if (snap.exists()) {
      batch.update(ref, payload);
    } else {
      batch.set(ref, {
        uid: params.targetUser.uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.targetUser.uid,
      senderUid: params.actor.uid,
      senderName: params.actor.displayName.slice(0, 120),
      type: 'global_court_review',
      title: params.approveImmediately
        ? 'Appointed & Approved as Admin Delegate'
        : 'Delegated Admin Tasks (Awaiting Global Court Approval)',
      message: `${params.actor.displayName} delegated Admin tasks (${cleanTasks.join(', ')}) to you.`,
      level: 'global',
      scopeId: 'global',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminDelegates/${params.targetUser.uid}`);
  }
}

export async function reviewAdminLeadByGlobalCourt(params: {
  targetUser: Pick<UserProfile, 'uid' | 'displayName' | 'photoURL' | 'universalId'>;
  candidateId?: string;
  decision: 'approved' | 'rejected';
  note?: string;
  reviewer: UserProfile;
  delegatesToReject?: AdminDelegateRecord[];
}): Promise<void> {
  const leadRef = doc(db, 'adminLeadApprovals', params.targetUser.uid);
  try {
    const snap = await getDoc(leadRef);
    const batch = writeBatch(db);
    const fields: Record<string, unknown> = {
      displayName: params.targetUser.displayName.slice(0, 120),
      globalCourtStatus: params.decision,
      reviewedByUid: params.reviewer.uid,
      reviewedByName: params.reviewer.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (params.targetUser.photoURL) fields.photoURL = params.targetUser.photoURL.slice(0, 1000);
    if (getDisplayUniversalId(params.targetUser)) {
      fields.universalId = getDisplayUniversalId(params.targetUser).slice(0, 64);
    }
    if (params.candidateId) fields.candidateId = params.candidateId.slice(0, 260);
    if (params.note !== undefined) fields.reviewNote = params.note.trim().slice(0, 500);

    if (snap.exists()) {
      batch.update(leadRef, fields);
    } else {
      batch.set(leadRef, {
        uid: params.targetUser.uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }

    if (params.decision === 'rejected' && params.delegatesToReject && params.delegatesToReject.length > 0) {
      for (const del of params.delegatesToReject) {
        if (del.globalCourtStatus !== 'rejected') {
          batch.update(doc(db, 'adminDelegates', del.uid), {
            globalCourtStatus: 'rejected',
            reviewedByUid: params.reviewer.uid,
            reviewedByName: params.reviewer.displayName.slice(0, 120),
            reviewNote: params.note?.trim() || 'Rejected alongside Admin Panel Leader by Global Court.',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.targetUser.uid,
      senderUid: params.reviewer.uid,
      senderName: params.reviewer.displayName.slice(0, 120),
      type: 'global_court_review',
      title: `Global Court ${params.decision === 'approved' ? 'Approved' : 'Rejected'} Admin Panel Lead`,
      message:
        params.decision === 'approved'
          ? `${params.reviewer.displayName} (Global Court Member) approved your Admin Panel Leadership.`
          : `${params.reviewer.displayName} (Global Court Member) rejected your Admin Panel Leadership and delegates.`,
      level: 'global',
      scopeId: 'global',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `adminLeadApprovals/${params.targetUser.uid}`);
  }
}

export async function reviewAdminDelegateByGlobalCourt(params: {
  delegate: AdminDelegateRecord;
  decision: 'approved' | 'rejected';
  note?: string;
  reviewer: UserProfile;
}): Promise<void> {
  const ref = doc(db, 'adminDelegates', params.delegate.uid);
  try {
    const batch = writeBatch(db);
    batch.update(ref, {
      globalCourtStatus: params.decision,
      reviewedByUid: params.reviewer.uid,
      reviewedByName: params.reviewer.displayName.slice(0, 120),
      ...(params.note !== undefined ? { reviewNote: params.note.trim().slice(0, 500) } : {}),
      updatedAt: serverTimestamp(),
    });

    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.delegate.uid,
      senderUid: params.reviewer.uid,
      senderName: params.reviewer.displayName.slice(0, 120),
      type: 'global_court_review',
      title: `Global Court ${params.decision === 'approved' ? 'Approved' : 'Rejected'} Admin Delegation`,
      message: `${params.reviewer.displayName} (Global Court Member) ${params.decision} your delegated Admin Panel tasks.`,
      level: 'global',
      scopeId: 'global',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `adminDelegates/${params.delegate.uid}`);
  }
}

export async function syncGlobalCourtSeat(params: {
  user: UserProfile;
  level: 'global' | 'national';
  scopeId: string;
  scopeName: string;
  candidateId: string;
  voteId: string;
}): Promise<void> {
  const ref = doc(db, 'globalCourtSeats', params.user.uid);
  try {
    const snap = await getDoc(ref);
    const fields: Omit<GlobalCourtSeatRecord, 'uid' | 'createdAt' | 'updatedAt'> = {
      displayName: params.user.displayName.slice(0, 120),
      level: params.level,
      scopeId: params.scopeId.slice(0, 128),
      scopeName: params.scopeName.slice(0, 120),
      candidateId: params.candidateId.slice(0, 260),
      voteId: params.voteId.slice(0, 300),
    };
    if (snap.exists()) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.user.uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking if election proof is pending
  }
}

export function findElectedLeaderCandidate(
  level: GovernanceLevel,
  scopeId: string,
  candidates: Candidate[],
  votes: VoteRecord[]
): Candidate | null {
  const scopeCandidates = candidates.filter(
    (c) => c.targetType === 'level_leader' && c.level === level && c.scopeId === scopeId
  );
  if (scopeCandidates.length === 0) return null;

  const electionVotes = votes.filter(
    (v) => v.targetKey === `elec_${level}_${scopeId}`
  );
  const voteCounts = new Map<string, number>();
  for (const v of electionVotes) {
    voteCounts.set(v.choice, (voteCounts.get(v.choice) || 0) + 1);
  }

  let best: Candidate | null = null;
  let bestVotes = 0;
  for (const cand of scopeCandidates) {
    const count = voteCounts.get(cand.uid) || 0;
    if (count > bestVotes) {
      bestVotes = count;
      best = cand;
    }
  }
  return bestVotes > 0 ? best : null;
}

export function isMemberOfGovernanceGroup(params: {
  user: UserProfile | null;
  level: GovernanceLevel;
  scopeId: string;
  entity?: CivicEntity | null;
  entityMembers?: EntityMembership[];
}): boolean {
  const { user, level, scopeId, entity, entityMembers = [] } = params;
  if (!user) return false;
  if (entity) {
    if (entity.createdBy === user.uid || entity.leaderUid === user.uid) return true;
    return entityMembers.some(
      (m) => m.entityId === entity.id && m.uid === user.uid && m.status === 'approved'
    );
  }
  if (level === 'global') return true;
  if (level === 'national') return user.countryId === scopeId;
  if (level === 'city') return user.cityId === scopeId;
  if (level === 'district') return user.districtId === scopeId;
  return user.familyId === scopeId;
}

export function getParentGovernanceTarget(
  level: GovernanceLevel,
  scopeId: string,
  jurisdictions: Jurisdiction[]
): { level: GovernanceLevel; scopeId: string; scopeName: string } | null {
  if (level === 'global') return null;
  if (level === 'national') {
    return { level: 'global', scopeId: 'global', scopeName: 'Global Commons' };
  }
  const current = jurisdictions.find((j) => j.id === scopeId);
  if (!current || !current.parentId) return null;
  if (current.parentId === 'global') {
    return { level: 'global', scopeId: 'global', scopeName: 'Global Commons' };
  }
  const parent = jurisdictions.find((j) => j.id === current.parentId);
  if (!parent) return null;
  return {
    level: parent.level,
    scopeId: parent.id,
    scopeName: parent.name,
  };
}

export function isHigherCourtAuthorityForGroup(params: {
  user: UserProfile | null;
  level: GovernanceLevel;
  scopeId: string;
  jurisdictions: Jurisdiction[];
  candidates: Candidate[];
  votes: VoteRecord[];
  globalCourtSeats?: GlobalCourtSeatRecord[];
}): {
  authorized: boolean;
  issuingLevel?: GovernanceLevel;
  issuingScopeId?: string;
  issuingScopeName?: string;
} {
  const { user, level, scopeId, jurisdictions, candidates, votes, globalCourtSeats = [] } = params;
  if (!user || level === 'global') {
    return { authorized: false };
  }

  // Global Court Seat holders (elected National / Global Leaders) represent the Global Court
  if (globalCourtSeats.some((s) => s.uid === user.uid)) {
    return {
      authorized: true,
      issuingLevel: 'global',
      issuingScopeId: 'global',
      issuingScopeName: 'Global Court',
    };
  }

  let cursorLevel: GovernanceLevel = level;
  let cursorScope = scopeId;
  for (let i = 0; i < 4; i++) {
    const parent = getParentGovernanceTarget(cursorLevel, cursorScope, jurisdictions);
    if (!parent) break;
    const parentLeader = findElectedLeaderCandidate(
      parent.level,
      parent.scopeId,
      candidates,
      votes
    );
    if (parentLeader?.uid === user.uid) {
      return {
        authorized: true,
        issuingLevel: parent.level,
        issuingScopeId: parent.scopeId,
        issuingScopeName: `${parent.scopeName} Court`,
      };
    }
    cursorLevel = parent.level;
    cursorScope = parent.scopeId;
  }

  return { authorized: false };
}

export interface EffectiveUserLockout {
  locked: boolean;
  source?: 'user' | 'group' | 'country' | 'city' | 'district' | 'family';
  scopeId?: string;
  scopeName?: string;
  reason?: string;
  contactMuted: boolean;
}

export function getEffectiveUserLockout(params: {
  user: UserProfile | null;
  userModerations: UserModerationRecord[];
  blockedGroups: BlockedGroupRecord[];
  entityMembers: EntityMembership[];
  entities: CivicEntity[];
  exemptAdmin?: boolean;
}): EffectiveUserLockout {
  const {
    user,
    userModerations,
    blockedGroups,
    entityMembers,
    entities,
    exemptAdmin = false,
  } = params;
  if (!user) {
    return { locked: false, contactMuted: false };
  }

  const modRecord = userModerations.find((m) => m.uid === user.uid);
  const contactMuted = Boolean(modRecord?.contactMuted);

  if (exemptAdmin) {
    return { locked: false, contactMuted };
  }

  if (modRecord?.status === 'blocked') {
    return {
      locked: true,
      source: 'user',
      scopeId: user.uid,
      scopeName: user.displayName,
      reason: modRecord.reason || 'Your account was blocked by Admin.',
      contactMuted,
    };
  }

  const activeBlockedMap = new Map<string, BlockedGroupRecord>();
  for (const bg of blockedGroups) {
    if (bg.blocked) activeBlockedMap.set(bg.id, bg);
  }

  const homeChecks: Array<{
    source: 'country' | 'city' | 'district' | 'family';
    id?: string;
    name?: string;
  }> = [
    { source: 'country', id: user.countryId, name: user.countryName },
    { source: 'city', id: user.cityId, name: user.cityName },
    { source: 'district', id: user.districtId, name: user.districtName },
    { source: 'family', id: user.familyId, name: user.familyName },
  ];

  for (const hc of homeChecks) {
    if (hc.id && activeBlockedMap.has(hc.id)) {
      const rec = activeBlockedMap.get(hc.id)!;
      return {
        locked: true,
        source: hc.source,
        scopeId: hc.id,
        scopeName: rec.name || hc.name || hc.id,
        reason: rec.reason || `Your ${hc.source} (${rec.name || hc.name || hc.id}) is blocked.`,
        contactMuted,
      };
    }
  }

  const myEntityIds = new Set<string>();
  for (const m of entityMembers) {
    if (m.uid === user.uid && m.status === 'approved') myEntityIds.add(m.entityId);
  }
  for (const e of entities) {
    if (e.createdBy === user.uid || e.leaderUid === user.uid) myEntityIds.add(e.id);
  }

  for (const entityId of myEntityIds) {
    if (activeBlockedMap.has(entityId)) {
      const rec = activeBlockedMap.get(entityId)!;
      return {
        locked: true,
        source: 'group',
        scopeId: entityId,
        scopeName: rec.name || entityId,
        reason: rec.reason || `Your group (${rec.name || entityId}) is blocked.`,
        contactMuted,
      };
    }
  }

  return { locked: false, contactMuted };
}

export async function setUserContactMuteStatus(params: {
  targetUid: string;
  targetName: string;
  muted: boolean;
  actor: UserProfile;
}): Promise<void> {
  const ref = doc(db, 'userModeration', params.targetUid);
  try {
    const snap = await getDoc(ref);
    const muteFields: Record<string, unknown> = {
      displayName: params.targetName.slice(0, 120),
      contactMuted: Boolean(params.muted),
      mutedBy: params.actor.uid,
      mutedByName: params.actor.displayName.slice(0, 120),
      updatedBy: params.actor.uid,
      updatedByName: params.actor.displayName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, muteFields);
    } else {
      await setDoc(ref, {
        uid: params.targetUid,
        status: 'active',
        frozenUntilMs: 0,
        ...muteFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userModeration/${params.targetUid}`);
  }
}

export async function sendAdminContactMessage(params: {
  sender: UserProfile;
  lockout: EffectiveUserLockout;
  message: string;
}): Promise<AdminContactMessage> {
  if (params.lockout.contactMuted) {
    throw new Error('You have been muted by Admin and cannot send messages.');
  }
  const cleanMsg = params.message.trim().slice(0, 1500);
  if (cleanMsg.length < 2) {
    throw new Error('Please write a brief message for Admin.');
  }

  const id = makeId('admmsg');
  const aliradaUid = getDisplayUniversalId(params.sender);
  const payload: Record<string, unknown> = {
    id,
    senderUid: params.sender.uid,
    senderName: params.sender.displayName.slice(0, 120),
    lockoutSource: params.lockout.source || 'user',
    lockoutScopeName: (params.lockout.scopeName || params.sender.displayName).slice(0, 140),
    message: cleanMsg,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.sender.photoURL) payload.senderPhoto = params.sender.photoURL.slice(0, 1000);
  if (aliradaUid) payload.senderAliradaUid = aliradaUid.slice(0, 64);
  if (params.lockout.scopeId) payload.lockoutScopeId = params.lockout.scopeId.slice(0, 128);
  if (params.lockout.reason) payload.blockReason = params.lockout.reason.slice(0, 500);

  try {
    await setDoc(doc(db, 'adminMessages', id), payload);
    return {
      ...(payload as unknown as AdminContactMessage),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `adminMessages/${id}`);
  }
}

export async function replyAdminContactMessage(params: {
  contactMessage: AdminContactMessage;
  reply: string;
  actor: UserProfile;
}): Promise<void> {
  const cleanReply = params.reply.trim().slice(0, 1500);
  if (!cleanReply) {
    throw new Error('Please write a reply before sending.');
  }
  try {
    await updateDoc(doc(db, 'adminMessages', params.contactMessage.id), {
      adminReply: cleanReply,
      repliedByUid: params.actor.uid,
      repliedByName: params.actor.displayName.slice(0, 120),
      repliedAt: serverTimestamp(),
      status: 'replied',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `adminMessages/${params.contactMessage.id}`
    );
  }
}

