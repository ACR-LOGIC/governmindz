// PHI Governance Layer — public API

export * from "./audit-log.service";
export * from "./authorization-gate";
export * from "./citation.service";
export * from "./passcode-recovery.service";
export * from "./phi-detector";
export * from "./phi-file.service";
export * from "./phi-governance.service";
export * from "./phi-processing-pipeline";
export * from "./second-factor-guard";
export * from "./types";
// React components — import separately to avoid pulling React into server bundles
// import { PhiDecisionPanel } from '@governmindz/phi-governance/phi-decision-panel';
// import { PhiSessionLockScreen } from '@governmindz/phi-governance/phi-session-lock-screen';
// import { CitationPanel, useCitationVisibility } from '@governmindz/phi-governance/citation-panel';
