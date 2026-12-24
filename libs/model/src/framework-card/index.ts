/**
 * Barrel export — import anything from this module via:
 *   import { FrameworkCardSchema, frameworkRegistry, selectCard, ... } from '@governmindz/model/framework-card';
 */

// Individual cards (useful for direct testing or seeding)
export { decisionMatrixCard } from "./cards/decision-matrix.card";
export { fishboneCard } from "./cards/fishbone.card";
export { fiveWhyCard } from "./cards/five-why.card";
export { preMortemCard } from "./cards/pre-mortem.card";
// Registry & helpers
export * from "./registry";
// Schemas & types
export * from "./schemas/base.schema";
export * from "./schemas/output-schemas";
// Selector service
export * from "./selector";
