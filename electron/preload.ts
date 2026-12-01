import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { VaultApi, WindowState } from '../shared/types';

const api: VaultApi = {
  request: (action, ...args) => ipcRenderer.invoke('vault:request', action, args[0]),
  onWindowState: callback => {
    const listener = (_event: IpcRendererEvent, state: WindowState): void => callback(state);
    ipcRenderer.on('vault:window-state', listener);
    return () => { ipcRenderer.removeListener('vault:window-state', listener); };
  }
};
contextBridge.exposeInMainWorld('vault', api);
