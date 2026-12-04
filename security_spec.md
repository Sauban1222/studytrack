# StudyGenius AI — Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` and `/availability/{userId}` strictly belongs to `request.auth.uid == userId`. No `list` queries are permitted on `/users` or `/availability`.
2. Every top-level student resource (`/books`, `/examinations`, `/timetables`, `/studySessions`, `/quizzes`, `/notes`, `/revisionTasks`, `/assistantMessages`, `/activityLogs`) requires `userId == request.auth.uid` on `create`, `get`, `list`, `update`, and `delete`, and requires `request.auth.token.email_verified == true`.
3. Subcollections `/books/{bookId}/chapters/{chapterId}` and `/books/{bookId}/chunks/{chunkId}` enforce Master Gate parent ownership (`get(/databases/$(database)/documents/books/$(bookId)).data.userId == request.auth.uid`) on `get`, `create`, `update`, and `delete`, and `resource.data.userId == request.auth.uid` on `list`.
4. All `createdAt` and `updatedAt` timestamps must equal `request.time` on creation, `createdAt` is immutable on update, and `updatedAt == request.time` on update.
5. Completed quizzes (`existing().status == 'completed'`) are terminally locked against subsequent edits.
6. All string fields enforce bounded `.size()` checks, all IDs match `^[a-zA-Z0-9_-]+$`, and all lists enforce bounded `.size()` limits and index-0 type checks.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/users/uid1`**: `request.auth == null` -> DENIED.
2. **Cross-user profile read on `/users/victimUid` by `attackerUid`**: `uid != userId` -> DENIED.
3. **Blanket list scraping on `/users` or `/books` without `where('userId', '==', uid)`**: DENIED by `allow list: if isVerifiedUser() && resource.data.userId == request.auth.uid`.
4. **Shadow field injection on `/users/{uid}` create (`{ ..., isAdmin: true }`)**: DENIED by `hasOnly(...)`.
5. **Unverified email write (`email_verified: false`)**: DENIED by `isVerifiedUser()`.
6. **ID Poisoning (`bookId` = 1,500-char string or containing `/`)**: DENIED by `isValidId()`.
7. **Identity Spoofing on `/books/{bookId}` (`userId: 'victimUid'` while signed in as `'attackerUid'`)**: DENIED by `data.userId == request.auth.uid`.
8. **Orphaned chapter write under another user's `/books/{victimBookId}/chapters/{chId}`**: DENIED by Master Gate `get(.../books/$(bookId)).data.userId == request.auth.uid`.
9. **Timestamp Forgery (`createdAt` backdated to 2020 instead of `request.time`)**: DENIED by `data.createdAt == request.time`.
10. **Immutable field tampering on `/books/{bookId}` update (mutating `userId` or `createdAt`)**: DENIED by `affectedKeys().hasOnly(...)` and equality invariants.
11. **Terminal state bypass on `/quizzes/{quizId}` (modifying score/answers after `status == 'completed'`)**: DENIED by `existing().status != 'completed'`.
12. **Denial-of-Wallet oversized payload (`title` > 200 chars or `topics` > 40 items)**: DENIED by strict `.size()` bounds.
