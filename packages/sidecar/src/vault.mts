// The stateless file-reading half lives in the shared package so the VS Code extension does not carry a copy.
export { isNotePath, listMarkdown, listNotes, parseYaml, readNote, toVaultPath, listFiles, type FileInfo, type ListFilesOptions, type ListNotesOptions, type ListOptions, type ReadNote } from '@typedgraph/node-vault';
