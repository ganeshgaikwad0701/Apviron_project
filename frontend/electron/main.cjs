
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, execSync } = require('node:child_process');

const API_PORT = Number(process.env.HSM_API_PORT || 8080);
const API_BASE = `http://127.0.0.1:${API_PORT}`;

let backendProc = null;
let mainWindow = null;
let backendStartError = null;

// ------------------------------------
// STARTUP LOGGING
// ------------------------------------

function getStartupLogPath() {
  return path.join(app.getPath('userData'), 'hsm-startup.log');
}

function writeStartupLog(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;

  try {
    fs.appendFileSync(getStartupLogPath(), line);
  } catch (err) {
    console.error('Log write failed:', err);
  }

  console.log(line);
}

// ------------------------------------
// BACKEND HEALTH CHECK
// ------------------------------------

async function isBackendHealthy() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    try {
      const response = await fetch(`${API_BASE}/api/health`, {
        signal: controller.signal
      });

      return response.ok;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return false;
  }
}

async function waitForBackend(timeoutMs = 120000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (backendStartError) {
      throw backendStartError;
    }

    if (backendProc && backendProc.exitCode !== null) {
      throw new Error(
        `Spring Boot exited with code ${backendProc.exitCode}`
      );
    }

    if (await isBackendHealthy()) {
      writeStartupLog('Spring Boot backend is healthy.');
      return;
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  throw new Error(
    `Spring Boot did not become healthy within ${timeoutMs / 1000} seconds.`
  );
}

// ------------------------------------
// FIND BACKEND JAR
// ------------------------------------

function findJarPath() {
  const packagedJar = path.join(
    process.resourcesPath,
    'backend',
    'hsm-backend.jar'
  );

  if (fs.existsSync(packagedJar)) {
    return packagedJar;
  }

  const localJar = path.join(
    __dirname,
    '..',
    '..',
    'backend',
    'target',
    'hsm-backend.jar'
  );

  if (fs.existsSync(localJar)) {
    return localJar;
  }

  return null;
}

// ------------------------------------
// LOAD ENVIRONMENT VARIABLES
// ------------------------------------

function loadDotEnv(filePath) {
  const result = {};

  if (!fs.existsSync(filePath)) return result;

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    const eq = trimmed.indexOf('=');

    if (eq <= 0) continue;

    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();

    if (key) result[key] = value;
  }

  return result;
}

// ------------------------------------
// MONITOR BACKEND PROCESS
// ------------------------------------

function monitorBackendProcess() {
  backendProc.on('error', err => {
    backendStartError = new Error(
      `Unable to launch backend process: ${err.message}`
    );

    writeStartupLog(backendStartError.message);
  });

  backendProc.stdout?.on('data', data => {
    writeStartupLog(`[Spring Boot] ${data.toString().trim()}`);
  });

  backendProc.stderr?.on('data', data => {
    writeStartupLog(`[Spring Boot ERROR] ${data.toString().trim()}`);
  });

  backendProc.on('exit', (code, signal) => {
    writeStartupLog(
      `Spring Boot exited. Code: ${code}, Signal: ${signal}`
    );
  });
}

// ------------------------------------
// START SPRING BOOT AUTOMATICALLY
// ------------------------------------

async function startBackendIfNeeded() {
  backendStartError = null;

  writeStartupLog('Checking Spring Boot backend...');

  if (await isBackendHealthy()) {
    writeStartupLog('Backend is already running.');
    return;
  }

  const cliDevArg = process.argv.find(arg =>
    arg.startsWith('--dev-url=')
  );

  const isExternalDev =
    !app.isPackaged &&
    Boolean(process.env.ELECTRON_RENDERER_URL || cliDevArg);

  if (isExternalDev) {
    writeStartupLog('Development mode: waiting for backend.');
    await waitForBackend(60000);
    return;
  }

  const jarPath = findJarPath();

  const envFromFiles = {
    ...loadDotEnv(path.join(__dirname, '..', '..', '.env')),
    ...loadDotEnv(path.join(__dirname, '..', '.env')),
    ...loadDotEnv(path.join(app.getPath('userData'), '.env'))
  };

  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    Object.assign(
      envFromFiles,
      loadDotEnv(
        path.join(process.env.PORTABLE_EXECUTABLE_DIR, '.env')
      )
    );
  }

  const env = {
    ...envFromFiles,
    ...process.env,
    SERVER_PORT: String(API_PORT)
  };

  if (jarPath) {
    writeStartupLog(`Starting backend JAR: ${jarPath}`);

    const javaExecutable = env.JAVA_HOME
      ? path.join(env.JAVA_HOME, 'bin', 'java.exe')
      : 'java';

    backendProc = spawn(
      javaExecutable,
      ['-jar', jarPath, `--server.port=${API_PORT}`],
      {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      }
    );

  } else if (!app.isPackaged) {
    const backendDir = path.join(__dirname, '..', '..', 'backend');
    const mvnw = path.join(backendDir, 'mvnw.cmd');

    if (!fs.existsSync(mvnw)) {
      throw new Error('Backend JAR and Maven Wrapper not found.');
    }

    writeStartupLog('Starting backend using Maven Wrapper.');

    backendProc = spawn(
      mvnw,
      ['spring-boot:run'],
      {
        cwd: backendDir,
        env,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      }
    );

  } else {
    throw new Error(
      'Packaged Spring Boot JAR not found in resources/backend.'
    );
  }

  monitorBackendProcess();

  await waitForBackend(120000);

  writeStartupLog('Backend startup completed successfully.');
}

// ------------------------------------
// STOP BACKEND
// ------------------------------------

function stopBackend() {
  if (!backendProc || backendProc.killed) return;

  writeStartupLog('Stopping Spring Boot backend.');

  try {
    if (process.platform === 'win32' && backendProc.pid) {
      execSync(
        `taskkill /pid ${backendProc.pid} /T /F`,
        { stdio: 'ignore' }
      );
    } else {
      backendProc.kill('SIGTERM');
    }
  } catch (err) {
    writeStartupLog(`Backend cleanup: ${err.message}`);
  }

  backendProc = null;
}

// ------------------------------------
// CREATE ELECTRON WINDOW
// ------------------------------------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    title: 'Sohan Hardware — Shop Management System',
    autoHideMenuBar: true,

    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const cliDevArg = process.argv.find(arg =>
    arg.startsWith('--dev-url=')
  );

  const devUrl =
    process.env.ELECTRON_RENDERER_URL ||
    (cliDevArg ? cliDevArg.slice('--dev-url='.length) : '');

  if (!app.isPackaged && devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, '..', 'dist', 'index.html')
    );
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function getBillsDir() {
  const billsDir = path.join(app.getPath('documents'), 'HSM-Bills');
  fs.mkdirSync(billsDir, { recursive: true });
  return billsDir;
}

function sanitizeFileStem(raw) {
  return String(raw || 'bill').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'bill';
}

const savedPdfPaths = new Set();

async function renderBillPdfBuffer(html, format) {
  if (typeof html !== 'string' || !html.trim()) {
    throw new Error('Bill HTML payload is required');
  }
  const fmt = String(format || 'THERMAL_80').toUpperCase();
  const isA4 = fmt === 'A4';
  const is58 = fmt === 'THERMAL_58';

  const pdfWin = new BrowserWindow({
    show: false,
    width: isA4 ? 820 : is58 ? 240 : 340,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await pdfWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    let pageSize = 'A4';
    if (!isA4) {
      const contentPx = await pdfWin.webContents.executeJavaScript('document.body.scrollHeight');
      const widthInches = is58 ? 2.28 : 3.15;
      const heightInches = Math.max(4.5, Math.ceil(((Number(contentPx) || 600) / 96 + 0.35) * 100) / 100);
      pageSize = { width: widthInches, height: heightInches };
    }

    return await pdfWin.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.1, bottom: 0.1, left: 0.1, right: 0.1 },
      pageSize,
    });
  } finally {
    if (!pdfWin.isDestroyed()) {
      pdfWin.destroy();
    }
  }
}

function isAllowedPdfPath(candidate) {
  if (!candidate) return false;
  const resolved = path.resolve(String(candidate));
  const billsRoot = path.resolve(getBillsDir());
  return (
    resolved.toLowerCase().endsWith('.pdf') &&
    fs.existsSync(resolved) &&
    (resolved.startsWith(billsRoot + path.sep) || savedPdfPaths.has(resolved))
  );
}

function registerPdfIpcHandlers() {
  ipcMain.handle('hsm:save-bill-pdf', async (_event, payload) => {
    const { html, invoiceNo, format } = payload || {};
    const pdfBuffer = await renderBillPdfBuffer(html, format);
    const fileName = `${sanitizeFileStem(invoiceNo)}.pdf`;
    const targetPath = path.resolve(path.join(getBillsDir(), fileName));
    fs.writeFileSync(targetPath, pdfBuffer);
    savedPdfPaths.add(targetPath);
    writeStartupLog(`Saved bill PDF: ${targetPath}`);
    return {
      ok: true,
      filePath: targetPath,
      fileName,
      directory: path.dirname(targetPath),
    };
  });

  ipcMain.handle('hsm:download-bill-pdf', async (_event, payload) => {
    const { html, invoiceNo, format } = payload || {};
    const pdfBuffer = await renderBillPdfBuffer(html, format);
    const fileName = `${sanitizeFileStem(invoiceNo)}.pdf`;
    const downloadsDir = app.getPath('downloads');
    const result = await dialog.showSaveDialog(mainWindow || undefined, {
      title: 'Download Bill PDF',
      defaultPath: path.join(downloadsDir, fileName),
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    const targetPath = path.resolve(result.filePath);
    fs.writeFileSync(targetPath, pdfBuffer);
    savedPdfPaths.add(targetPath);
    writeStartupLog(`Downloaded bill PDF: ${targetPath}`);
    return {
      ok: true,
      filePath: targetPath,
      fileName: path.basename(targetPath),
      directory: path.dirname(targetPath),
    };
  });

  ipcMain.handle('hsm:open-bill-pdf', async (_event, filePath) => {
    const resolved = path.resolve(String(filePath || ''));
    if (!isAllowedPdfPath(resolved)) {
      return { ok: false, error: 'Bill PDF file not found' };
    }
    const err = await shell.openPath(resolved);
    return { ok: !err, error: err || null };
  });

  ipcMain.handle('hsm:show-bill-folder', async (_event, filePath) => {
    const billsRoot = path.resolve(getBillsDir());
    const resolved = filePath ? path.resolve(String(filePath)) : '';
    if (resolved && isAllowedPdfPath(resolved)) {
      shell.showItemInFolder(resolved);
    } else {
      await shell.openPath(billsRoot);
    }
    return { ok: true };
  });
}

// ------------------------------------
// APPLICATION STARTUP
// ------------------------------------

app.whenReady().then(async () => {
  try {
    writeStartupLog('HSM application starting.');
    registerPdfIpcHandlers();

    await startBackendIfNeeded();

    createWindow();

    writeStartupLog('HSM application opened successfully.');

  } catch (err) {
    writeStartupLog(`STARTUP FAILURE: ${err.stack || err.message}`);

    dialog.showErrorBox(
      'HSM Startup Error',
      `The application could not start its backend.

Details:
${err.message}

Startup log:
${getStartupLogPath()}`
    );

    app.quit();
  }
});

// ------------------------------------
// APPLICATION SHUTDOWN
// ------------------------------------

app.on('before-quit', () => {
  stopBackend();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
