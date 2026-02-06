const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const { PDFDocument } = require("pdf-lib");

async function ensureOutputDir(topDir) {
  const outRoot = path.join(topDir, "combined pdf");
  await fsp.mkdir(outRoot, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[:]/g, "")
    .replace("T", "_")
    .slice(0, 15);
  const outDir = path.join(outRoot, stamp);
  await fsp.mkdir(outDir, { recursive: true });
  return outDir;
}

function safeName(name) {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
}

function outputBaseName(topDir, stamp) {
  const base = path.basename(topDir);
  const safeBase = safeName(base) || "combined";
  return `${safeBase}_combined_${stamp}`;
}

async function findPdfs(topDir) {
  const entries = await fsp.readdir(topDir, { withFileTypes: true });
  const subdirs = entries.filter((entry) => entry.isDirectory());
  const results = [];
  if (subdirs.length === 0) {
    const files = await fsp.readdir(topDir);
    for (const file of files.sort((a, b) => a.localeCompare(b))) {
      if (file.toLowerCase().endsWith(".pdf")) {
        results.push({ subdir: ".", path: path.join(topDir, file) });
      }
    }
    return results;
  }

  for (const entry of subdirs.sort((a, b) => a.name.localeCompare(b.name))) {
    const subdir = path.join(topDir, entry.name);
    const files = await fsp.readdir(subdir);
    for (const file of files.sort((a, b) => a.localeCompare(b))) {
      if (file.toLowerCase().endsWith(".pdf")) {
        results.push({ subdir: entry.name, path: path.join(subdir, file) });
      }
    }
  }
  return results;
}

async function mergePdfs(pdfs, outPath) {
  const merged = await PDFDocument.create();
  for (const item of pdfs) {
    const bytes = await fsp.readFile(item.path);
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    for (const page of pages) merged.addPage(page);
  }
  const outBytes = await merged.save();
  await fsp.writeFile(outPath, outBytes);
  return outBytes;
}

async function buildDocFromPages(sourceDoc, pageIndices) {
  const doc = await PDFDocument.create();
  if (pageIndices.length === 0) return doc;
  const pages = await doc.copyPages(sourceDoc, pageIndices);
  for (const page of pages) doc.addPage(page);
  return doc;
}

async function splitBySize(mergedBytes, outDir, maxBytes, baseName) {
  const source = await PDFDocument.load(mergedBytes);
  const totalPages = source.getPageCount();
  const chunkPaths = [];
  let currentPages = [];

  for (let i = 0; i < totalPages; i += 1) {
    const candidatePages = currentPages.concat(i);
    const candidateDoc = await buildDocFromPages(source, candidatePages);
    const candidateBytes = await candidateDoc.save();

    if (candidateBytes.length > maxBytes && currentPages.length > 0) {
      const finalizedDoc = await buildDocFromPages(source, currentPages);
      const finalizedBytes = await finalizedDoc.save();
      const partName = `${baseName}_part_${String(chunkPaths.length + 1).padStart(3, "0")}.pdf`;
      const partPath = path.join(outDir, partName);
      await fsp.writeFile(partPath, finalizedBytes);
      chunkPaths.push(partPath);
      currentPages = [i];
      continue;
    }

    currentPages = candidatePages;
  }

  if (currentPages.length > 0) {
    const finalizedDoc = await buildDocFromPages(source, currentPages);
    const finalizedBytes = await finalizedDoc.save();
    const partName = `${baseName}_part_${String(chunkPaths.length + 1).padStart(3, "0")}.pdf`;
    const partPath = path.join(outDir, partName);
    await fsp.writeFile(partPath, finalizedBytes);
    chunkPaths.push(partPath);
  }

  return chunkPaths;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
    },
  });
  win.loadFile("index.html");
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("select-directory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle("scan", async (_event, topDir) => {
  const pdfs = await findPdfs(topDir);
  return pdfs;
});

ipcMain.handle("combine", async (_event, topDir) => {
  const pdfs = await findPdfs(topDir);
  if (pdfs.length === 0) {
    return { ok: false, message: "No PDFs found in first-level subdirectories." };
  }
  const outDir = await ensureOutputDir(topDir);
  const stamp = path.basename(outDir);
  const baseName = outputBaseName(topDir, stamp);
  const outPath = path.join(outDir, `${baseName}.pdf`);
  const mergedBytes = await mergePdfs(pdfs, outPath);
  const maxBytes = 50 * 1024 * 1024;
  const chunkPaths = await splitBySize(mergedBytes, outDir, maxBytes, baseName);
  return { ok: true, outPath, count: pdfs.length, chunkCount: chunkPaths.length };
});
