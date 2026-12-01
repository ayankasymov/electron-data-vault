export interface Entry {
  id: string;
  key: string;
  value: string;
  hidden?: boolean;
  updatedAt?: string;
}

export interface Profile { id: string; name: string; entries: Entry[] }
export interface VaultData { version: 1; profiles: Profile[] }
export interface MutationResult extends VaultData { selectedProfileId?: string }
export interface WindowState { compact: boolean }
export interface LoadResult extends VaultData { filePath: string; windowState: WindowState }

export interface Requests {
  load: { input: undefined; output: LoadResult };
  'create-profile': { input: { name: string }; output: MutationResult };
  'rename-profile': { input: { profileId: string; name: string }; output: MutationResult };
  'delete-profile': { input: { profileId: string }; output: MutationResult };
  'save-entry': { input: { profileId: string; entryId?: string; key: string; value: string; hidden: boolean }; output: MutationResult };
  'delete-entry': { input: { profileId: string; entryId: string }; output: MutationResult };
  copy: { input: { profileId: string; entryId: string }; output: undefined };
  'show-file': { input: undefined; output: undefined };
  'set-compact': { input: { compact: boolean }; output: WindowState };
  'window-minimize': { input: undefined; output: undefined };
  'window-maximize': { input: undefined; output: undefined };
  'window-close': { input: undefined; output: undefined };
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
export interface VaultApi {
  request<A extends keyof Requests>(action: A, ...args: Requests[A]['input'] extends undefined ? [] : [Requests[A]['input']]): Promise<Result<Requests[A]['output']>>;
  onWindowState(callback: (state: WindowState) => void): () => void;
}

declare global { interface Window { vault: VaultApi } }
