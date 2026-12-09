// Types for lib.mjs, so the CLI's tests can import it.
export const MARKER: string;
export const REVIEW_MAX_BYTES: number;
export interface Comment { id: number; body: string; user?: { login?: string; type?: string } }
export interface Review { state: string; user?: { login?: string } }
export function findOwnComment(comments: Comment[]): Comment | null;
export function planComment(existing: Comment | null, body: string): { action: 'create' | 'update' | 'skip'; id?: number };
export function approversOf(reviews: Review[]): string[];
export class ApiError extends Error { status: number }
export interface Api { request(method: string, path: string, body?: unknown): Promise<any>; all(path: string): Promise<any[]> }
export function github(o: { token: string; apiUrl?: string; fetchImpl?: typeof fetch }): Api;
export function upsertComment(api: Api, repo: string, number: number, body: string): Promise<{ action: 'create' | 'update' | 'skip'; id?: number }>;
export function fetchApprovers(api: Api, repo: string, number: number): Promise<string[]>;
export function pullRequestOf(event: unknown): { number: number; base: string | null; fork: boolean } | null;
export type Git = (...args: string[]) => string | null;
export function gitIn(cwd: string): Git;
export function isBranchName(name: unknown): boolean;
export function ensureMergeBase(git: Git, base: string, mode?: 'full' | 'merge-base', steps?: number[]): { ref: string; fetched: 'none' | 'full' | 'merge-base' };
export function verdict(o: { reviewExit: number; checkExit: number; validateExit: number; warnings: number; strict: boolean }): { blocking: boolean; fail: boolean };
export function capBytes(text: string, max: number): string;
