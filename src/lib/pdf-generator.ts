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

export async function loadPublicAssetDataUrl(relPath: string): Promise<string> {
  const safeName = path.basename(relPath);
  const fullPath = path.join(process.cwd(), 'public', 'assets', safeName);
  try {
    const buf = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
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

  // Linux / Vercel serverless environment
  const chromium = (await import('@sparticuz/chromium')).default;
  chromium.setGraphicsMode = false;
  const executablePath = await chromium.executablePath();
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
