import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { VaultData, Profile, MutationResult } from '../shared/types';

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  if (value.length > max) throw new Error(`${label} must be ${max.toLocaleString()} characters or fewer.`);
  return value.trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validate(data: unknown): asserts data is VaultData {
  if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.profiles)) throw new Error('Unsupported vault format.');
  const ids = new Set();
  const names = new Set();
  for (const profile of data.profiles) {
    if (!isRecord(profile)) throw new Error('Invalid profile.');
    requiredText(profile.id, 'Profile ID', 100);
    const name = requiredText(profile.name, 'Profile name', 80);
    if (ids.has(profile.id) || names.has(name.toLowerCase()) || !Array.isArray(profile.entries)) throw new Error('Invalid or duplicate profile.');
    ids.add(profile.id);
    names.add(name.toLowerCase());
    const keys = new Set();
    for (const entry of profile.entries) {
      if (!isRecord(entry)) throw new Error('Invalid entry.');
      requiredText(entry.id, 'Entry ID', 100);
      requiredText(entry.key, 'Key', 200);
      if (ids.has(entry.id) || keys.has(entry.key) || typeof entry.value !== 'string' || entry.value.length > 1000000) throw new Error('Invalid or duplicate entry.');
      if (entry.hidden !== undefined && typeof entry.hidden !== 'boolean') throw new Error('Invalid value visibility.');
      ids.add(entry.id);
      keys.add(entry.key);
    }
  }
}

export class VaultStore {
  readonly filePath: string;
  private data: VaultData;

  constructor(filePath: string) {
    this.filePath = filePath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    if (fs.existsSync(filePath)) {
      // Never silently overwrite unreadable or malformed user data.
      const data: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      validate(data);
      this.data = data;
    } else {
      this.data = { version: 1, profiles: [{ id: randomUUID(), name: 'Personal', entries: [] }] };
      this.persist(this.data);
    }
  }

  snapshot() { return structuredClone(this.data); }

  private persist(data: VaultData): void {
    const temporaryPath = `${this.filePath}.tmp`;
    const fd = fs.openSync(temporaryPath, 'w', 0o600);
    try {
      fs.writeFileSync(fd, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    // Keep the preceding saved version for manual recovery.
    if (fs.existsSync(this.filePath)) fs.copyFileSync(this.filePath, `${this.filePath}.bak`);
    fs.renameSync(temporaryPath, this.filePath);
  }

  private findProfile(data: VaultData, id: unknown): Profile {
    const profile = data.profiles.find(item => item.id === id);
    if (!profile) throw new Error('This profile no longer exists.');
    return profile;
  }

  getValue(profileId: unknown, entryId: unknown): string {
    const entry = this.findProfile(this.data, profileId).entries.find(item => item.id === entryId);
    if (!entry) throw new Error('This entry no longer exists.');
    return entry.value;
  }

  mutate(action: string, input: unknown = {}): MutationResult {
    if (!isRecord(input)) throw new Error('Invalid request.');
    const next = this.snapshot();
    let selectedProfileId: string | undefined;
    switch (action) {
      case 'create-profile': {
        const profile = { id: randomUUID(), name: requiredText(input.name, 'Profile name', 80), entries: [] };
        next.profiles.push(profile);
        selectedProfileId = profile.id;
        break;
      }
      case 'rename-profile':
        this.findProfile(next, input.profileId).name = requiredText(input.name, 'Profile name', 80);
        break;
      case 'delete-profile':
        this.findProfile(next, input.profileId);
        next.profiles = next.profiles.filter(item => item.id !== input.profileId);
        break;
      case 'save-entry': {
        const profile = this.findProfile(next, input.profileId);
        const key = requiredText(input.key, 'Key', 200);
        if (typeof input.value !== 'string' || input.value.length > 1000000) throw new Error('Value must be text with at most 1,000,000 characters.');
        if (input.hidden !== undefined && typeof input.hidden !== 'boolean') throw new Error('Value visibility must be true or false.');
        if (profile.entries.some(entry => entry.key === key && entry.id !== input.entryId)) throw new Error('This key already exists in the profile.');
        if (input.entryId) {
          const entry = profile.entries.find(item => item.id === input.entryId);
          if (!entry) throw new Error('This entry no longer exists.');
          Object.assign(entry, { key, value: input.value, hidden: input.hidden ?? entry.hidden ?? false, updatedAt: new Date().toISOString() });
        } else {
          profile.entries.push({ id: randomUUID(), key, value: input.value, hidden: input.hidden ?? false, updatedAt: new Date().toISOString() });
        }
        break;
      }
      case 'delete-entry': {
        const profile = this.findProfile(next, input.profileId);
        if (!profile.entries.some(entry => entry.id === input.entryId)) throw new Error('This entry no longer exists.');
        profile.entries = profile.entries.filter(entry => entry.id !== input.entryId);
        break;
      }
      default: throw new Error('Unknown action.');
    }
    if (new Set(next.profiles.map(profile => profile.name.toLowerCase())).size !== next.profiles.length) throw new Error('A profile with this name already exists.');
    validate(next);
    this.persist(next);
    this.data = next;
    return { ...this.snapshot(), selectedProfileId };
  }
}
