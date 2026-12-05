# Security Specification — Lisière

## 1. Data Invariants
1. **Identity Integrity**: Every write operation requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`), and any author/sender/owner/initiator UID field must strictly equal `request.auth.uid`.
2. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/info` and are readable/writable only by `request.auth.uid == userId`. `/publicProfiles/{userId}` contains zero PII and is only listable by signed-in members when `resource.data.discoverable == true` (or by the owner).
3. **Profile Wall Ownership**: `/publicProfiles/{userId}/wallItems/{itemId}` is publicly readable (`visibility == 'public'`) but writable/deletable strictly by `request.auth.uid == userId` (`ownerId == request.auth.uid`).
4. **Story & Chapter Privacy**: Stories with `visibility == 'private'` and their chapters are readable and listable only by their `authorId`. Adding a chapter atomically increments `chapterCount` and sets `lastChapterId` via `getAfter` / `existsAfter`.
5. **Atomic Counters & Views**: Story `resonanceCount`, `echoCount`, `chapterCount`, and `viewCount` can only change in lockstep with `/resonances/{userId}`, `/echoes/{echoId}`, `/chapters/{chapterId}`, or `/views/{viewId}` via `existsAfter` / `getAfter` batch verification. View and resonance list queries are scoped strictly by `resource.data.authorId == request.auth.uid`.
6. **Salon Public Text Chat**: `/salons/{salonId}/messages/{messageId}` is readable by signed-in members when `resource.data.salonId == salonId` and writable only by verified users for the 5 valid salons (`creation`, `rencontres`, `solitudes`, `premiers-elans`, `quotidien`), strictly text-only.
7. **Private Exchanges**: `/exchanges/{exchangeId}` and `/exchanges/{exchangeId}/messages/{messageId}` are strictly restricted to the exact two UIDs listed in `participantIds`, whether anchored to a public story or opened as a direct private chat with another member (`kind == 'direct'`).
8. **User-Created Salons & Admission Control**: `/customSalons/{salonId}` stores creator-defined admission rules and `visibility` (`public` | `private`). Only the creator can edit salon metadata/rules or approve/reject `/customSalons/{salonId}/members/{userId}` requests. Public salons allow verified users to join as `approved`; private salons require `pending` requests until approved by `ownerId`. Stories and messages attached to a `private` custom salon are readable and writable strictly by the salon owner or approved members.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Story Create**: `{ authorId: uid, ... }` with `email_verified: false` -> `PERMISSION_DENIED`.
2. **Author Spoofing on Story or Wall Item Create**: `{ ownerId: "other-uid", ... }` -> `PERMISSION_DENIED`.
3. **Ghost Field Shadow Write on Wall Item or Story**: `{ ..., isFeatured: true }` -> `PERMISSION_DENIED`.
4. **Pre-inflated Counter on Story Create**: `{ resonanceCount: 99, echoCount: 10 }` -> `PERMISSION_DENIED`.
5. **ID Poisoning on Document Path**: 200-char or symbol-filled `storyId` or `itemId` (`"bad/id$1"`) -> `PERMISSION_DENIED`.
6. **Client-Spoofed Timestamp**: `{ createdAt: "2020-01-01T00:00:00Z" }` instead of `request.time` -> `PERMISSION_DENIED`.
7. **PII Cross-Read**: User B attempts `get` on `/users/userA/private/info` -> `PERMISSION_DENIED`.
8. **Blanket List on Private Stories or Hidden Profiles**: Client queries `/stories` without `visibility == 'public'` or `authorId == uid` -> `PERMISSION_DENIED`.
9. **Orphan Chapter / Counter Tampering**: User updates `stories/{id}.chapterCount` or `resonanceCount` directly without atomic subcollection write -> `PERMISSION_DENIED`.
10. **Non-Participant Direct Chat Access**: User C attempts `get` or `create` message on a private exchange between User A and User B -> `PERMISSION_DENIED`.
11. **Invalid Salon Chat Target or Oversized Payload**: Posting a message to `/salons/unknown/messages/msg_1` or > 1000 chars -> `PERMISSION_DENIED`.
12. **Foreign Wall Mutation**: User B attempts to create or delete a wall card under `/publicProfiles/userA/wallItems/item_1` -> `PERMISSION_DENIED`.
13. **Member Tagging on Serialized Novel**: Creating or updating a story with `storyFormat == 'roman'` and non-empty `taggedMemberIds` or `taggedMembers` -> `PERMISSION_DENIED`.
14. **Oversized Confession Tag List**: Creating a confession with more than 10 entries in `taggedMemberIds` or `taggedMembers` -> `PERMISSION_DENIED`.
15. **Custom Repost Without Allowlist**: Creating a repost with `visibility == 'custom'` and empty/missing `allowedViewerIds` -> `PERMISSION_DENIED`.
16. **Unauthorized Contacts/Custom Repost Read**: User C attempts to `get` or `list` a repost of User A marked `'custom'` or `'contacts'` without being in `allowedViewerIds` or having a `/users/{userA}/followerLinks/{userC}` doc -> `PERMISSION_DENIED`.
17. **Follow Graph Enumeration (`followerLinks` List)**: Any user (including target `userA` or third-party `userC`) attempts `list` on `/users/userA/followerLinks`, or `get` on another user's `/followerLinks/{userB}` -> `PERMISSION_DENIED`.
18. **Non-Admin Update Announcement Write**: A regular signed-in user attempts `create`, `update`, or `delete` on `/appAnnouncements/{announcementId}` -> `PERMISSION_DENIED`.
19. **Unverified Admin Email or Oversized Highlights**: Writing `/appAnnouncements/{announcementId}` with `email_verified: false`, shadow keys, or > 8 highlight items -> `PERMISSION_DENIED`.
20. **Cross-User Feedback Report Read or Triage Escalation**: User B attempts `get`/`list` on User A's `/appReports/{reportId}` or User A attempts to `update` status/adminNote on their own report -> `PERMISSION_DENIED`.
21. **Pre-triaged Feedback Report Create**: Creating `/appReports/{reportId}` with `status != 'nouveau'` or non-empty `adminNote` or shadow fields -> `PERMISSION_DENIED`.

## 3. Additional Social & Privacy Invariants
9. **Confession Member Tagging**: Only non-novel confessions may attach up to 10 `taggedMemberIds` and matching `taggedMembers` objects. Anonymous confessions preserve `authorName == 'Auteur anonyme'` while keeping mentions functional.
10. **Granular Repost Audiences**: `/publicProfiles/{userId}/reposts/{storyId}` supports `public`, `contacts`, `custom`, and `private`. Private stories or private custom-salon stories can strictly only be reposted as `private`.
11. **Zero-Leak Follow Confidentiality**: `/users/{userId}/favoriteAuthors` is readable/listable strictly by `userId`. `/users/{userId}/followerLinks/{followerId}` forbids `list` (`allow list: if false;`) and allows `get` strictly by `followerId` so contacts-only reposts work without ever revealing who follows whom.
12. **Verified Admin-Only Release Announcements**: `/appAnnouncements/{announcementId}` is publicly readable (`get` and category-scoped `list`), while `create`, `update`, and `delete` strictly require verified admin credentials (`isAdminEmail()`), bounded highlights (<= 8 entries), and immutable `announcementId`/`authorId`/`createdAt`.
13. **Scoped App Improvement Feedback Reports**: `/appReports/{reportId}` lets verified users create reports (`status == 'nouveau'`, empty `adminNote`) and read/delete only their own reports, while only verified admins (`isAdminEmail()`) can list all reports, triage statuses (`nouveau` -> `en_etude` -> `planifie` -> `resolu` -> `ferme`), and write `adminNote` responses.

