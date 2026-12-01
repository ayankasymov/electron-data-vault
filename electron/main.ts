import { app, BrowserWindow, ipcMain, clipboard, shell, dialog, Menu, screen } from 'electron';
import type { Rectangle, IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { VaultStore } from './store';
import type { WindowState } from '../shared/types';

const dataArgument = process.argv.find(arg => arg.startsWith('--vault-data-dir='));
if (dataArgument) app.setPath('userData', path.resolve(dataArgument.slice('--vault-data-dir='.length)));
const ownsLock = app.requestSingleInstanceLock();
if (!ownsLock) app.quit();
let window: BrowserWindow | null = null;
let store: VaultStore;
let compact = false;
let normalBounds: Rectangle | undefined;
let wasMaximized = false;
const rendererPath = path.join(__dirname, '../src/index.html');
const rendererUrl = pathToFileURL(rendererPath).href;
const windowState = (): WindowState => ({ compact });

function setCompact(enabled: boolean): WindowState {
  if (!window || compact === enabled) return windowState();
  if (enabled) {
    wasMaximized = window.isMaximized();
    normalBounds = window.getNormalBounds();
    if (wasMaximized) window.unmaximize();
    const workArea = screen.getDisplayMatching(normalBounds).workArea;
    const width = Math.min(360, workArea.width);
    const height = Math.min(540, workArea.height);
    window.setMinimumSize(300, 300);
    window.setBounds({
      x: Math.max(workArea.x, Math.min(normalBounds.x + normalBounds.width - width, workArea.x + workArea.width - width)),
      y: Math.max(workArea.y, Math.min(normalBounds.y, workArea.y + workArea.height - height)), width, height
    });
    window.setAlwaysOnTop(true);
  } else {
    window.setAlwaysOnTop(false);
    window.setMinimumSize(720, 480);
    if (normalBounds) window.setBounds(normalBounds);
    if (wasMaximized) window.maximize();
  }
  compact = enabled;
  window.webContents.send('vault:window-state', windowState());
  return windowState();
}

function createWindow(): void {
  compact = false;
  window = new BrowserWindow({
    width: 1120, height: 760, minWidth: 720, minHeight: 480,
    title: 'Data Vault', backgroundColor: '#086f73', show: false, frame: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => { window = null; });
  void window.loadFile(rendererPath);
}

async function handleRequest(event: IpcMainInvokeEvent, action: unknown, rawInput: unknown): Promise<unknown> {
  if (event.sender !== window?.webContents || event.senderFrame?.url !== rendererUrl) return { ok: false, error: 'Unauthorized request.' };
  try {
    if (typeof action !== 'string') throw new Error('Invalid request.');
    const input = typeof rawInput === 'object' && rawInput !== null ? rawInput as Record<string, unknown> : {};
    let data: unknown;
    switch (action) {
      case 'load': data = { ...store.snapshot(), filePath: store.filePath, windowState: windowState() }; break;
      case 'copy': await clipboard.writeText(store.getValue(input.profileId, input.entryId)); break;
      case 'show-file': shell.showItemInFolder(store.filePath); break;
      case 'set-compact':
        if (typeof input.compact !== 'boolean') throw new Error('Invalid window mode.');
        data = setCompact(input.compact); break;
      case 'window-minimize': window?.minimize(); break;
      case 'window-maximize':
        if (!compact && window) { if (window.isMaximized()) window.unmaximize(); else window.maximize(); }
        break;
      case 'window-close': setImmediate(() => window?.close()); break;
      default: data = store.mutate(action, rawInput);
    }
    return { ok: true, data };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : 'Unable to complete request.' }; }
}

if (ownsLock) {
  app.on('second-instance', () => {
    if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); }
  });
  void app.whenReady().then(() => {
    try { store = new VaultStore(path.join(app.getPath('userData'), 'vault.json')); }
    catch (error) {
      dialog.showErrorBox('Unable to open Data Vault', `Your existing file has been preserved. Check vault.json in:\n${app.getPath('userData')}\n\n${error instanceof Error ? error.message : String(error)}`);
      app.quit(); return;
    }
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
    ipcMain.handle('vault:request', handleRequest);
    createWindow();
    app.on('activate', () => { if (!window) createWindow(); });
  });
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
