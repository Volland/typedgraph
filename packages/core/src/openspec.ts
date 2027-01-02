export { isSpecTarget, parseSpec, qualifiedGroup, SPEC_SCHEME, SpecIndex } from './openspec/index.js';
export type { SpecFile, SpecElement, SpecRequirement, SpecSource, SpecResolution, SpecScenario } from './openspec/index.js';
export { ADR_DIRS, earsPattern, frameworkOfTarget, locateSpecFile, parseAdr, parseBmad, parseGsd, parseKiro, parseOpenFlow, parseSpecFile, parseSpecKit, SPEC_FRAMEWORKS, specFramework, SPEC_LABELS } from './openspec/frameworks.js';
export type { ParsedSpecFile, SpecFrameworkId, SpecFrameworkInfo, SpecLocation } from './openspec/frameworks.js';
export { traceRequirements } from './openspec/trace.js';
export type { RequirementTrace, ScenarioTrace, TraceDoc, TraceLink } from './openspec/trace.js';
export { designIntent } from './openspec/intent.js';
export type { IntentSection, RequirementIntent } from './openspec/intent.js';
