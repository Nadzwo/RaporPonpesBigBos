import { NextResponse } from 'next/server';
import JSZip from 'jszip';
import { getCurrentStaff } from '@/lib/auth';
import { aggregateSantriRapotBatch } from '@/lib/rapot-aggregator';
import { renderRapotHtml } from '@/lib/pdf-template';
import { loadPublicAssetDataUrl, renderHtmlBatchToPdfBuffers } from '@/lib/pdf-generator';
import { buildPdfFilename } from '@/lib/filename';

export const maxDuration = 60;

const MAX_BATCH_SIZE = 8;
const MAX_ZIP_PAYLOAD_BYTES = 3_600_000;

function dedupeFilename(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';
  let counter = 2;
  while (used.has(`${base}_${counter}${ext}`)) {
    counter += 1;
  }
  const unique = `${base}_${counter}${ext}`;
  used.add(unique);
  return unique;
}

export async function POST(request: Request) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  let body: { santriIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body JSON tidak valid.' }, { status: 400 });
  }

  if (!Array.isArray(body.santriIds)) {
    return NextResponse.json({ error: 'Daftar santriIds wajib berupa array.' }, { status: 400 });
  }

  const requestedIds = Array.from(
    new Set(body.santriIds.map((id) => String(id || '').trim()).filter(Boolean))
  ).slice(0, MAX_BATCH_SIZE);

  if (requestedIds.length === 0) {
    return NextResponse.json({ error: 'Daftar santriIds kosong.' }, { status: 400 });
  }

  try {
    const [dataMap, logoDataUrl, ttdKetuaDataUrl] = await Promise.all([
      aggregateSantriRapotBatch(requestedIds),
      loadPublicAssetDataUrl('logo_ponpes.png'),
      loadPublicAssetDataUrl('ttd_ketua.png')
    ]);

    const preFailed: Array<{ id: string; error: string }> = [];
    const renderItems: Array<{ id: string; html: string }> = [];
    const fileNameMap = new Map<string, string>();

    for (const id of requestedIds) {
      const data = dataMap.get(id);
      if (!data) {
        preFailed.push({ id, error: 'Data santri tidak ditemukan.' });
        continue;
      }

      const html = renderRapotHtml({
        data,
        logoSrc: logoDataUrl || '/assets/logo_ponpes.png',
        ttdKetuaSrc: ttdKetuaDataUrl || '/assets/ttd_ketua.png',
        printPreview: false
      });
      const kelasObj = data.kurikulum.kelas.find((k) => k.id === data.santri.kelasAktif);
      const fileName = buildPdfFilename({
        waliName: data.santri.waliPamong,
        namaSantri: data.santri.namaSantri,
        kelasLabel: kelasObj?.labelFile || data.santri.kelasAktif,
        nis: data.santri.nis,
        pattern: data.settings.filename_pattern,
        fallbackWali: data.settings.fallback_wali
      });

      renderItems.push({ id, html });
      fileNameMap.set(id, fileName);
    }

    const batchRes = await renderHtmlBatchToPdfBuffers(renderItems, MAX_ZIP_PAYLOAD_BYTES);
    const allFailed = [...preFailed, ...batchRes.failed];

    const zip = new JSZip();
    const usedNames = new Set<string>();
    for (const item of batchRes.pdfs) {
      const rawName = fileNameMap.get(item.id) || `${item.id}.pdf`;
      zip.file(dedupeFilename(rawName, usedNames), item.buffer);
    }

    const zipBytes = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 1 }
    });

    return new NextResponse(new Uint8Array(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Cache-Control': 'no-store',
        'X-Batch-Succeeded': String(batchRes.pdfs.length),
        'X-Batch-Failed': encodeURIComponent(JSON.stringify(allFailed)),
        'X-Batch-Remaining': batchRes.remainingIds.join(',')
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal membuat batch PDF rapot.';
    console.error('POST /api/pdf/batch error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
