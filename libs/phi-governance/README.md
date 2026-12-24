# PHI Governance Layer

This library is the complete HIPAA compliance and Protected Health Information (PHI)
management system for the GovernMindz platform. It governs how AI models interact
with documents and content that contain PHI — including detection, redaction, access
control, file encryption, audit logging, legal attestation, and citation tracking.

---

## Table of Contents

1. [Why This Layer Exists](#1-why-this-layer-exists)
2. [Why Authorized Personnel Can Allow Unredacted PHI](#2-why-authorized-personnel-can-allow-unredacted-phi)
3. [The Clinical Accuracy Problem — Why Redaction Is Not Always Safe](#3-the-clinical-accuracy-problem--why-redaction-is-not-always-safe)
4. [How the PHI Decision System Works](#4-how-the-phi-decision-system-works)
5. [Who Is Authorized to Unblock PHI](#5-who-is-authorized-to-unblock-phi)
6. [What Happens When Unauthorized Users Upload PHI](#6-what-happens-when-unauthorized-users-upload-phi)
7. [The Legal Attestation Requirement](#7-the-legal-attestation-requirement)
8. [Audit Trail — Everything Is Logged](#8-audit-trail--everything-is-logged)
9. [File Encryption](#9-file-encryption)
10. [Citation System](#10-citation-system)
11. [Services Reference](#11-services-reference)
12. [Firestore Collections](#12-firestore-collections)
13. [Integration Checklist](#13-integration-checklist)

---

## 1. Why This Layer Exists

AI models are powerful precisely because they synthesize information across an entire
document or conversation to produce a single output. In healthcare and enterprise
environments, the documents most likely to need AI assistance are also the ones most
likely to contain Protected Health Information: patient records, lab results, clinical
notes, insurance files, and case summaries.

The PHI Governance Layer exists to answer a single question that standard HIPAA
guidance does not directly address:

> *How do you let AI models help with real clinical and business work without turning
> every AI interaction into a potential HIPAA violation?*

The answer this platform takes is **not** a blanket block on all PHI. A blanket block
produces incorrect outputs in cases where PHI is medically or operationally material.
Instead, the platform uses a **tiered authorization model**: PHI is blocked by default
for all users, with a carefully gated, logged, legally attested override path available
exclusively to personnel whose role explicitly permits it.

---

## 2. Why Authorized Personnel Can Allow Unredacted PHI

This is the most important design decision in the platform, and it deserves a full
explanation.

### The Default Is Always Block

Every document uploaded to the platform is scanned for PHI before any AI model touches
it. If PHI is detected, the default behavior for **all users** is redaction — the AI
model receives the document with PHI spans replaced by `[REDACTED]` markers. This
protects patients and the organization in the overwhelming majority of cases where the
specific PHI values are not required for an accurate output.

### Why the Unblock Option Exists At All

The unblock option exists because **in certain categories of work, PHI is not incidental
to the document — it is the operative data the AI needs to reason correctly**.

Redacting PHI from a document does not make the document "safe for AI" in all contexts.
In many clinical, actuarial, legal, and compliance workflows, it makes the AI's output
wrong — sometimes dangerously so — because the AI is now reasoning about an incomplete
or misleading version of the facts.

The unblock path is the platform's acknowledgment that **accuracy and compliance are
both non-negotiable**, and that a system which achieves compliance by producing
incorrect medical outputs is not actually serving the organization, the patient, or the
law.

---

## 3. The Clinical Accuracy Problem — Why Redaction Is Not Always Safe

This section explains the core medical and operational rationale for the unblock option
using concrete examples.

### Example A: Pediatric vs. Adult Cardiac Risk

Consider two patient records submitted for AI-assisted clinical review:

**Record 1 (redacted):**
```
Patient: [REDACTED]
DOB: [REDACTED]
Diagnosis: Cardiac arrhythmia, mild presentation.
Medications: [REDACTED]
Referral requested for cardiology consult.
```

**Record 2 (redacted):**
```
Patient: [REDACTED]
DOB: [REDACTED]
Diagnosis: Cardiac arrhythmia, mild presentation.
Medications: [REDACTED]
Referral requested for cardiology consult.
```

To the AI model, these two records are **clinically identical**. It will produce the
same risk assessment, the same recommended intervention pathway, and the same urgency
rating for both.

**The reality with PHI visible:**

- Record 1 belongs to a **3-year-old child**. Pediatric cardiac arrhythmia carries
  completely different diagnostic criteria, drug dosing protocols, urgency classifications,
  and specialist referral pathways than adult presentations. A "mild" adult arrhythmia
  in a toddler is a pediatric cardiology emergency.

- Record 2 belongs to a **70-year-old adult**. The adult-onset arrhythmia pathway
  applies. Standard adult cardiology protocols are appropriate.

An AI model working on the redacted versions will produce the **same output** for both.
It has no basis to distinguish them. The output for the 3-year-old will be based on
adult clinical norms and may be actively harmful if acted upon.

Unblocking PHI for an authorized clinical reviewer — who has signed a legal attestation
and created a session passcode — means the AI model receives the patient's actual DOB
and can apply age-appropriate clinical reasoning. **The output is correct. The patient
is safer.**

### Example B: Weight-Based Drug Dosing

A clinical note requests an AI-assisted dosage calculation for a medication that is
dosed by body weight. The patient's weight is PHI.

With PHI redacted, the AI cannot calculate the dose. It will either return a generic
adult dose range (wrong for a child, wrong for a bariatric patient, wrong for a
cachectic elderly patient) or decline to answer entirely. Either outcome fails the
clinician.

With PHI unblocked under authorization, the AI receives the patient's actual weight and
can perform the calculation correctly.

### Example C: Legal and Compliance Case Review

An enterprise legal team is using the AI to review a discrimination complaint. The
complaint involves an employee. The employee's name, hire date, and department are PHI
(or PHI-adjacent sensitive personal data). Redacting them produces a case summary where
the AI cannot distinguish which events belong to which individual when multiple employees
are named, producing a useless or misleading analysis.

### The Platform's Position

> Removing PHI before AI processing is the correct default. It is not always the
> correct answer. The platform supports both paths — the safe default for everyone,
> and a fully accountable, legally attested, audited override path for the personnel
> whose job requires AI to work with complete information.

This is not a HIPAA workaround. It is a HIPAA-compliant implementation of the
**minimum necessary** standard: authorized personnel with a documented business need
may access the PHI required to do their job. The AI model is a tool those personnel
are using. The same rules that permit the clinician to read the patient's full record
permit the AI — acting under the clinician's authorized session — to process it.

---

## 4. How the PHI Decision System Works

Every document upload goes through `PhiProcessingPipeline.process()` before any AI
model receives the content.

```
Document uploaded
       │
       ▼
  detectPhi(text)
       │
  ┌────┴──────────────────────────────────────────────┐
  │ No PHI detected                                    │ PHI detected
  │                                                    ▼
  │                                       isPhiAuthorized(ctx)  ← server-side
  │                                                    │
  │                                        ┌───────────┴──────────────┐
  │                                        │ UNAUTHORIZED              │ AUTHORIZED
  │                                        ▼                           ▼
  │                                   Auto-redact              PhiDecisionPanel
  │                                   Fire admin alert         shown to user
  │                                   Log audit entry               │
  │                                        │                 ┌───────┴────────┐
  │                                        │                 │ Block (default) │ Unblock
  ▼                                        │                 │                 │ (reason +
 Pass text through                         │                 │                 │  legal ack +
 unchanged                                 │                 │                 │  passcode)
                                           ▼                 ▼                 ▼
                               AI gets: redacted       AI gets: redacted   AI gets: full
                                         text               text            original text
```

### Processing Paths

| Path | Who triggers it | What AI receives | Admin alerted |
|---|---|---|---|
| `no_phi_detected` | Any user | Original text | No |
| `unauthorized_auto_redacted` | User without PHI role | Redacted text | **Yes — immediately** |
| `authorized_blocked` | Authorized user, chose Block | Redacted text | No |
| `authorized_unblocked` | Authorized user, chose Unblock + attested | **Full original text** | No |

---

## 5. Who Is Authorized to Unblock PHI

The `PHI_AUTHORIZED_ROLES` constant defines the roles permitted to make a PHI unblock
decision:

```typescript
export const PHI_AUTHORIZED_ROLES = ['admin', 'owner', 'phi_reviewer'] as const;
```

- **`owner`** — Enterprise account owner. Full platform authority.
- **`admin`** — Designated administrators with PHI access clearance.
- **`phi_reviewer`** — Purpose-built role for personnel (e.g., clinical reviewers,
  compliance officers, senior legal staff) whose job function requires working with
  complete PHI data.

All other roles — `viewer`, `member`, `editor`, `guest`, and any unlisted role — are
treated as unauthorized. PHI is auto-redacted for these users without any prompt or
option to override.

### Assigning the `phi_reviewer` Role

The `phi_reviewer` role should be granted sparingly and only to individuals who:

1. Have received HIPAA training and signed a workforce confidentiality agreement
2. Have a documented, ongoing business need to work with complete PHI
3. Are individually named in the organization's HIPAA policies as authorized to access
   PHI in the course of their duties

The platform logs every unblock decision permanently. Granting the role is an
organizational trust decision with legal consequences.

---

## 6. What Happens When Unauthorized Users Upload PHI

Unauthorized users are never told the unblock option exists. The UI renders a single
silent notice:

> 🔒 **PHI Detected.** This document contains Protected Health Information. It will
> be processed with PHI redacted.

The user sees their request processed normally. The AI output is generated using the
redacted version of the document. From the user's perspective, the interaction
completes successfully — they just don't know their document contained PHI that was
stripped before the AI saw it.

Simultaneously:

- An **admin alert** is fired to `AdminAlertService` with the userId, tenantId,
  sessionId, documentId, filename, and detected PHI categories.
- A `PHI_DECISION_BLOCKED` audit entry is written to `phi_audit_logs` with
  `autoRedacted: true`, `adminAlerted: true`, and the user's role recorded.
- The original unredacted content is **never written to any persistent storage**.
  It exists only in memory during the pipeline call, then is discarded.

This allows enterprise owners to:

- Know immediately when a staff member without PHI clearance is uploading PHI
- Assess whether that staff member's role needs to be updated or whether they need
  additional HIPAA training
- Maintain a complete record for compliance reporting

---

## 7. The Legal Attestation Requirement

Before an authorized user can submit an unblock decision, they must complete three
required fields in sequence:

### Step 1 — Justification
A free-text field requiring a specific, non-empty explanation of why the AI model
must process the document with PHI visible. This is recorded verbatim in both the
`phi_decisions` Firestore record and the audit log. Admins can read it.

### Step 2 — Legal Acknowledgment Checkbox
The user must read and check the following statement before the submit button enables:

> *"I certify that I am authorized to access and process this Protected Health
> Information for an approved, legitimate business purpose in accordance with my
> organization's HIPAA policies and applicable law. I acknowledge that this information
> must be used solely for the stated business need and not for any purpose that would
> cause harm, damage, or unauthorized disclosure to the individual whose PHI is being
> processed, or to my organization. I understand that this action is permanently logged,
> that I am personally accountable for this decision, and that misuse of PHI may result
> in disciplinary action, termination, and/or civil or criminal liability under HIPAA
> and applicable law."*

The verbatim text of this statement — exactly as displayed to the user — is stored
alongside the decision record in Firestore. If the attestation language is ever updated,
old records show what the user actually agreed to at the time.

### Step 3 — Session Passcode
The user creates a unique passcode for this session (minimum 4 characters). This
passcode will be required to view the conversation history for this session. It is
hashed with bcrypt (12 rounds) before storage. It is never stored in plaintext.

### Server-Side Enforcement

The attestation requirement is enforced at **three independent layers** — not just the UI:

1. **UI** (`PhiDecisionPanel`): Submit button `disabled` until all conditions satisfied.
2. **Pipeline** (`PhiProcessingPipeline`): Throws `VALIDATION_ERROR` if
   `legalAcknowledged !== true` before calling the service layer.
3. **Service** (`PhiGovernanceService.recordDecision()`): Throws `VALIDATION_ERROR`
   and refuses the Firestore write if `legalAcknowledged !== true`.

An API call that bypasses the UI entirely and attempts to submit an unblock decision
without `legalAcknowledged: true` will be rejected at layer 2 or 3 before any data
is written.

---

## 8. Audit Trail — Everything Is Logged

Every action across the PHI lifecycle is written as an append-only entry to
`phi_audit_logs/{logId}`. No entry is ever updated or deleted. Firestore security
rules enforce this at the database layer.

### Events Logged

| Category | Events |
|---|---|
| Session | `SESSION_LOGIN`, `SESSION_LOGOUT`, `SESSION_TIMEOUT` |
| Passcode | `PASSCODE_ATTEMPT_SUCCESS/FAIL`, `PASSCODE_SESSION_LOCKED`, `PASSCODE_RECOVERY_ISSUED/SUCCESS`, `PASSCODE_RESET` |
| PHI Decision | `PHI_DECISION_BLOCKED`, `PHI_DECISION_UNBLOCKED` |
| Legal Attestation | `PHI_LEGAL_ATTESTATION_SIGNED` |
| Files | `FILE_UPLOADED`, `FILE_ENCRYPTED`, `FILE_ACCESSED_BY_AI`, `FILE_ACCESS_DENIED_HUMAN` |
| Chat | `CHAT_MESSAGE_SENT` (content hash only — never raw text) |
| AI Output | `AI_OUTPUT_GENERATED` (includes full reasoning chain) |
| Citations | `CITATION_GENERATED` |

### Chat Message Privacy

Raw message content is never written to the audit log. A SHA-256 hash of the content
is stored instead. This allows an auditor to verify a specific message against the
chat history without the audit trail itself becoming a PHI exposure vector.

### AI Reasoning Chain

Every `AI_OUTPUT_GENERATED` entry includes an `AiReasoningChain` object that records:
- The model used and token counts
- Every reasoning step the model took, with intermediate conclusions
- Every tool call made, including which PHI files were accessed and why
- The final answer and confidence score

This means every AI output is fully traceable — not just *what* the AI said, but
*how it got there* and *which data it used*.

---

## 9. File Encryption

All files uploaded in a PHI session are encrypted on receipt using AES-256-GCM
(authenticated encryption) before any other processing.

| Layer | Implementation |
|---|---|
| Algorithm | AES-256-GCM — authenticated, detects tampering |
| Key derivation | HKDF (SHA-256) — tenant master key + fileId as salt = unique key per file |
| IV | 16 random bytes per file |
| Auth tag | 16-byte GCM tag stored in Firestore metadata |
| Storage | Ciphertext → Cloud Storage `phi-protected/{tenantId}/{fileId}` |
| Plaintext | Never persisted — raw buffer discarded after encryption |

Once encrypted, files have two completely separate access paths:

- **`getDecryptedFileForAI()`** — server-only. Returns a `Buffer`. Logs
  `FILE_ACCESSED_BY_AI`. This is the only function that ever performs decryption.
- **`getClientView()`** — returns filename, size, type, and `humanAccessible: false`.
  No content, no storage path, no key material. Logs `FILE_ACCESS_DENIED_HUMAN` every
  time it is called, even for loading the chat source list.

Users can see a file was uploaded (it appears in the chat source list with a 🔒
"PHI Protected — AI access only" badge) but cannot click it, download it, or view
its contents.

---

## 10. Citation System

Every AI output — without exception — generates a `CitationRecord` stored in
`ai_citations/{citationId}`. This happens regardless of whether the user has chosen
to display citations or hide them. Visibility is a per-session display preference;
the record always exists.

### Source Types Cited

| Source Type | Description |
|---|---|
| `phi_file` | Encrypted PHI file accessed during the output — lock icon, no link |
| `uploaded_document` | Non-PHI uploaded file — link shown if available |
| `rag_chunk` | Retrieved vector store chunk — excerpt and relevance score shown |
| `web_reference` | URL referenced during reasoning — clickable link |
| `tool_call` | Named tool invoked — tool name and output summary |
| `prior_turn` | Earlier message used as context |
| `reasoning_step` | The model's own reasoning chain steps |
| `model_knowledge` | Parametric model knowledge — no external source retrieved |

If an output has no external sources at all, a `model_knowledge` citation is
automatically added so there is always at least one entry explaining where the
output came from.

### Citation Visibility

Users can toggle citation visibility per session. The toggle is a display preference
only — it does not affect whether citations are generated or stored. The full
citation record is always accessible to admins.

---

## 11. Services Reference

| Service | File | Responsibility |
|---|---|---|
| `PhiProcessingPipeline` | `phi-processing-pipeline.ts` | Master entry point — detects PHI, routes to correct path, fires admin alerts |
| `PhiGovernanceService` | `phi-governance.service.ts` | Records PHI decisions, enforces attestation, manages session flags |
| `PhiDetector` | `phi-detector.ts` | Detects PHI spans in text, returns redacted version |
| `PhiFileService` | `phi-file.service.ts` | AES-256-GCM file encryption, dual access path (AI vs. client) |
| `AuditLogService` | `audit-log.service.ts` | Append-only event logging to Firestore |
| `CitationService` | `citation.service.ts` | Builds and persists citation records for every AI output |
| `PasscodeRecoveryService` | `passcode-recovery.service.ts` | Temp code issuance, lockout management, passcode reset |
| `AuthorizationGate` | `authorization-gate.ts` | `isPhiAuthorized(ctx)` — single source of truth for role checks |
| `SecondFactorGuard` | `second-factor-guard.ts` | Session-level second-factor verification |

### React Components

| Component | File | Responsibility |
|---|---|---|
| `PhiDecisionPanel` | `phi-decision-panel.tsx` | Decision UI — blocked notice for unauthorized, full form for authorized |
| `PhiSessionLockScreen` | `phi-session-lock-screen.tsx` | Passcode entry screen for locked PHI sessions |
| `CitationPanel` | `citation-panel.tsx` | Per-message citation page with visibility toggle |

---

## 12. Firestore Collections

```
phi_decisions/{decisionId}
  userId, tenantId, sessionId, documentId
  decision: 'blocked' | 'unblocked'
  reason: string | null
  passcodeHash: string | null        ← bcrypt, 12 rounds
  legalAcknowledged: boolean
  legalAcknowledgedAt: ISO string | null
  legalAttestationText: string | null  ← verbatim statement in effect at signing
  timestamp: Firestore Timestamp

phi_audit_logs/{logId}               ← append-only, no update/delete
  tenantId, sessionId, userId
  eventType: AuditEventType
  timestamp: ISO string
  metadata: Record<string, unknown>
  ipAddress, userAgent

phi_files/{fileId}
  encryptedStoragePath                ← GCS path (server-only)
  iv, authTag                         ← base64, required for decryption
  humanAccessible: false
  processedAt: string | null

ai_citations/{citationId}
  tenantId, sessionId, userId
  messageId, auditLogId
  sources: CitationSource[]
  reasoningSummary: string[]
  containsPhi: boolean
  createdAt: ISO string

citation_preferences/{sessionId}
  citationsVisible: boolean           ← display preference only
  updatedAt: ISO string

sessions/{sessionId}
  requiresAuth: boolean
  phiDecisionId: string | null
  passcodeHash: string | null
```

### Firestore Security Rules (Required)

```javascript
// phi_audit_logs — create only. No reads by clients. No update. No delete.
match /phi_audit_logs/{logId} {
  allow create: if isAuthenticated();
  allow read, update, delete: if false;
}

// phi_files — no client reads of encryptedStoragePath, iv, or authTag
match /phi_files/{fileId} {
  allow create: if isAuthenticated();
  allow read: if isAuthenticated() && !request.resource.data.keys()
    .hasAny(['encryptedStoragePath', 'iv', 'authTag']);
  allow update, delete: if false;
}

// phi_decisions — admin/owner read only
match /phi_decisions/{decisionId} {
  allow create: if isAuthenticated();
  allow read: if isAdmin();
  allow update, delete: if false;
}

// citation_preferences — owning user read/write only
match /citation_preferences/{sessionId} {
  allow read, write: if request.auth.uid == resource.data.userId;
}
```

---

## 13. Integration Checklist

### PHI Processing Pipeline
- [ ] Replace all direct AI model calls with `PhiProcessingPipeline.process()` first
- [ ] Pass `result.textForAi` to the model — never the raw uploaded content
- [ ] For authorized users: present `PhiDecisionPanel` with `isAuthorized` and `detectedSpans`
- [ ] On panel submission: call `pipeline.processAuthorizedDecision()` with the user's
      decision, reason, passcode, `legalAcknowledged`, and `legalAcknowledgedAt`
- [ ] Implement `AdminAlertService.sendPhiUploadAlert()` — wire to Firebase Trigger
      Email, Pub/Sub, or `admin_alerts` Firestore collection
- [ ] Pass `ctx.role` from verified Firebase Auth token claims — never trust client-supplied role

### Audit & Logging
- [ ] Call `auditLog.logSessionLogin()` in your session authentication handler
- [ ] Call `auditLog.logPasscodeAttempt()` on every result from `verifySessionPasscode()`
- [ ] After every AI output: call `auditLog.logAiOutput()` then immediately
      `citationService.buildAndPersist()` with the same `messageId` and `reasoningChain`

### File Encryption
- [ ] Call `phiFileService.encryptAndStore()` immediately on file receipt, before any processing
- [ ] Use `phiFileService.getClientView()` for all file references sent to the client
- [ ] Use `phiFileService.getDecryptedFileForAI()` inside AI tool/RAG pipeline only
- [ ] Load `tenantMasterKey` from Google Cloud Secret Manager — never from env vars or Firestore

### Citations
- [ ] Mount `<CitationPanel>` below every AI message bubble
- [ ] Wire `useCitationVisibility` hook to `citationService.setVisibilityPreference()`
- [ ] Pass `phiFileIds`, `ragChunks`, `webRefs`, and `priorTurnIds` to `buildAndPersist()`

### Security Rules
- [ ] Deploy Firestore security rules from Section 12
- [ ] Set `phi_audit_logs` to create-only at the database layer
- [ ] Verify no client-side path can read `encryptedStoragePath`, `iv`, or `authTag`
