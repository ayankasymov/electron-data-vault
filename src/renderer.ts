import type { Entry, Profile, Requests, WindowState } from '../shared/types';

const paths: Record<string, string> = {
  vault: '<rect x="4" y="3" width="16" height="18" rx="3"/><circle cx="12" cy="12" r="4"/><path d="M12 8v2m0 4v2m-4-4h2m4 0h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<path d="M5 6h16M5 12h16M5 18h16M2 6h.1M2 12h.1M2 18h.1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/>',
  edit: '<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6m4-6v6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  minus: '<path d="M5 12h14"/>', square: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  more: '<circle cx="5" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="19" cy="12" r=".8"/>',
  compact: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18M7 13h7m-7 3h5m5-4v5m-2-2h4"/>',
  expand: '<path d="M14 4h6v6m0-6-8 8M10 20H4v-6m0 6 8-8"/>'
};

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing interface element: ${id}`);
  return element as T;
}
const icon = (name: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.list}</svg>`;
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon || 'list'); });
const search = $<HTMLInputElement>('search');
const dialog = $<HTMLDialogElement>('editor-dialog');
const entryMenu = $('entry-menu');
let profiles: Profile[] = [];
let selectedId: string | undefined = localStorage.getItem('selected-profile') || undefined;
let compact = false;
let ready = false;
let busy = false;
let toastTimer: ReturnType<typeof setTimeout>;
type MutationName = 'create-profile' | 'rename-profile' | 'delete-profile' | 'save-entry' | 'delete-entry';
type DialogMutation = { [A in MutationName]: { name: A; input: Requests[A]['input']; message: string } }[MutationName];
let dialogAction: (() => DialogMutation) | undefined;
const activeProfile = (): Profile | undefined => profiles.find(profile => profile.id === selectedId);
const errorMessage = (error: unknown): string => error instanceof Error ? error.message : 'Unable to complete request.';

async function request<A extends keyof Requests>(action: A, ...args: Requests[A]['input'] extends undefined ? [] : [Requests[A]['input']]): Promise<Requests[A]['output']> {
  const result = await window.vault.request(action, ...args);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function toast(message: string, error = false): void {
  clearTimeout(toastTimer);
  $('toast-message').textContent = message;
  $('toast-icon').innerHTML = icon(error ? 'close' : 'check');
  $('toast').classList.toggle('error', error);
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 6500 : 2200);
}

function setSelected(id: string | undefined): void {
  selectedId = id;
  if (id) localStorage.setItem('selected-profile', id);
  else localStorage.removeItem('selected-profile');
}

function button(label: string, iconName: string, onClick: (event: MouseEvent) => void, className = 'icon-button'): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button'; element.className = className;
  element.setAttribute('aria-label', label); element.title = label;
  element.innerHTML = icon(iconName);
  element.addEventListener('click', event => { event.stopPropagation(); onClick(event); });
  return element;
}

function closeMenus(): void {
  $('profile-menu').hidden = true;
  $('profile-menu-button').setAttribute('aria-expanded', 'false');
  entryMenu.hidden = true;
  document.querySelectorAll('.entry-options[aria-expanded="true"]').forEach(element => element.setAttribute('aria-expanded', 'false'));
}

function render(): void {
  closeMenus();
  $('profiles').replaceChildren();
  for (const profile of profiles) {
    const element = document.createElement('button');
    element.className = `profile-button${profile.id === selectedId ? ' active' : ''}`;
    element.setAttribute('aria-current', profile.id === selectedId ? 'true' : 'false');
    const symbol = document.createElement('span'); symbol.className = 'profile-icon'; symbol.innerHTML = icon('list');
    const label = document.createElement('span'); label.className = 'profile-label'; label.textContent = profile.name;
    const count = document.createElement('span'); count.className = 'profile-entry-count'; count.textContent = String(profile.entries.length);
    element.append(symbol, label, count); element.title = profile.name;
    element.addEventListener('click', () => { setSelected(profile.id); search.value = ''; render(); });
    $('profiles').append(element);
  }
  const profile = activeProfile();
  $('profile-name').textContent = profile?.name || 'Your vault';
  $('profile-description').textContent = profile ? 'Your essentials, a click away.' : 'Create a profile to get started.';
  document.title = `${profile?.name || 'Data Vault'} — Data Vault`;
  for (const id of ['rename-profile', 'delete-profile', 'profile-menu-button', 'keep-on-top', 'toggle-search']) $<HTMLButtonElement>(id).disabled = !profile;
  $('add-entry').lastElementChild!.textContent = profile ? 'Add entry' : 'Create a profile';
  search.disabled = !profile;
  renderEntries();
}

function renderEntries(): void {
  const entries = activeProfile()?.entries || [];
  const query = compact ? '' : search.value.trim().toLowerCase();
  const filtered = entries.filter(entry => `${entry.key}\n${entry.hidden ? '' : entry.value}`.toLowerCase().includes(query));
  $('entry-summary').textContent = query ? `${filtered.length} of ${entries.length} entries` : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`;
  $('entries').replaceChildren();
  for (const entry of filtered) {
    const profileId = selectedId!;
    const row = document.createElement('li'); row.className = 'entry-row';
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'entry-copy';
    copy.setAttribute('aria-label', `Copy value for ${entry.key}`);
    const key = document.createElement('span'); key.className = 'key-text'; key.textContent = entry.key;
    const value = document.createElement('span');
    value.className = `value-text${entry.hidden ? ' hidden-value' : entry.value ? '' : ' empty-value'}`;
    value.textContent = entry.hidden ? '••••••••' : entry.value || 'Empty value';
    value.title = entry.hidden ? 'Hidden value' : entry.value;
    if (entry.hidden) value.setAttribute('aria-label', 'Hidden value');
    copy.append(key, value);
    copy.addEventListener('click', () => { void copyEntry(profileId, entry, row); });
    const options = button(`Options for ${entry.key}`, 'more', () => {
      const rect = options.getBoundingClientRect();
      openEntryMenu(entry, row, rect.right, rect.bottom + 4, options);
    }, 'icon-button entry-options');
    options.setAttribute('aria-expanded', 'false'); options.setAttribute('aria-controls', 'entry-menu');
    row.addEventListener('contextmenu', event => {
      event.preventDefault(); openEntryMenu(entry, row, event.clientX, event.clientY, options);
    });
    row.append(copy, options); $('entries').append(row);
  }
  $('empty-state').hidden = filtered.length > 0;
  $('empty-title').textContent = query ? 'No matching entries' : activeProfile() ? 'Start with something useful' : 'A space for your essentials';
  $('empty-description').textContent = query ? 'Try another key or value, or clear your search.' : activeProfile() ? 'Add a key and value to keep it close at hand.' : 'Create a profile to organize your keys and values.';
}

async function copyEntry(profileId: string, entry: Entry, row: HTMLElement): Promise<void> {
  try {
    await request('copy', { profileId, entryId: entry.id });
    row.classList.add('copied'); setTimeout(() => row.classList.remove('copied'), 850);
    toast(`Copied ${entry.key}`);
  } catch (error) { toast(errorMessage(error), true); }
}

function openEntryMenu(entry: Entry, row: HTMLElement, x: number, y: number, anchor: HTMLButtonElement): void {
  closeMenus();
  const profileId = selectedId!;
  const actions = [
    button('Copy value', 'copy', () => { closeMenus(); void copyEntry(profileId, entry, row); }),
    button(`Edit ${entry.key}`, 'edit', () => { closeMenus(); openEntryDialog(entry); }),
    button(`Delete ${entry.key}`, 'trash', () => { closeMenus(); openDeleteEntry(entry); }, 'danger-text')
  ];
  for (const [index, text] of ['Copy value', 'Edit entry', 'Delete entry'].entries()) actions[index].append(document.createTextNode(text));
  entryMenu.replaceChildren(...actions); entryMenu.hidden = false;
  entryMenu.style.left = `${Math.max(8, Math.min(x - entryMenu.offsetWidth, window.innerWidth - entryMenu.offsetWidth - 8))}px`;
  entryMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - entryMenu.offsetHeight - 8))}px`;
  anchor.setAttribute('aria-expanded', 'true'); actions[0].focus();
}

function field(id: string, label: string, value: string, multiline = false, placeholder = ''): HTMLDivElement {
  const wrapper = document.createElement('div'); wrapper.className = 'form-field';
  const labelElement = document.createElement('label'); labelElement.htmlFor = id; labelElement.textContent = label;
  const input = multiline ? document.createElement('textarea') : document.createElement('input');
  input.id = id; input.name = id; input.value = value; input.required = !multiline;
  input.maxLength = multiline ? 1000000 : id === 'profile-input' ? 80 : 200;
  input.placeholder = placeholder; input.spellcheck = false; input.autocomplete = 'off';
  wrapper.append(labelElement, input); return wrapper;
}

interface DialogOptions { title: string; description: string; submit: string; danger?: boolean; fields?: HTMLElement[]; action: () => DialogMutation }
function openDialog({ title, description, submit, danger = false, fields = [], action }: DialogOptions): void {
  if (!ready || busy) return;
  closeMenus(); dialogAction = action;
  $('dialog-title').textContent = title; $('dialog-description').textContent = description;
  $('submit-dialog').textContent = submit; $('submit-dialog').className = danger ? 'danger-button' : 'primary-button';
  $('dialog-fields').replaceChildren(...fields); $('dialog-error').hidden = true;
  dialog.showModal();
  ($('dialog-fields').querySelector<HTMLElement>('input, textarea') || $('cancel-dialog')).focus();
}

function openProfileDialog(rename = false): void {
  const profile = activeProfile();
  if (rename && !profile) return;
  openDialog({ title: rename ? 'Rename profile' : 'New profile',
    description: rename ? 'Give this collection a new name.' : 'A separate list for your personal, work, or project essentials.',
    submit: rename ? 'Save changes' : 'Create profile',
    fields: [field('profile-input', 'Profile name', rename ? profile!.name : '', false, 'e.g. Personal, Work, Side project')],
    action: () => rename
      ? { name: 'rename-profile', input: { profileId: profile!.id, name: $<HTMLInputElement>('profile-input').value }, message: 'Profile renamed' }
      : { name: 'create-profile', input: { name: $<HTMLInputElement>('profile-input').value }, message: 'Profile created' }
  });
}

function openEntryDialog(entry?: Entry): void {
  const profile = activeProfile(); if (!profile) return;
  const valueField = field('value-input', 'Value', entry?.value || '', true, 'Enter your value');
  const input = valueField.querySelector('textarea')!;
  const visibilityField = document.createElement('div'); visibilityField.className = 'form-field';
  const visibilityLabel = document.createElement('label'); visibilityLabel.htmlFor = 'visibility-input'; visibilityLabel.textContent = 'Value visibility';
  const visibility = document.createElement('select'); visibility.id = 'visibility-input';
  for (const [value, label] of [['visible', 'Visible'], ['hidden', 'Hidden']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; visibility.append(option);
  }
  visibility.value = entry?.hidden ? 'hidden' : 'visible';
  const help = document.createElement('p'); help.className = 'field-help'; help.textContent = 'Hidden values are masked on screen. Clicking a row still copies the original.';
  visibilityField.append(visibilityLabel, visibility, help);
  const reveal = document.createElement('button'); reveal.type = 'button'; reveal.className = 'reveal-button'; reveal.setAttribute('aria-controls', 'value-input');
  const labelRow = document.createElement('div'); labelRow.className = 'value-label'; labelRow.append(valueField.firstElementChild!, reveal); valueField.prepend(labelRow);
  let revealed = false;
  const updateVisibility = (): void => {
    const hidden = visibility.value === 'hidden';
    input.classList.toggle('masked-input', hidden && !revealed);
    input.setAttribute('aria-description', hidden && !revealed ? 'Value is hidden. Use Show value to reveal it.' : '');
    reveal.hidden = !hidden; reveal.textContent = revealed ? 'Hide value' : 'Show value'; reveal.setAttribute('aria-pressed', String(revealed));
  };
  visibility.addEventListener('change', () => { revealed = false; updateVisibility(); });
  reveal.addEventListener('click', () => { revealed = !revealed; updateVisibility(); }); updateVisibility();
  openDialog({ title: entry ? 'Edit entry' : 'Add an entry', description: `Saved in ${profile.name}. Ready to copy whenever you need it.`, submit: entry ? 'Save changes' : 'Save entry',
    fields: [field('key-input', 'Key', entry?.key || '', false, 'e.g. API_URL'), valueField, visibilityField],
    action: () => ({ name: 'save-entry', input: { profileId: profile.id, entryId: entry?.id, key: $<HTMLInputElement>('key-input').value, value: input.value, hidden: visibility.value === 'hidden' }, message: entry ? 'Entry updated' : 'Entry saved' })
  });
}

function openDeleteEntry(entry: Entry): void {
  const profile = activeProfile(); if (!profile) return;
  openDialog({ title: 'Delete entry?', description: `“${entry.key}” will be removed from ${profile.name}. This cannot be undone in the app.`, submit: 'Delete entry', danger: true,
    action: () => ({ name: 'delete-entry', input: { profileId: profile.id, entryId: entry.id }, message: 'Entry deleted' }) });
}

function setWindowState(state: WindowState): void {
  compact = state.compact; document.body.classList.toggle('compact', compact);
  $('keep-on-top').setAttribute('aria-pressed', String(compact));
  if (compact) setSearch(false);
  closeMenus(); renderEntries();
}

async function changeWindowMode(enabled: boolean): Promise<void> {
  try { setWindowState(await request('set-compact', { compact: enabled })); }
  catch (error) { toast(errorMessage(error), true); }
}

function setSearch(show: boolean): void {
  $('search-bar').hidden = !show;
  $('toggle-search').setAttribute('aria-expanded', String(show));
  if (show) search.focus(); else { search.value = ''; renderEntries(); }
}

function closeDialog(): void { if (!busy) dialog.close(); }
$('close-dialog').addEventListener('click', closeDialog);
$('cancel-dialog').addEventListener('click', closeDialog);
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
$('editor-form').addEventListener('submit', async event => {
  event.preventDefault(); if (busy || !dialogAction) return;
  busy = true;
  for (const id of ['submit-dialog', 'cancel-dialog', 'close-dialog']) $<HTMLButtonElement>(id).disabled = true;
  $('dialog-error').hidden = true; $('save-status').textContent = 'Saving…';
  try {
    const action = dialogAction(); const data = await request(action.name, action.input);
    profiles = data.profiles;
    if (data.selectedProfileId) { setSelected(data.selectedProfileId); search.value = ''; }
    if (!activeProfile()) { setSelected(profiles[0]?.id); search.value = ''; }
    render(); dialog.close(); toast(action.message); $('save-status').textContent = 'All changes saved locally';
  } catch (error) {
    $('dialog-error').textContent = errorMessage(error); $('dialog-error').hidden = false; $('save-status').textContent = 'Changes not saved';
  } finally {
    busy = false;
    for (const id of ['submit-dialog', 'cancel-dialog', 'close-dialog']) $<HTMLButtonElement>(id).disabled = false;
  }
});
$('new-profile').addEventListener('click', () => openProfileDialog());
$('rename-profile').addEventListener('click', () => openProfileDialog(true));
$('delete-profile').addEventListener('click', () => {
  const profile = activeProfile(); if (!profile) return;
  openDialog({ title: 'Delete profile?', description: `“${profile.name}” and all ${profile.entries.length} of its entries will be removed. This cannot be undone in the app.`, submit: 'Delete profile', danger: true,
    action: () => ({ name: 'delete-profile', input: { profileId: profile.id }, message: 'Profile deleted' }) });
});
$('profile-menu-button').addEventListener('click', () => {
  const show = $('profile-menu').hidden; closeMenus(); $('profile-menu').hidden = !show;
  $('profile-menu-button').setAttribute('aria-expanded', String(show));
  if (show) $('rename-profile').focus();
});
$('add-entry').addEventListener('click', () => activeProfile() ? openEntryDialog() : openProfileDialog());
$('toggle-search').addEventListener('click', () => setSearch($('search-bar').hidden !== false));
$('close-search').addEventListener('click', () => setSearch(false));
search.addEventListener('input', renderEntries);
$('keep-on-top').addEventListener('click', () => { void changeWindowMode(true); });
$('restore-window').addEventListener('click', () => { void changeWindowMode(false); });
for (const [id, action] of [
  ['show-file', 'show-file'], ['minimize-window', 'window-minimize'], ['maximize-window', 'window-maximize'], ['close-window', 'window-close']
] as const) $(id).addEventListener('click', () => { void request(action).catch(error => toast(errorMessage(error), true)); });
document.addEventListener('click', event => {
  if (event.target instanceof Element && !event.target.closest('.menu-anchor, #entry-menu, .entry-options')) closeMenus();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !dialog.open) { closeMenus(); if (!compact) setSearch(false); }
  if (!(event.ctrlKey || event.metaKey) || dialog.open || !ready) return;
  if (event.key.toLowerCase() === 'k' && !compact) { event.preventDefault(); setSearch(true); }
  if (event.key.toLowerCase() === 'n') { event.preventDefault(); openEntryDialog(); }
});
document.querySelector('.entries-section')!.addEventListener('scroll', closeMenus);
window.addEventListener('resize', closeMenus);
window.vault.onWindowState(setWindowState);

async function initialize(): Promise<void> {
  try {
    const data = await request('load'); profiles = data.profiles;
    if (!activeProfile()) setSelected(profiles[0]?.id);
    $('show-file').title = data.filePath; ready = true; render(); setWindowState(data.windowState);
  } catch (error) { $('save-status').textContent = 'Unable to load vault'; toast(errorMessage(error), true); }
}
void initialize();
