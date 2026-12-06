# Alselm Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Only PII Isolation**: Email and PayPal email reside exclusively in `/users/{userId}/private/{docId}` and are readable/writable only by `request.auth.uid == userId`. Public `/users/{userId}` contains zero PII.
2. **Deterministic Single Changeable Vote**: Every vote document ID in `/votes/{voteId}` must equal `incoming().targetKey + '_' + request.auth.uid`, and `incoming().uid == request.auth.uid`, guaranteeing at most one changeable vote per authenticated verified user per election, ballot, law, or court case.
3. **Immutable Ownership & Timestamps**: `createdAt`, `authorUid` / `createdBy` / `uid` cannot be reassigned on updates; `createdAt == request.time` on create and `updatedAt == request.time` on update.
4. **Recipient-Scoped Notifications**: `/notifications/{notificationId}` list and get queries are strictly restricted so `resource.data.recipientUid == request.auth.uid`.
5. **Owner-Scoped Payments**: `/payments/{paymentId}` read and list queries are strictly restricted so `resource.data.uid == request.auth.uid`.
6. **Parent-Verified Comments**: `/proposals/{proposalId}/comments/{commentId}` requires the parent `/proposals/{proposalId}` document to exist, and `isPosterReply == true` is only permitted if `request.auth.uid` matches the parent proposal's `authorUid`.
7. **Family Active-Member Majority Join Gate**: Changing `familyId` on `/users/{userId}` to a non-empty Family requires either `jurisdictions/{familyId}.createdBy == request.auth.uid` or an `approved` (single-use) `/familyJoinRequests/{familyId}_{uid}` record approved by a majority of active Family members.
8. **Global Court Highest Authority**: Only verified Global Court Members (elected National/Global Leaders backed by `/globalCourtSeats/{uid}` or bootstrap Global Court steward) can approve or reject Admin Panel Leaders (`/adminLeadApprovals`) and Admin Delegates (`/adminDelegates`). Regular users and unapproved delegates cannot self-approve or moderate.
9. **Moderation & Cascading Group Block Enforcement**: Blocked or actively frozen users (`/userModeration/{uid}`) and members belonging to blocked jurisdictions/entities (`/blockedGroups/{groupId}`) are denied creating content or voting, and blocked users/groups can only send messages to Admin (`/adminMessages`) unless muted (`contactMuted == true`).
10. **Atomic Active-Member Family Removal**: Removing an existing member from `/users/{targetUid}` (`familyId = ''`, `familyName = ''`) by a fellow Family member is permitted ONLY when an atomic `getAfter(/familyRemovalRequests/{familyId}_{targetUid}).status == 'removed'` record exists in the same batch.
11. **Immutable Participation Edit History**: Any content edit to `/proposals/{proposalId}`, `/proposals/{proposalId}/comments/{commentId}`, `/candidates/{candidateId}`, or `/entities/{entityId}` MUST atomically increment `editCount` and create an append-only `/participationHistory/{historyId}` snapshot whose `previousTitle`/`previousSummary`/`previousSteps`/`previousBallotOptions` match the pre-edit document state via `get()`, and `participationHistory` updates/deletes are strictly forbidden.
12. **Two-Step Leader-Confirmed Treasury Ledger**: `/treasuryFundings/{fundingId}` entries are created by funders with `status == 'PENDING'` (NOT counted toward ledger totals yet), notifying the elected Leader (`leaderUid`). Only `existing().leaderUid == request.auth.uid` (or Admin) may transition a `PENDING` entry to `status == 'COMPLETED'` after confirming through Alirada Payment (`confirmedAt == request.time`, `updatedAt == request.time`), and deletes remain strictly forbidden so nobody can void an entry.
13. **Elected-Leader Treasury Trigger & Cause Allocation Governance**: Writing `/leaderTreasuryConfigs/{configId}` requires verified election proof (`isElectedLeaderProof` against `/candidates` and `/votes` matching `request.auth.uid`) or `isAdmin()`, preventing non-leaders from hijacking Target UID triggers or cause percentage splits while keeping allocations publicly readable.
14. **Blocked Contact Inbox & Mute Governance**: Blocked users can create `/adminMessages/{messageId}` (`senderUid == request.auth.uid`, `status == 'open'`) only when `userModeration/{uid}.contactMuted != true`. Only Admin/authorized moderators can reply (`status == 'replied'`) or toggle `contactMuted`.

## 2. Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Writing to `/proposals/p1` with `request.auth == null`.
2. **Unverified Email Write**: Writing to `/users/u1` with `request.auth.token.email_verified == false`.
3. **PII Snooping Read**: User `u2` reading `/users/u1/private/account`.
4. **Notification List Scraping**: User `u2` listing `/notifications` without `where('recipientUid', '==', 'u2')`.
5. **Payment List Scraping**: User `u2` listing `/payments` without `where('uid', '==', 'u2')`.
6. **Identity Spoofing on Proposal**: User `u1` creating `/proposals/p1` with `authorUid: "u2"`.
7. **Duplicate / Spoofed Vote ID**: User `u1` creating `/votes/target1_u2` or `/votes/arbitraryId` where `voteId != targetKey + '_' + request.auth.uid`.
8. **Shadow / Ghost Field Injection**: Creating `/entities/e1` with an extra undeclared field `isVerified: true`.
9. **Oversized ID Poisoning**: Creating `/jurisdictions/<150-char-id>` or invalid characters in document ID.
10. **Client Timestamp Forgery**: Creating `/proposals/p1` with `createdAt` set to a past client timestamp instead of `request.time`.
11. **Poster Reply Spoofing**: Non-author `u2` posting a comment with `isPosterReply: true` on a proposal authored by `u1`.
12. **Payment Amount Manipulation**: Creating `/payments/pay1` with `purpose: "candidacy_fee"` and `amountUsd: 0` or negative amount.
13. **Direct Family Join Bypass / Ticket Reuse**: User `u2` updating `users/u2.familyId` to an existing Family created by `u1` without an `approved` `familyJoinRequests/{familyId}_u2` (including reusing a `completed` ticket after being removed).
14. **Self-Approving Admin Delegate**: Delegate or regular user setting `adminDelegates/u2.globalCourtStatus = "approved"` without Global Court Member credentials.
15. **Unauthorized Family Removal Bypass**: Non-member or fellow member clearing `users/u1.familyId` without an atomic `familyRemovalRequests/{familyId}_u1` transitioning to `status: "removed"`.
16. **Edit Without History or History Tampering**: Author editing `/proposals/p1` without an atomic `/participationHistory/{historyId}` entry matching pre-edit values, or attempting to update/delete an existing `/participationHistory/{historyId}` entry.
17. **Treasury Ledger Spoofing / Premature Completion / Unauthorized Confirm**: User `u2` creating `/treasuryFundings/fund1` directly with `status: "COMPLETED"`, `funderUid: "u1"`, or `amountPts <= 0`; a funder confirming their own pending transfer when `leaderUid != request.auth.uid`; or anyone deleting `/treasuryFundings/{fundingId}`.
18. **Non-Leader Treasury Config Hijack**: Regular citizen `u2` writing `/leaderTreasuryConfigs/global_global` without matching elected Leader `candidates` + `votes` proof or injecting more than 20 causes.
19. **Muted User Admin Contact**: A user with `userModeration/{uid}.contactMuted == true` attempting to create `/adminMessages/admmsg_1`.
