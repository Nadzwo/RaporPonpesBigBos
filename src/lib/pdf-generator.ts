import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const WINDOWS_CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];

const assetDataUrlCache = new Map<string, string>();
let chromiumExecutablePathPromise: Promise<string> | null = null;

export interface BatchPdfResult {
  pdfs: Array<{ id: string; buffer: Buffer }>;
  failed: Array<{ id: string; error: string }>;
  remainingIds: string[];
}

export async function loadPublicAssetDataUrl(relPath: string): Promise<string> {
  const safeName = path.basename(relPath);
  const cached = assetDataUrlCache.get(safeName);
  if (cached) return cached;

  const fullPath = path.join(process.cwd(), 'public', 'assets', safeName);
  try {
    const buf = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    assetDataUrlCache.set(safeName, dataUrl);
    return dataUrl;
  } catch {
    return '';
  }
}

async function resolveBrowserLaunchOptions() {
  if (process.platform === 'win32' || process.platform === 'darwin') {
    const localExe =
      process.env.CHROME_PATH ||
      WINDOWS_CHROME_CANDIDATES.find((candidate) => fsSync.existsSync(/*turbopackIgnore: true*/ candidate)) ||
      (process.platform === 'darwin'
        ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
        : '');

    if (!localExe || !fsSync.existsSync(/*turbopackIgnore: true*/ localExe)) {
      throw new Error('Browser Chrome/Edge lokal tidak ditemukan untuk render PDF.');
    }
    return {
      executablePath: localExe,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      headless: true as const
    };
  }

  // Linux / Vercel serverless environment with /tmp extraction lock
  const chromium = (await import('@sparticuz/chromium')).default;
  chromium.setGraphicsMode = false;
  if (!chromiumExecutablePathPromise) {
    chromiumExecutablePathPromise = chromium.executablePath().catch((err) => {
      chromiumExecutablePathPromise = null;
      throw err;
    });
  }
  const executablePath = await chromiumExecutablePathPromise;
  return {
    executablePath,
    args: await puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' }),
    headless: 'shell' as const
  };
}

export async function renderHtmlToPdfBuffer(html: string): Promise<Buffer> {
  const launchOpts = await resolveBrowserLaunchOptions();
  const browser = await puppeteer.launch(launchOpts);
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 850, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    const pdfBytes = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 }
    });
    return Buffer.from(pdfBytes);
  } finally {
    await browser.close();
  }
}

export async function renderHtmlBatchToPdfBuffers(
  items: Array<{ id: string; html: string }>,
  maxTotalBytes = 3_600_000
): Promise<BatchPdfResult> {
  const pdfs: Array<{ id: string; buffer: Buffer }> = [];
  const failed: Array<{ id: string; error: string }> = [];
  const remainingIds: string[] = [];

  if (items.length === 0) {
    return { pdfs, failed, remainingIds };
  }

  const launchOpts = await resolveBrowserLaunchOptions();
  const browser = await puppeteer.launch(launchOpts);
  let accumulatedBytes = 0;

  try {
    let page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 850, deviceScaleFactor: 1 });

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      try {
        await page.setContent(item.html, { waitUntil: 'load', timeout: 30000 });
        const pdfBytes = await page.pdf({
          format: 'A4',
          landscape: true,
          printBackground: true,
          margin: { top: 0, right: 0, bottom: 0, left: 0 }
        });
        const buf = Buffer.from(pdfBytes);

        if (pdfs.length > 0 && accumulatedBytes + buf.length > maxTotalBytes) {
          for (let j = i; j < items.length; j += 1) {
            remainingIds.push(items[j].id);
          }
          break;
        }

        pdfs.push({ id: item.id, buffer: buf });
        accumulatedBytes += buf.length;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal render PDF.';
        failed.push({ id: item.id, error: msg });
        try {
          if (page.isClosed()) {
            page = await browser.newPage();
            await page.setViewport({ width: 1200, height: 850, deviceScaleFactor: 1 });
          } else {
            await page.close().catch(() => undefined);
            page = await browser.newPage();
            await page.setViewport({ width: 1200, height: 850, deviceScaleFactor: 1 });
          }
        } catch {
          // If browser itself crashed, fail remaining items in this batch cleanly
          for (let j = i + 1; j < items.length; j += 1) {
            failed.push({ id: items[j].id, error: 'Browser PDF berhenti mendadak.' });
          }
          break;
        }
      }
    }
  } finally {
    await browser.close();
  }

  return { pdfs, failed, remainingIds };
}
