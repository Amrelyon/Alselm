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
  BallotOption,
  Candidate,
  CivicEntity,
  DepartmentName,
  EntityMembership,
  ForceMember,
  GeoBounds,
  GovernanceLevel,
  GuideStep,
  Jurisdiction,
  NotificationItem,
  PaymentRecord,
  Proposal,
  ProposalComment,
  ProposalKind,
  UserProfile,
  VoteRecord,
} from '../types/governance';
import { db, handleFirestoreError, OperationType, safeExternalUrl } from './firebase';
import { fallbackBoundsForLevel, normalizeBoundsLiteral } from './geoUtils';
import { generateUniversalId } from './universalId';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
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

  const universalId = generateUniversalId(firebaseUser.uid);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      // Backfill Universal ID once for accounts created prior to Universal ID rollout
      if (!data.universalId) {
        try {
          await updateDoc(userRef, {
            universalId,
            updatedAt: serverTimestamp(),
          });
          data.universalId = universalId;
        } catch {
          data.universalId = universalId;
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

    const newProfile: Record<string, unknown> = {
      uid: firebaseUser.uid,
      universalId,
      displayName: (firebaseUser.displayName || 'Citizen').slice(0, 120),
      bio: '',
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
      universalId,
      displayName: (firebaseUser.displayName || 'Citizen').slice(0, 120),
      photoURL: firebaseUser.photoURL || '',
      bio: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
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
    >
  >
): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const payload: Record<string, unknown> = {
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

  try {
    await updateDoc(userRef, payload);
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
  const paymentId = makeId('pay');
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
    await setDoc(doc(db, 'payments', paymentId), payload);
    return {
      ...(payload as unknown as PaymentRecord),
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `payments/${paymentId}`);
  }
}

export async function registerCandidate(params: {
  targetType: 'level_leader' | 'entity_leader';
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
  const baseKey = params.targetType === 'entity_leader' && params.entityId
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
    await setDoc(doc(db, 'candidates', id), payload);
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

export async function createProposal(params: {
  kind: ProposalKind;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  department?: DepartmentName;
  entityId?: string;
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
  if (params.author.photoURL) proposalPayload.authorPhoto = params.author.photoURL.slice(0, 1000);

  batch.set(doc(db, 'proposals', id), proposalPayload);

  const notifType: NotificationItem['type'] =
    params.kind === 'court_case'
      ? 'court_tag'
      : params.kind === 'report' || params.kind === 'force_report'
      ? 'report_tag'
      : 'command_tag';

  for (const tagged of params.taggedUsers.slice(0, 20)) {
    if (tagged.uid === params.author.uid) continue;
    const notifId = makeId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientUid: tagged.uid,
      senderUid: params.author.uid,
      senderName: params.author.displayName.slice(0, 120),
      type: notifType,
      title: `Tagged in ${params.level.toUpperCase()} ${params.kind.replace('_', ' ')}`,
      message: `${params.author.displayName} tagged you in "${params.title.trim().slice(0, 100)}". Respond directly in the dialog.`,
      level: params.level,
      scopeId: params.scopeId.slice(0, 128),
      proposalId: id,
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
