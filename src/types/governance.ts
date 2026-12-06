export type GovernanceLevel = 'global' | 'national' | 'city' | 'district' | 'family';

export type DepartmentName = 'Govern' | 'Educate' | 'Work' | 'Social';

export type ProposalKind =
  | 'majority_law'
  | 'sovereign_law'
  | 'court_case'
  | 'command'
  | 'report'
  | 'force_command'
  | 'force_report'
  | 'department_discussion'
  | 'entity_discussion'
  | 'group_advice';

export type CommandType = 'higher_court' | 'group_leader';

export type ReportTarget = 'leader' | 'higher_court';

export type LevelSubTab =
  | 'overview'
  | 'majority_law'
  | 'sovereign_law'
  | 'court'
  | 'command_report'
  | 'force'
  | 'leader'
  | 'departments'
  | 'advice'
  | 'entities'
  | 'members';

export interface GuideStep {
  title: string;
  text: string;
  videoUrl?: string;
  imageUrl?: string;
  linkUrl?: string;
  linkLabel?: string;
}

export interface BallotOption {
  id: string;
  label: string;
}

export interface UserProfile {
  uid: string;
  universalId?: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  countryId?: string;
  countryName?: string;
  cityId?: string;
  cityName?: string;
  districtId?: string;
  districtName?: string;
  familyId?: string;
  familyName?: string;
  aliradaUid?: string;
  lastActiveMs?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface Jurisdiction {
  id: string;
  level: 'national' | 'city' | 'district' | 'family';
  name: string;
  parentId: string;
  lat: number;
  lng: number;
  bounds?: GeoBounds;
  placeId?: string;
  courtPinned?: boolean;
  courtLat?: number;
  courtLng?: number;
  courtPinnedBy?: string;
  leaderUid?: string;
  leaderCandidateId?: string;
  leaderVoteId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface CivicEntity {
  id: string;
  name: string;
  description: string;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  department: DepartmentName;
  lat: number;
  lng: number;
  leaderUid?: string;
  createdBy: string;
  editCount?: number;
  lastEditedAt?: unknown;
  lastHistoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EntityMembership {
  id: string;
  entityId: string;
  uid: string;
  displayName: string;
  photoURL?: string;
  status: 'pending' | 'invited' | 'approved' | 'rejected';
  role: 'member' | 'leader';
  invitedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Candidate {
  id: string;
  targetType: 'level_leader' | 'entity_leader' | 'admin_lead';
  level: GovernanceLevel;
  scopeId: string;
  entityId?: string;
  uid: string;
  displayName: string;
  photoURL?: string;
  manifesto: string;
  steps: GuideStep[];
  paymentId?: string;
  paymentProvider?: 'alirada';
  paidYear: number;
  amountUsd: number;
  editCount?: number;
  lastEditedAt?: unknown;
  lastHistoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VoteRecord {
  id: string;
  targetType: 'election' | 'proposal' | 'ballot';
  targetKey: string;
  level: GovernanceLevel;
  scopeId: string;
  unitKey?: string;
  choice: string;
  uid: string;
  voterName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Proposal {
  id: string;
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
  taggedUserIds: string[];
  taggedUsersSummary: string[];
  status: 'open' | 'settled' | 'approved' | 'rejected' | 'reported';
  authorUid: string;
  authorName: string;
  authorPhoto?: string;
  editCount?: number;
  lastEditedAt?: unknown;
  lastHistoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProposalComment {
  id: string;
  proposalId: string;
  authorUid: string;
  authorName: string;
  authorPhoto?: string;
  text: string;
  parentCommentId?: string;
  isPosterReply: boolean;
  editCount?: number;
  lastEditedAt?: unknown;
  lastHistoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParticipationHistoryEntry {
  id: string;
  targetType: 'proposal' | 'comment' | 'candidate' | 'entity';
  targetId: string;
  parentProposalId?: string;
  targetKind?: string;
  level: GovernanceLevel;
  scopeId: string;
  version: number;
  editorUid: string;
  editorName: string;
  editorPhoto?: string;
  editReason?: string;
  previousTitle?: string;
  previousSummary: string;
  previousSteps?: GuideStep[];
  previousBallotOptions?: BallotOption[];
  previousVersionAtMs?: number;
  createdAt?: unknown;
}

export interface ForceMember {
  id: string;
  level: GovernanceLevel;
  scopeId: string;
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'member' | 'commander';
  totalFundedUsd: number;
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export type TreasuryFundingStatus = 'PENDING' | 'COMPLETED';

export interface TreasuryFunding {
  id: string;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  leaderUid: string;
  leaderName: string;
  leaderPhoto?: string;
  leaderAliradaUid?: string;
  funderUid: string;
  funderName: string;
  funderPhoto?: string;
  funderUniversalId?: string;
  funderAliradaUid: string;
  amountPts: number;
  currency: 'PTS';
  widgetCode: string;
  transactionId: string;
  orderNumber?: string;
  triggerSource?: string;
  serviceType?: string;
  aliradaStatus?: string;
  aliradaConfirmRef?: string;
  clientInfoSummary?: string;
  note?: string;
  status: TreasuryFundingStatus;
  confirmedByUid?: string;
  confirmedByName?: string;
  confirmedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LeaderCauseDepartment = DepartmentName | 'Force' | 'General';

export type AliradaServiceType =
  | 'p2p_transfer'
  | 'service_log'
  | 'requested_servant'
  | 'marketplace_order'
  | 'project_investment'
  | 'c2p_checkout'
  | 'batch_payment'
  | 'point_exchange';

export type AliradaTriggerType =
  | 'None'
  | 'Redirect URL'
  | 'Webhook / Notification'
  | 'Unlock Content / Access Grant'
  | 'External Order Creation Sync'
  | 'Manual Verification';

export interface AliradaClientFieldConfig {
  name: string;
  mandatory: boolean;
}

export interface LeaderFundingCause {
  id: string;
  title: string;
  department: LeaderCauseDepartment;
  description?: string;
  percentage: number;
  isForce?: boolean;
}

export interface LeaderTreasuryConfig {
  id: string;
  level: GovernanceLevel;
  scopeId: string;
  scopeName: string;
  leaderUid: string;
  leaderCandidateId?: string;
  leaderVoteId?: string;
  targetAliradaUid: string;
  triggerEnabled: boolean;
  triggerType: AliradaTriggerType;
  targetLockMode: 'flexible' | 'locked';
  enabledServices?: AliradaServiceType[];
  clientFields?: AliradaClientFieldConfig[];
  widgetCode?: string;
  previewToken?: string;
  causes: LeaderFundingCause[];
  updatedBy: string;
  updatedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  uid: string;
  provider?: 'alirada';
  purpose: 'candidacy_fee' | 'force_funding' | 'leader_treasury';
  level: GovernanceLevel;
  scopeId: string;
  amountUsd: number;
  currency: 'PTS';
  orderId?: string;
  aliradaRefCode?: string;
  aliradaOrderNumber?: string;
  externalOrderId?: string;
  status: 'COMPLETED';
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  senderUid: string;
  senderName: string;
  type:
    | 'court_tag'
    | 'command_tag'
    | 'report_tag'
    | 'entity_invite'
    | 'reply'
    | 'family_join_request'
    | 'family_join_approved'
    | 'family_removal_vote'
    | 'family_member_removed'
    | 'admin_moderation'
    | 'global_court_review'
    | 'treasury_payment_received'
    | 'treasury_payment_pending'
    | 'treasury_payment_confirmed'
    | 'advice_submitted'
    | 'admin_contact_reply';
  title: string;
  message: string;
  level: GovernanceLevel;
  scopeId: string;
  proposalId?: string;
  entityId?: string;
  read: boolean;
  createdAt?: unknown;
}

export type ModerationReportReason =
  | 'harassment'
  | 'spam'
  | 'fraud'
  | 'impersonation'
  | 'policy_violation'
  | 'other';

export interface UserReport {
  id: string;
  targetType: 'user' | 'group' | 'entity' | 'proposal';
  targetId: string;
  targetUid?: string;
  targetName: string;
  reason: ModerationReportReason;
  details: string;
  reporterUid: string;
  reporterName: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserModerationRecord {
  uid: string;
  displayName: string;
  status: 'active' | 'frozen' | 'blocked';
  frozenUntilMs: number;
  freezeDurationLabel?: string;
  reason?: string;
  contactMuted?: boolean;
  mutedBy?: string;
  mutedByName?: string;
  updatedBy: string;
  updatedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminContactMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  senderAliradaUid?: string;
  lockoutSource: 'user' | 'group' | 'country' | 'city' | 'district' | 'family';
  lockoutScopeId?: string;
  lockoutScopeName: string;
  blockReason?: string;
  message: string;
  adminReply?: string;
  repliedByUid?: string;
  repliedByName?: string;
  repliedAt?: unknown;
  status: 'open' | 'replied';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BlockedGroupRecord {
  id: string;
  groupType: 'jurisdiction' | 'entity';
  level: GovernanceLevel;
  name: string;
  blocked: boolean;
  reason?: string;
  updatedBy: string;
  updatedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformPaymentConfig {
  id: 'alirada';
  refCode: string;
  pointsAmount: number;
  previewToken: string;
  quickPayWidgetCode?: string;
  quickPayPreviewToken?: string;
  updatedBy: string;
  updatedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AdminDelegateTask =
  | 'moderate_users'
  | 'moderate_groups'
  | 'manage_payments'
  | 'all_admin';

export type GlobalCourtApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface AdminDelegateRecord {
  uid: string;
  displayName: string;
  photoURL?: string;
  universalId?: string;
  delegatedBy: string;
  delegatedByName: string;
  tasks: AdminDelegateTask[];
  globalCourtStatus: GlobalCourtApprovalStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminLeadApprovalRecord {
  uid: string;
  displayName: string;
  photoURL?: string;
  universalId?: string;
  candidateId?: string;
  globalCourtStatus: GlobalCourtApprovalStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GlobalCourtSeatRecord {
  uid: string;
  displayName: string;
  level: 'global' | 'national';
  scopeId: string;
  scopeName: string;
  candidateId: string;
  voteId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FamilyJoinRequest {
  id: string;
  familyId: string;
  familyName: string;
  applicantUid: string;
  applicantName: string;
  applicantPhoto?: string;
  applicantUniversalId?: string;
  approvals: string[];
  rejections: string[];
  status: 'pending' | 'approved' | 'completed' | 'rejected';
  totalMembersAtAction?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FamilyRemovalRequest {
  id: string;
  familyId: string;
  familyName: string;
  targetUid: string;
  targetName: string;
  targetPhoto?: string;
  targetUniversalId?: string;
  initiatedByUid: string;
  initiatedByName: string;
  reason?: string;
  approvals: string[];
  rejections: string[];
  status: 'pending' | 'removed' | 'rejected';
  activeMembersAtAction?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LevelSpec {
  id: GovernanceLevel;
  rank: number;
  label: string;
  shortLabel: string;
  commandsTarget: string;
  reportsTo: string;
  courtComposition: string;
  majorityVoteUnit: string;
  majorityOrigin: string;
  forceComposition: string;
  leaderElectorate: string;
  membersComposition: string;
  sovereignRule: string;
}

export const DEPARTMENTS: DepartmentName[] = ['Govern', 'Educate', 'Work', 'Social'];

export const LEVEL_SPECS: Record<GovernanceLevel, LevelSpec> = {
  global: {
    id: 'global',
    rank: 1,
    label: 'Global Level',
    shortLabel: 'Global',
    commandsTarget: 'National Level (with National approval)',
    reportsTo: 'Global Leader if disagree',
    courtComposition: 'Formed by National Leaders; majority vote settles any Global case.',
    majorityVoteUnit: 'Each Nation votes',
    majorityOrigin: 'Any member can petition a Global Majority Law accepted by majority votes.',
    forceComposition: 'Enforces Global Court; Nations can join & fund under their leader & Global Leader.',
    leaderElectorate: 'All Alselm members can cast 1 changeable vote for Global Leader (60 pts via Alirada candidacy).',
    membersComposition: 'Elected National Leaders participating via step-by-step text, video, image & link guides.',
    sovereignRule: 'Global Majority Law is binding between Nations while each Nation retains its own sovereign laws.',
  },
  national: {
    id: 'national',
    rank: 2,
    label: 'National Level',
    shortLabel: 'National',
    commandsTarget: 'City Level (with City approval)',
    reportsTo: 'Global Court if disagree',
    courtComposition: 'Formed by City Leaders; majority vote settles any National case.',
    majorityVoteUnit: 'Each City votes',
    majorityOrigin: 'Counted majority Nation vote from Global becomes National Law; counts each City vote.',
    forceComposition: 'Enforces National Court; Cities can join & fund under their leader & National Leader.',
    leaderElectorate: 'Only citizens of this Nation can cast 1 changeable vote for National Leader (60 pts via Alirada candidacy).',
    membersComposition: 'Elected City Leaders participating via step-by-step text, video, image & link guides.',
    sovereignRule: 'National Majority Law is binding between Cities while each City retains its own sovereign laws.',
  },
  city: {
    id: 'city',
    rank: 3,
    label: 'City Level',
    shortLabel: 'City',
    commandsTarget: 'District Level (with District approval)',
    reportsTo: 'National Court if disagree',
    courtComposition: 'Formed by District Leaders; majority vote settles any City case.',
    majorityVoteUnit: 'Each District votes',
    majorityOrigin: 'Counted majority City vote from Global becomes City Law; counts each District vote.',
    forceComposition: 'Enforces City Court; Districts can join & fund under their leader & City Leader.',
    leaderElectorate: 'Only citizens of this City can cast 1 changeable vote for City Leader (60 pts via Alirada candidacy).',
    membersComposition: 'Elected District Leaders participating via step-by-step text, video, image & link guides.',
    sovereignRule: 'City Majority Law is binding between Districts while each District retains its own sovereign laws.',
  },
  district: {
    id: 'district',
    rank: 4,
    label: 'District Level',
    shortLabel: 'District',
    commandsTarget: 'Family Level (with Family approval)',
    reportsTo: 'City Court if disagree',
    courtComposition: 'Formed by Family Leaders; majority vote settles any District case.',
    majorityVoteUnit: 'Each Family votes',
    majorityOrigin: 'Counted majority District vote from City becomes District Law; counts each Family vote.',
    forceComposition: 'Enforces District Court; Families can join & fund under their leader & District Leader.',
    leaderElectorate: 'Only citizens of this District can cast 1 changeable vote for District Leader (60 pts via Alirada candidacy).',
    membersComposition: 'Elected Family Leaders participating via step-by-step text, video, image & link guides.',
    sovereignRule: 'District Majority Law is binding between Families while each Family retains its own sovereign laws.',
  },
  family: {
    id: 'family',
    rank: 5,
    label: 'Family Level',
    shortLabel: 'Family',
    commandsTarget: 'Family Members (with Member approval)',
    reportsTo: 'District Court if disagree',
    courtComposition: 'Formed by Family Members; majority vote settles any Family case.',
    majorityVoteUnit: 'Each Member votes',
    majorityOrigin: 'Counted majority Family vote from District becomes Family Law; counts each Member vote.',
    forceComposition: 'Enforces Family Court; Family Members can join & fund under Family Leader.',
    leaderElectorate: 'Only members of this Family can cast 1 changeable vote for Family Leader (60 pts via Alirada candidacy).',
    membersComposition: 'Family Members participating via step-by-step text, video, image & link guides.',
    sovereignRule: 'Family Majority Law is binding between Family Members while each Member maintains personal laws.',
  },
};

export const LEVEL_ORDER: GovernanceLevel[] = ['global', 'national', 'city', 'district', 'family'];

export const GLOBAL_COURT_COORDS = { lat: 46.2044, lng: 6.1432 }; // International Arbitration Seat (Geneva)

export const SEED_JURISDICTIONS: Jurisdiction[] = [
  {
    id: 'country_uk',
    level: 'national',
    name: 'United Kingdom',
    parentId: 'global',
    lat: 54.5,
    lng: -2.5,
    bounds: { north: 60.86, south: 49.86, east: 1.76, west: -8.65 },
    courtPinned: true,
    courtLat: 51.5074,
    courtLng: -0.1278,
    createdBy: 'system',
  },
  {
    id: 'country_us',
    level: 'national',
    name: 'United States',
    parentId: 'global',
    lat: 39.8,
    lng: -98.5,
    bounds: { north: 49.38, south: 24.52, east: -66.95, west: -124.77 },
    courtPinned: true,
    courtLat: 38.9072,
    courtLng: -77.0369,
    createdBy: 'system',
  },
  {
    id: 'country_eg',
    level: 'national',
    name: 'Egypt',
    parentId: 'global',
    lat: 26.8206,
    lng: 30.8025,
    bounds: { north: 31.67, south: 22.0, east: 36.89, west: 24.7 },
    courtPinned: true,
    courtLat: 30.0444,
    courtLng: 31.2357,
    createdBy: 'system',
  },
  {
    id: 'city_london',
    level: 'city',
    name: 'London',
    parentId: 'country_uk',
    lat: 51.5098,
    lng: -0.1180,
    bounds: { north: 51.6919, south: 51.2868, east: 0.3340, west: -0.5103 },
    courtPinned: true,
    courtLat: 51.5098,
    courtLng: -0.1180,
    createdBy: 'system',
  },
  {
    id: 'city_ny',
    level: 'city',
    name: 'New York',
    parentId: 'country_us',
    lat: 40.7128,
    lng: -74.0060,
    bounds: { north: 40.9176, south: 40.4774, east: -73.7004, west: -74.2591 },
    courtPinned: true,
    courtLat: 40.7128,
    courtLng: -74.0060,
    createdBy: 'system',
  },
  {
    id: 'city_cairo',
    level: 'city',
    name: 'Cairo',
    parentId: 'country_eg',
    lat: 30.0444,
    lng: 31.2357,
    bounds: { north: 30.20, south: 29.85, east: 31.45, west: 31.05 },
    courtPinned: true,
    courtLat: 30.0444,
    courtLng: 31.2357,
    createdBy: 'system',
  },
  {
    id: 'district_westminster',
    level: 'district',
    name: 'Westminster',
    parentId: 'city_london',
    lat: 51.4975,
    lng: -0.1357,
    bounds: { north: 51.5390, south: 51.4830, east: -0.1090, west: -0.2160 },
    courtPinned: true,
    courtLat: 51.4975,
    courtLng: -0.1357,
    createdBy: 'system',
  },
  {
    id: 'district_manhattan',
    level: 'district',
    name: 'Manhattan',
    parentId: 'city_ny',
    lat: 40.7831,
    lng: -73.9712,
    bounds: { north: 40.8822, south: 40.6800, east: -73.9070, west: -74.0477 },
    courtPinned: true,
    courtLat: 40.7831,
    courtLng: -73.9712,
    createdBy: 'system',
  },
  {
    id: 'district_zamalek',
    level: 'district',
    name: 'Zamalek',
    parentId: 'city_cairo',
    lat: 30.0609,
    lng: 31.2197,
    bounds: { north: 30.0760, south: 30.0450, east: 31.2310, west: 31.2100 },
    courtPinned: true,
    courtLat: 30.0609,
    courtLng: 31.2197,
    createdBy: 'system',
  },
  {
    id: 'family_sterling',
    level: 'family',
    name: 'Sterling Household',
    parentId: 'district_westminster',
    lat: 51.5014,
    lng: -0.1419,
    bounds: { north: 51.5094, south: 51.4934, east: -0.1339, west: -0.1499 },
    courtPinned: true,
    courtLat: 51.5014,
    courtLng: -0.1419,
    createdBy: 'system',
  },
  {
    id: 'family_hudson',
    level: 'family',
    name: 'Hudson Household',
    parentId: 'district_manhattan',
    lat: 40.7736,
    lng: -73.9566,
    bounds: { north: 40.7816, south: 40.7656, east: -73.9486, west: -73.9646 },
    courtPinned: true,
    courtLat: 40.7736,
    courtLng: -73.9566,
    createdBy: 'system',
  },
  {
    id: 'family_nile',
    level: 'family',
    name: 'Al-Nile Family',
    parentId: 'district_zamalek',
    lat: 30.0632,
    lng: 31.2215,
    bounds: { north: 30.0712, south: 30.0552, east: 31.2295, west: 31.2135 },
    courtPinned: true,
    courtLat: 30.0632,
    courtLng: 31.2215,
    createdBy: 'system',
  },
];

export const SEED_ENTITIES: CivicEntity[] = [
  {
    id: 'entity_global_accord',
    name: 'Global Peace & Arbitration Accord',
    description: 'Cross-national governance entity coordinating international treaties and court compliance.',
    level: 'global',
    scopeId: 'global',
    scopeName: 'Global Commons',
    department: 'Govern',
    lat: 46.2265,
    lng: 6.1406,
    createdBy: 'system',
  },
  {
    id: 'entity_global_academy',
    name: 'World Civic Charter Academy',
    description: 'Global education network publishing open civic curricula and constitutional literacy guides.',
    level: 'global',
    scopeId: 'global',
    scopeName: 'Global Commons',
    department: 'Educate',
    lat: 48.8566,
    lng: 2.3522,
    createdBy: 'system',
  },
  {
    id: 'entity_uk_guild',
    name: 'United Kingdom Civic Works Guild',
    description: 'National work & infrastructure entity supporting public works across member cities.',
    level: 'national',
    scopeId: 'country_uk',
    scopeName: 'United Kingdom',
    department: 'Work',
    lat: 51.5155,
    lng: -0.0922,
    createdBy: 'system',
  },
  {
    id: 'entity_cairo_social',
    name: 'Cairo Mutual Aid Assembly',
    description: 'City-level social solidarity entity coordinating neighborhood mutual aid and relief.',
    level: 'city',
    scopeId: 'city_cairo',
    scopeName: 'Cairo',
    department: 'Social',
    lat: 30.0561,
    lng: 31.2394,
    createdBy: 'system',
  },
  {
    id: 'entity_westminster_forum',
    name: 'Westminster District Council Hub',
    description: 'District governance entity resolving neighborhood infrastructure and family petitions.',
    level: 'district',
    scopeId: 'district_westminster',
    scopeName: 'Westminster',
    department: 'Govern',
    lat: 51.4994,
    lng: -0.1248,
    createdBy: 'system',
  },
];
