import { NextResponse } from 'next/server';
import { getCurrentStaff } from '@/lib/auth';
import { aggregateSantriRapot } from '@/lib/rapot-aggregator';
import { renderRapotHtml } from '@/lib/pdf-template';
import { loadPublicAssetDataUrl, renderHtmlToPdfBuffer } from '@/lib/pdf-generator';
import { buildPdfFilename } from '@/lib/filename';

export const maxDuration = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ santriId: string }> }
) {
  const { staff } = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const { santriId } = await context.params;
  const { searchParams } = new URL(request.url);
  const isPreview = searchParams.get('preview') === '1';

  const data = await aggregateSantriRapot(santriId);
  if (!data) {
    return NextResponse.json({ error: 'Data santri tidak ditemukan.' }, { status: 404 });
  }

  try {
    if (isPreview) {
      const html = renderRapotHtml({
        data,
        logoSrc: '/assets/logo_ponpes.png',
        ttdKetuaSrc: '/assets/ttd_ketua.png',
        printPreview: true
      });
      return new NextResponse(html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      });
    }

    const [logoDataUrl, ttdKetuaDataUrl] = await Promise.all([
      loadPublicAssetDataUrl('logo_ponpes.png'),
      loadPublicAssetDataUrl('ttd_ketua.png')
    ]);

    const html = renderRapotHtml({
      data,
      logoSrc: logoDataUrl || '/assets/logo_ponpes.png',
      ttdKetuaSrc: ttdKetuaDataUrl || '/assets/ttd_ketua.png',
      printPreview: false
    });

    const pdfBuffer = await renderHtmlToPdfBuffer(html);
    const kelasObj = data.kurikulum.kelas.find((k) => k.id === data.santri.kelasAktif);
    const fileName = buildPdfFilename({
      waliName: data.santri.waliPamong,
      namaSantri: data.santri.namaSantri,
      kelasLabel: kelasObj?.labelFile || data.santri.kelasAktif,
      nis: data.santri.nis,
      pattern: data.settings.filename_pattern,
      fallbackWali: data.settings.fallback_wali
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal membuat PDF rapot.';
    console.error('GET /api/pdf/[santriId] error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
