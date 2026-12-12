// OWL interop lives in its own entry point, like SHACL interop, so hosts that
// never export or import ontologies do not bundle it.
export { exportOwl, ontologyIriOf } from './owl/export.js';
export type { OwlExport, OwlExportOptions, OwlLoss, OwlLossCode } from './owl/export.js';
export { importOwl } from './owl/import.js';
export type { OwlImport, OwlImportLoss, OwlImportLossCode, OwlImportOptions } from './owl/import.js';
