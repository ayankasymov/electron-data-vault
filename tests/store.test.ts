import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { VaultStore } from '../electron/store';

function fixture(t: TestContext) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'data-vault-store-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, 'vault.json');
  return { filePath, store: new VaultStore(filePath) };
}

test('profiles and exact multiline values survive restarts; edits and deletes persist', t => {
  const { store, filePath } = fixture(t);
  const created = store.mutate('create-profile', { name: ' Work ' });
  const profileId = created.selectedProfileId;
  const value = '  token=hello\n世界\n  ';
  store.mutate('save-entry', { profileId, key: ' TOKEN ', value });
  let reopened = new VaultStore(filePath);
  const entryId = reopened.snapshot().profiles[1].entries[0].id;
  assert.equal(reopened.getValue(profileId, entryId), value);
  assert.equal(reopened.snapshot().profiles[1].entries[0].key, 'TOKEN');
  reopened.mutate('save-entry', { profileId, entryId, key: 'RENAMED', value: '' });
  reopened.mutate('rename-profile', { profileId, name: 'Production' });
  reopened = new VaultStore(filePath);
  assert.equal(reopened.getValue(profileId, entryId), '');
  assert.equal(reopened.snapshot().profiles[1].name, 'Production');
  reopened.mutate('delete-entry', { profileId, entryId });
  assert.equal(new VaultStore(filePath).snapshot().profiles[1].entries.length, 0);
  reopened.mutate('delete-profile', { profileId });
  assert.equal(new VaultStore(filePath).snapshot().profiles.length, 1);
});

test('invalid and duplicate input never alters saved data', t => {
  const { store, filePath } = fixture(t);
  const profileId = store.snapshot().profiles[0].id;
  store.mutate('save-entry', { profileId, key: 'KEY', value: 'original' });
  const original = fs.readFileSync(filePath, 'utf8');
  for (const [action, input] of [
    ['create-profile', { name: 'personal' }], ['create-profile', { name: ' ' }],
    ['save-entry', { profileId, key: 'KEY', value: 'duplicate' }],
    ['save-entry', { profileId, key: ' ', value: 'invalid' }],
    ['save-entry', { profileId, key: 'new', value: 5 }],
    ['delete-entry', { profileId, entryId: 'missing' }],
    ['delete-profile', { profileId: 'missing' }], ['unknown', {}]
  ] as const) {
    assert.throws(() => store.mutate(action, input));
    assert.equal(fs.readFileSync(filePath, 'utf8'), original);
  }
});

test('keeps preceding saved version as a backup and supports deleting all profiles', t => {
  const { store, filePath } = fixture(t);
  const initial = fs.readFileSync(filePath, 'utf8');
  store.mutate('delete-profile', { profileId: store.snapshot().profiles[0].id });
  assert.equal(fs.readFileSync(`${filePath}.bak`, 'utf8'), initial);
  assert.deepEqual(new VaultStore(filePath).snapshot().profiles, []);
});

test('malformed and unsupported files are preserved', t => {
  const { filePath } = fixture(t);
  for (const content of ['{broken json', '{"version":999,"profiles":[]}', '{"version":1,"profiles":[null]}']) {
    fs.writeFileSync(filePath, content);
    assert.throws(() => new VaultStore(filePath));
    assert.equal(fs.readFileSync(filePath, 'utf8'), content);
  }
});

test('failed save leaves in-memory and on-disk data unchanged', t => {
  const { store, filePath } = fixture(t);
  const original = store.snapshot();
  fs.mkdirSync(`${filePath}.tmp`);
  assert.throws(() => store.mutate('create-profile', { name: 'Cannot save' }));
  assert.deepEqual(store.snapshot(), original);
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath, 'utf8')), original);
});

test('hidden values persist, retain exact content, and support legacy entries', t => {
  const { filePath, store } = fixture(t);
  const profileId = store.snapshot().profiles[0].id;
  const value = '  password\nsecond line  ';
  store.mutate('save-entry', { profileId, key: 'PASSWORD', value, hidden: true });
  let reopened = new VaultStore(filePath);
  const entryId = reopened.snapshot().profiles[0].entries[0].id;
  assert.equal(reopened.snapshot().profiles[0].entries[0].hidden, true);
  assert.equal(reopened.getValue(profileId, entryId), value);
  reopened.mutate('save-entry', { profileId, entryId, key: 'PASSWORD', value });
  assert.equal(reopened.snapshot().profiles[0].entries[0].hidden, true);
  const original = fs.readFileSync(filePath, 'utf8');
  assert.throws(() => reopened.mutate('save-entry', { profileId, entryId, key: 'PASSWORD', value, hidden: 'true' }));
  assert.equal(fs.readFileSync(filePath, 'utf8'), original);
  reopened.mutate('save-entry', { profileId, entryId, key: 'PASSWORD', value, hidden: false });
  assert.equal(new VaultStore(filePath).snapshot().profiles[0].entries[0].hidden, false);
  // Files saved before visibility was introduced require no migration.
  const legacy = reopened.snapshot();
  delete legacy.profiles[0].entries[0].hidden;
  fs.writeFileSync(filePath, JSON.stringify(legacy));
  reopened = new VaultStore(filePath);
  assert.equal(reopened.getValue(profileId, entryId), value);
  reopened.mutate('save-entry', { profileId, entryId, key: 'PASSWORD', value });
  assert.equal(reopened.snapshot().profiles[0].entries[0].hidden, false);
  Object.assign(legacy.profiles[0].entries[0], { hidden: 'invalid' });
  fs.writeFileSync(filePath, JSON.stringify(legacy));
  assert.throws(() => new VaultStore(filePath), /Invalid value visibility/);
});
