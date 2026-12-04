/**
 * Security Rule Verification Harness for StudyGenius AI
 * Verifies the 12 Dirty Dozen attack payloads against firestore.rules invariants.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payloadSummary: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated user profile read',
    collectionPath: '/users/student_1',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'auth: null',
  },
  {
    id: 'DD-02',
    name: 'Cross-user PII read',
    collectionPath: '/users/victim_1',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'auth.uid: attacker_1',
  },
  {
    id: 'DD-03',
    name: 'Blanket list query on books without userId filter',
    collectionPath: '/books',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'query without where("userId", "==", auth.uid)',
  },
  {
    id: 'DD-04',
    name: 'Shadow field injection (isAdmin: true) on profile create',
    collectionPath: '/users/attacker_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: '{ uid: "attacker_1", isAdmin: true, ... }',
  },
  {
    id: 'DD-05',
    name: 'Email spoofing with email_verified: false',
    collectionPath: '/books/book_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'auth.token.email_verified: false',
  },
  {
    id: 'DD-06',
    name: 'Document ID poisoning (oversized or invalid chars)',
    collectionPath: '/books/' + 'a'.repeat(200),
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'bookId.size() > 128',
  },
  {
    id: 'DD-07',
    name: 'Identity spoofing in userId field',
    collectionPath: '/examinations/exam_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: '{ userId: "victim_1" } while signed in as attacker_1',
  },
  {
    id: 'DD-08',
    name: 'Orphaned subcollection chapter write under victim book',
    collectionPath: '/books/victim_book/chapters/ch_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'Master Gate parent book owned by victim_1',
  },
  {
    id: 'DD-09',
    name: 'Client-forged createdAt timestamp',
    collectionPath: '/notes/note_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: '{ createdAt: new Date("2020-01-01") } != request.time',
  },
  {
    id: 'DD-10',
    name: 'Immutable owner/createdAt mutation on update',
    collectionPath: '/studySessions/sess_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: '{ userId: "other_user" }',
  },
  {
    id: 'DD-11',
    name: 'Terminal state tamper on completed quiz',
    collectionPath: '/quizzes/quiz_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'existing.status == "completed", incoming.score = 10',
  },
  {
    id: 'DD-12',
    name: 'Oversized array / string Denial-of-Wallet payload',
    collectionPath: '/books/book_1/chapters/ch_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payloadSummary: 'topics.size() == 100 (> 40 max)',
  },
];
