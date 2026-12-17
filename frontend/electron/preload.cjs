const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  apiBaseUrl: process.env.HSM_API_URL || 'http://127.0.0.1:8080',
  saveBillPdf: (payload) => ipcRenderer.invoke('hsm:save-bill-pdf', payload),
  downloadBillPdf: (payload) => ipcRenderer.invoke('hsm:download-bill-pdf', payload),
  openBillPdf: (filePath) => ipcRenderer.invoke('hsm:open-bill-pdf', filePath),
  showBillFolder: (filePath) => ipcRenderer.invoke('hsm:show-bill-folder', filePath),
});
