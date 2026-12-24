import { parsePageRange, evaluateKhatamStatus, isAutoPantauMaknaMateri } from '@/lib/range-parser';
import { formatTanggalRapot } from '@/lib/wa-template';
import type { AggregatedKelasDef, AggregatedKelasSection, AggregatedKurikulum, AggregatedRapotData } from '@/lib/rapot-aggregator';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function resolveNilaiItem(
  item: AggregatedKelasSection['items'][number],
  santri: AggregatedRapotData['santri'],
  kelasId: string,
  kurikulum: AggregatedKurikulum
): string {
  // Single Source of Truth: khusus kelas Lambatan ke atas, materi terhubung ke Pantau Makna wajib dihitung otomatis dan tidak boleh jatuh ke nilai manual
  if (isAutoPantauMaknaMateri(kelasId, item.kitabId) && item.kitabId) {
    const rawRange = santri?.pantauMakna?.[item.kitabId];
    if (item.kitabId === 'alquran') {
      const total = kurikulum?.alquran?.totalHalaman || 606;
      const set = parsePageRange(rawRange, total);
      const start = item.pageStart || 1;
      const end = item.pageEnd || total;
      return evaluateKhatamStatus(set, start, end).status;
    }
    const kitab = (kurikulum?.kitab || []).find((k) => k.id === item.kitabId);
    if (!kitab) {
      return '';
    }
    const set = parsePageRange(rawRange, kitab.totalHalaman);
    const start = item.pageStart || 1;
    const end = item.pageEnd || kitab.totalHalaman;
    return evaluateKhatamStatus(set, start, end).status;
  }
  const manual = santri?.kelasData?.[kelasId]?.nilai?.[item.id];
  if (manual !== undefined && manual !== null && String(manual).trim() !== '') {
    return String(manual).trim();
  }
  return '';
}

function renderSectionTable(
  section: AggregatedKelasSection,
  items: AggregatedKelasSection['items'],
  startNumber: number,
  santri: AggregatedRapotData['santri'],
  kelasId: string,
  kurikulum: AggregatedKurikulum,
  showTitle = true
): string {
  const rows = items
    .map((item, idx) => {
      const nilai = resolveNilaiItem(item, santri, kelasId, kurikulum);
      return `
        <tr>
          <td class="col-no">${startNumber + idx}</td>
          <td class="col-materi">${escapeHtml(item.nama)}</td>
          <td class="col-nilai">${escapeHtml(nilai)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="section-block">
      ${showTitle ? `<div class="section-title">${escapeHtml(section.judul)}</div>` : ''}
      <table class="report-table">
        ${
          showTitle
            ? `<thead>
                <tr>
                  <th class="col-no">NO</th>
                  <th class="col-materi">MATERI</th>
                  <th class="col-nilai">${escapeHtml(section.kolomNilai || 'KETERANGAN')}</th>
                </tr>
              </thead>`
            : ''
        }
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderAbsensiTable(
  kelasDef: AggregatedKelasDef,
  kelasState: AggregatedRapotData['santri']['kelasData'][string],
  sectionNumber: number
): string {
  const absensi = kelasState?.absensi || {};
  const rows = kelasDef.bulanAbsensi
    .map((bulan, idx) => {
      const row = absensi[bulan] || { alfa: '', izin: '', sakit: '', sambang: '' };
      return `
        <tr>
          <td class="col-no">${idx + 1}</td>
          <td class="col-bulan">${escapeHtml(bulan)}</td>
          <td class="col-abs">${escapeHtml(row.alfa || '')}</td>
          <td class="col-abs">${escapeHtml(row.izin || '')}</td>
          <td class="col-abs">${escapeHtml(row.sakit || '')}</td>
          <td class="col-abs">${escapeHtml(row.sambang || '')}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="section-block">
      <div class="section-title">${sectionNumber}. REKAPITULASI ABSENSI</div>
      <table class="report-table absensi-table">
        <thead>
          <tr>
            <th class="col-no">NO</th>
            <th class="col-bulan">BULAN</th>
            <th class="col-abs">ALFA</th>
            <th class="col-abs">IZIN</th>
            <th class="col-abs">SAKIT</th>
            <th class="col-abs">SAMBANG</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function renderCatatanBlock(catatan: string, sectionNumber: number): string {
  const lines = String(catatan || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 0) {
    return `
      <div class="section-block">
        <div class="section-title">${sectionNumber}. CATATAN DAN SARAN WALI KELAS</div>
        <div class="catatan-filled">${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div>
      </div>
    `;
  }

  return `
    <div class="section-block">
      <div class="section-title">${sectionNumber}. CATATAN DAN SARAN WALI KELAS</div>
      <div class="dotted-lines">
        <div class="dotted-line"></div>
        <div class="dotted-line"></div>
        <div class="dotted-line"></div>
        <div class="dotted-line"></div>
      </div>
    </div>
  `;
}

function renderSignatures(
  waliPamong: string,
  ketuaPondok: string,
  ttdKetuaSrc = '',
  ttdWaliSrc = ''
): string {
  const ttdHtml = ttdKetuaSrc
    ? `<div class="sign-ttd-wrap"><img src="${ttdKetuaSrc}" alt="Tanda tangan Ketua Pondok" class="sign-ttd-img" /></div>`
    : `<div class="sign-space"></div>`;
  const ttdWaliHtml = ttdWaliSrc
    ? `<div class="sign-ttd-wrap"><img src="${ttdWaliSrc}" alt="Tanda tangan Wali Pamong" class="sign-ttd-img" /></div>`
    : `<div class="sign-space"></div>`;
  return `
    <div class="sign-area">
      <div class="sign-top">Mengetahui,</div>
      <div class="sign-cols">
        <div class="sign-col">
          <div class="sign-role">Wali Pamong,</div>
          ${ttdWaliHtml}
          <div class="sign-name">${escapeHtml(waliPamong || '')}</div>
        </div>
        <div class="sign-col">
          <div class="sign-role">Ketua Pondok,</div>
          ${ttdHtml}
          <div class="sign-name">${escapeHtml(ketuaPondok || 'Jihad Asadullah, S.M')}</div>
        </div>
      </div>
    </div>
  `;
}

function renderNumberGrid(totalHalaman: number, filledSet: Set<number>, compact = false): string {
  const cols = 20;
  const totalRows = Math.ceil(totalHalaman / cols);
  let rowsHtml = '';

  for (let r = 0; r < totalRows; r += 1) {
    let cells = '';
    for (let c = 1; c <= cols; c += 1) {
      const pageNum = r * cols + c;
      if (pageNum <= totalHalaman) {
        const isFilled = filledSet.has(pageNum);
        cells += `<td class="${isFilled ? 'grid-filled' : ''}">${pageNum}</td>`;
      } else {
        cells += `<td class="grid-empty"></td>`;
      }
    }
    rowsHtml += `<tr>${cells}</tr>`;
  }

  return `<table class="page-grid ${compact ? 'page-grid-compact' : ''}"><tbody>${rowsHtml}</tbody></table>`;
}

function paginateKitabs(kitabList: AggregatedKurikulum['kitab']) {
  const MAX_UNITS = 30.5;
  const pages: AggregatedKurikulum['kitab'][] = [];
  let currentPage: AggregatedKurikulum['kitab'] = [];
  let currentUnits = 0;

  for (const kitab of kitabList) {
    const gridRows = Math.ceil(kitab.totalHalaman / 20);
    const neededUnits = gridRows + 2.6;

    if (currentPage.length > 0 && currentUnits + neededUnits > MAX_UNITS) {
      pages.push(currentPage);
      currentPage = [];
      currentUnits = 0;
    }

    currentPage.push(kitab);
    currentUnits += neededUnits;
  }

  if (currentPage.length > 0) pages.push(currentPage);
  return pages;
}

function wrapSpread(params: {
  leftHtml?: string;
  rightHtml?: string;
  fullHtml?: string;
  leftPageNum: number;
  rightPageNum: number;
  namaSingkat: string;
}): string {
  const footerLeft = `${pad2(params.leftPageNum)} <span class="sep">|</span> ${escapeHtml(params.namaSingkat)}`;
  const footerRight = `${escapeHtml(params.namaSingkat)} <span class="sep">|</span> ${pad2(params.rightPageNum)}`;

  return `
    <section class="sheet">
      <div class="sheet-body ${params.fullHtml ? 'sheet-body-full' : 'sheet-body-split'}">
        ${
          params.fullHtml
            ? `<div class="full-pane">${params.fullHtml}</div>`
            : `<div class="half-pane">${params.leftHtml || ''}</div><div class="half-pane">${params.rightHtml || ''}</div>`
        }
      </div>
      <footer class="sheet-footer">
        <div class="footer-half footer-left">${footerLeft}</div>
        <div class="footer-half footer-right">${footerRight}</div>
      </footer>
    </section>
  `;
}

export function renderRapotHtml(params: {
  data: AggregatedRapotData;
  logoSrc?: string;
  ttdKetuaSrc?: string;
  printPreview?: boolean;
}): string {
  const { settings, kurikulum, santri } = params.data;
  const logoSrc = params.logoSrc ?? settings.logo_url ?? '/assets/logo_ponpes.png';
  const ttdKetuaSrc = params.ttdKetuaSrc ?? settings.ttd_ketua_url ?? '/assets/ttd_ketua.png';
  const namaSingkat = settings.nama_singkat || 'Ponpes Bina Indonesia Gemilang';
  const ketuaPondok = settings.ketua_pondok || 'Jihad Asadullah, S.M';
  const biodata = santri.biodata || {};
  const sheets: string[] = [];
  let pageCursor = 1;

  const nextSpreadNums = (): [number, number] => {
    const left = pageCursor;
    const right = pageCursor + 1;
    pageCursor += 2;
    return [left, right];
  };

  const logoHtml = logoSrc
    ? `<img src="${logoSrc}" alt="Logo ${escapeHtml(settings.nama || 'Ponpes BIG')}" class="cover-logo-img" />`
    : `<div class="cover-logo-placeholder"><span>[LOGO PONPES BIG]</span></div>`;

  const coverHtml = `
    <div class="cover-wrap">
      <div class="cover-logo-box">${logoHtml}</div>
      <div class="cover-titles">
        <div class="cover-main-title">BUKU MONITORING</div>
        <div class="cover-main-title">PENCAPAIAN MATERI SANTRI</div>
        <div class="cover-sub-title">PONDOK PESANTREN</div>
        <div class="cover-sub-title">BINA INDONESIA GEMILANG</div>
      </div>
      <table class="cover-info-table">
        <tr>
          <td class="ci-label">NAMA SANTRI</td>
          <td class="ci-colon">:</td>
          <td class="ci-value ci-name">${escapeHtml(santri.namaSantri || '')}</td>
        </tr>
        <tr>
          <td class="ci-label">NOMOR INDUK</td>
          <td class="ci-colon">:</td>
          <td class="ci-value">${santri.nis ? escapeHtml(santri.nis) : '<span class="dots-inline"></span>'}</td>
        </tr>
        <tr>
          <td class="ci-label">NAMA PONPES</td>
          <td class="ci-colon">:</td>
          <td class="ci-value">${escapeHtml(settings.nama || 'PONDOK PESANTREN BINA INDONESIA GEMILANG')}</td>
        </tr>
        <tr>
          <td class="ci-label">NSP</td>
          <td class="ci-colon">:</td>
          <td class="ci-value">${escapeHtml(settings.nsp || '510032760132')}</td>
        </tr>
        <tr>
          <td class="ci-label">ALAMAT</td>
          <td class="ci-colon">:</td>
          <td class="ci-value">
            ${escapeHtml(settings.alamat_baris_1 || '')}<br/>
            ${escapeHtml(settings.alamat_baris_2 || '')}<br/>
            ${escapeHtml(settings.alamat_baris_3 || '')}
          </td>
        </tr>
      </table>
    </div>
  `;

  const petunjukHtml = `
    <div class="doc-pane">
      <h2 class="pane-heading center">PETUNJUK PENGGUNAAN</h2>
      <ol class="petunjuk-list">
        <li>Buku laporan hasil belajar (LHB) santri ini dipergunakan selama santri mengikuti pendidikan di Pondok Pesantren Bina Indonesia Gemilang.</li>
        <li>Apabila santri pindah Pondok Pesantren, buku LHB ini dibawa oleh santri yang bersangkutan untuk dipergunakan di Pondok Pesantren baru dengan meninggalkan arsip / copy di Pondok Pesantren lama.</li>
        <li>Apabila buku LHB ini hilang atau rusak, dapat diganti dengan buku LHB pengganti yang nilai-nilainya diambil dari buku induk pondok pesantren asal santri dan disahkan oleh ketua Pondok Pesantren asal.</li>
        <li>Buku LHB ini harus dilengkapi dengan pas foto berwarna atau hitam putih santri dengan ukuran 3x4 yang pengisiannya dilakukan oleh wali kelas dengan pengesahan dari ketua Pondok Pesantren.</li>
        <li>Halaman catatan khusus dapat diisi dengan prestasi khusus non akademik dan catatan lain-lain tentang perkembangan santri di Pondok Pesantren.</li>
      </ol>
      <h3 class="sub-heading center">KETERANGAN NILAI DENGAN ANGKA</h3>
      <div class="nilai-angka-grid">
        <div>
          <table class="mini-legend">
            <tr><td>100</td><td>: Istimewa</td></tr>
            <tr><td>90</td><td>: Baik Sekali</td></tr>
            <tr><td>80</td><td>: Baik</td></tr>
            <tr><td>70</td><td>: Lebih dari cukup</td></tr>
            <tr><td>60</td><td>: Cukup</td></tr>
          </table>
        </div>
        <div>
          <table class="mini-legend">
            <tr><td>50</td><td>: Hampir cukup</td></tr>
            <tr><td>40</td><td>: Kurang</td></tr>
            <tr><td>30</td><td>: Kurang sekali</td></tr>
            <tr><td>20</td><td>: Buruk</td></tr>
            <tr><td>10</td><td>: Buruk sekali</td></tr>
          </table>
        </div>
      </div>
      <h3 class="sub-heading center">KETERANGAN NILAI DENGAN HURUF</h3>
      <table class="mini-legend">
        <tr><td>A</td><td>: Baik sekali</td></tr>
        <tr><td>B</td><td>: Baik</td></tr>
        <tr><td>C</td><td>: Cukup</td></tr>
        <tr><td>D</td><td>: Kurang</td></tr>
        <tr><td>E</td><td>: Kurang sekali</td></tr>
      </table>
    </div>
  `;

  let [pL, pR] = nextSpreadNums();
  sheets.push(wrapSpread({ leftHtml: coverHtml, rightHtml: petunjukHtml, leftPageNum: pL, rightPageNum: pR, namaSingkat }));

  const bioRow = (label: string, value: string | undefined, indent = false, noUnderline = false) => {
    const cleanVal = String(value ?? '').trim();
    const isFilled = cleanVal.length > 0;
    const valClass = isFilled || noUnderline ? 'bio-val bio-val-clean' : 'bio-val bio-val-empty';
    return `
      <tr>
        <td class="bio-label ${indent ? 'bio-indent' : ''}">${label}</td>
        <td class="bio-colon">:</td>
        <td class="${valClass}">${isFilled ? escapeHtml(cleanVal) : ''}</td>
      </tr>
    `;
  };

  const fotoHtml = biodata.fotoDataUrl
    ? `<img src="${biodata.fotoDataUrl}" alt="Pas foto ${escapeHtml(santri.namaSantri)}" class="foto-3x4-img" />`
    : `<div class="foto-3x4-box">3x4</div>`;

  const biodataHtml = `
    <div class="doc-pane">
      <h2 class="pane-heading center">BIODATA SANTRI</h2>
      <table class="bio-table">
        ${bioRow('Nama Lengkap', santri.namaSantri)}
        ${bioRow('Nomor Induk Santri', santri.nis)}
        ${bioRow('Jenis Kelamin', biodata.jenisKelamin || 'Laki-laki / Perempuan', false, true)}
        ${bioRow('Golongan darah', biodata.golonganDarah || 'A / B / AB / O', false, true)}
        <tr><td class="bio-label" colspan="3">Alamat Asal</td></tr>
        ${bioRow('a. Alamat rumah', biodata.alamatRumah, true)}
        ${bioRow('b. RT/RW', biodata.rtRw, true)}
        ${bioRow('c. Desa / kelurahan', biodata.desaKelurahan, true)}
        ${bioRow('d. Kecamatan', biodata.kecamatan, true)}
        ${bioRow('e. Kabupaten / kota', biodata.kabupatenKota, true)}
        ${bioRow('f. Provinsi', biodata.provinsi, true)}
        <tr><td class="bio-label" colspan="3">Masuk pondok</td></tr>
        ${bioRow('a. Tanggal', formatTanggalRapot(biodata.tanggalMasuk), true)}
        ${bioRow('b. Di kelas', biodata.diKelas, true)}
        <tr><td class="bio-label" colspan="3">Nama Orang tua</td></tr>
        ${bioRow('a. Ayah', biodata.namaAyah, true)}
        ${bioRow('b. Ibu', biodata.namaIbu, true)}
        ${bioRow('Alamat Orang tua', biodata.alamatOrangTua)}
        ${bioRow('Nama Wali', biodata.namaWali)}
        ${bioRow('Alamat Wali', biodata.alamatWali)}
      </table>
      <div class="bio-footer">
        <div class="foto-wrap">${fotoHtml}</div>
        <div class="bio-sign">
          <div>${escapeHtml(settings.kota || 'Depok')}, ${biodata.tanggalPengesahan ? escapeHtml(formatTanggalRapot(biodata.tanggalPengesahan)) : '.........................'}</div>
          <div>Ketua Pondok Pesantren</div>
          ${ttdKetuaSrc ? `<div class="sign-ttd-wrap sign-ttd-left"><img src="${ttdKetuaSrc}" alt="Tanda tangan Ketua Pondok" class="sign-ttd-img" /></div>` : `<div class="sign-space-lg"></div>`}
          <div class="sign-name">${escapeHtml(ketuaPondok)}</div>
        </div>
      </div>
    </div>
  `;

  const catatanKhususLines = String(santri.catatanKhusus || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  const catatanKhususHtml = `
    <div class="doc-pane">
      <h2 class="pane-heading">CATATAN KHUSUS</h2>
      ${
        catatanKhususLines.length > 0
          ? `<div class="catatan-khusus-text">${catatanKhususLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}</div>`
          : `<div class="dotted-lines dotted-lines-tall">${Array.from({ length: 16 }).map(() => '<div class="dotted-line"></div>').join('')}</div>`
      }
    </div>
  `;

  [pL, pR] = nextSpreadNums();
  sheets.push(wrapSpread({ leftHtml: biodataHtml, rightHtml: catatanKhususHtml, leftPageNum: pL, rightPageNum: pR, namaSingkat }));

  const alquranTotal = kurikulum.alquran.totalHalaman || 606;
  const alquranFilled = parsePageRange(santri.pantauMakna.alquran, alquranTotal);

  for (const kelasDef of kurikulum.kelas) {
    const kelasState = santri.kelasData[kelasDef.id];
    if (!kelasState || kelasState.aktif === false) continue;

    const leftSections: string[] = [];
    const rightSections: string[] = [];

    for (const sec of kelasDef.sections) {
      if (sec.splitAt && sec.items.length > sec.splitAt) {
        leftSections.push(renderSectionTable(sec, sec.items.slice(0, sec.splitAt), 1, santri, kelasDef.id, kurikulum, true));
        rightSections.push(renderSectionTable(sec, sec.items.slice(sec.splitAt), sec.splitAt + 1, santri, kelasDef.id, kurikulum, false));
      } else if (sec.posisiKanan) {
        rightSections.push(renderSectionTable(sec, sec.items, 1, santri, kelasDef.id, kurikulum, true));
      } else {
        leftSections.push(renderSectionTable(sec, sec.items, 1, santri, kelasDef.id, kurikulum, true));
      }
    }

    const nextSecNum = kelasDef.sections.length + 1;
    const waliPamongKelas = kelasState.waliPamong || santri.waliPamong || '';

    const leftKelasHtml = `
      <div class="doc-pane kelas-pane">
        <h2 class="pane-heading center">${escapeHtml(kelasDef.judulLaporan || 'LAPORAN HASIL BELAJAR')}</h2>
        <div class="kelas-meta">
          <div class="km-row">
            <span><strong>NAMA SANTRI</strong> : ${escapeHtml(santri.namaSantri || '')}</span>
            <span><strong>KELAS</strong> : ${escapeHtml(kelasDef.nama)}</span>
          </div>
          <div class="km-row">
            <span><strong>TGL MASUK</strong> : ${escapeHtml(formatTanggalRapot(kelasState.tglMasuk))}</span>
          </div>
        </div>
        ${leftSections.join('')}
      </div>
    `;

    const rightKelasHtml = `
      <div class="doc-pane kelas-pane">
        ${rightSections.join('')}
        ${renderAbsensiTable(kelasDef, kelasState, nextSecNum)}
        ${kelasDef.adaCatatanWali ? renderCatatanBlock(kelasState.catatanWali, nextSecNum + 1) : ''}
        ${renderSignatures(waliPamongKelas, ketuaPondok, ttdKetuaSrc, kelasState.waliTtdDataUrl || santri.waliTtdDataUrl || '')}
      </div>
    `;

    [pL, pR] = nextSpreadNums();
    sheets.push(wrapSpread({ leftHtml: leftKelasHtml, rightHtml: rightKelasHtml, leftPageNum: pL, rightPageNum: pR, namaSingkat }));

    if (kelasDef.id === 'lambatan' || kelasDef.id === 'cepatan') {
      const cepatanAktif = santri.kelasData.cepatan?.aktif !== false;
      const shouldShowQuranHere = kelasDef.id === 'cepatan' || (kelasDef.id === 'lambatan' && !cepatanAktif);

      if (shouldShowQuranHere) {
        const pct = Math.round((alquranFilled.size / alquranTotal) * 100);
        const quranFullHtml = `
          <div class="grid-page">
            <h2 class="pane-heading center">${escapeHtml(kurikulum.alquran.judulLembar)}</h2>
            ${renderNumberGrid(alquranTotal, alquranFilled, false)}
            <div class="grid-caption">
              <span>${escapeHtml(kurikulum.alquran.keterangan)}</span>
              <span>Terisi: ${alquranFilled.size} / ${alquranTotal} halaman (${pct}%)</span>
            </div>
          </div>
        `;
        [pL, pR] = nextSpreadNums();
        sheets.push(wrapSpread({ fullHtml: quranFullHtml, leftPageNum: pL, rightPageNum: pR, namaSingkat }));
      }

      const kitabKelompok = kurikulum.kitab.filter((k) => k.kelasId === kelasDef.id);
      const kitabPages = paginateKitabs(kitabKelompok);

      kitabPages.forEach((group, pageIdx) => {
        const headingText =
          pageIdx === 0
            ? `LEMBAR PANTAU MAKNA HADITS HIMPUNAN (KELAS ${kelasDef.nama})`
            : `LEMBAR PANTAU MAKNA HADITS HIMPUNAN (KELAS ${kelasDef.nama} - LANJUTAN)`;

        const blocksHtml = group
          .map((kitab) => {
            const filled = parsePageRange(santri.pantauMakna[kitab.id], kitab.totalHalaman);
            const pct = kitab.totalHalaman > 0 ? Math.round((filled.size / kitab.totalHalaman) * 100) : 0;
            return `
              <div class="kitab-grid-block">
                <div class="kitab-grid-header">
                  <span class="kitab-grid-title">${escapeHtml(kitab.judulLembar || kitab.nama)}</span>
                  <span class="kitab-grid-stat">${filled.size}/${kitab.totalHalaman} hal (${pct}%)</span>
                </div>
                ${renderNumberGrid(kitab.totalHalaman, filled, true)}
              </div>
            `;
          })
          .join('');

        [pL, pR] = nextSpreadNums();
        sheets.push(
          wrapSpread({
            fullHtml: `<div class="grid-page"><h2 class="pane-heading center">${escapeHtml(headingText)}</h2>${blocksHtml}</div>`,
            leftPageNum: pL,
            rightPageNum: pR,
            namaSingkat
          })
        );
      });
    }
  }

  if (settings.sertakan_halaman_pindah !== false) {
    const pindahKeluarHtml = `
      <div class="doc-pane">
        <h2 class="pane-heading center">KETERANGAN PINDAH PONDOK</h2>
        <div class="pindah-nama">NAMA SANTRI : ${escapeHtml(santri.namaSantri || '')}</div>
        <table class="report-table pindah-table">
          <thead>
            <tr><th>NO</th><th colspan="3">KELUAR</th></tr>
            <tr>
              <th style="width:16%">Tanggal</th>
              <th style="width:20%">Kelas Yang Ditinggalkan</th>
              <th style="width:36%">Sebab-sebab Keluar Atau Atas Permintaan (Tertulis)</th>
              <th style="width:28%">Tanda Tangan Ketua Pondok &amp; Stempel</th>
            </tr>
          </thead>
          <tbody>
            <tr><td class="pindah-tall"></td><td></td><td></td><td class="pindah-ttd"><div>KETUA PONDOK</div><div class="sign-space-md"></div><div>${escapeHtml(ketuaPondok)}</div></td></tr>
            <tr><td class="pindah-tall"></td><td></td><td></td><td class="pindah-ttd"><div>KETUA PONDOK</div><div class="sign-space-md"></div><div>${escapeHtml(ketuaPondok)}</div></td></tr>
          </tbody>
        </table>
      </div>
    `;
    const pindahMasukHtml = `
      <div class="doc-pane">
        <h2 class="pane-heading center">KETERANGAN PINDAH PONDOK</h2>
        <div class="pindah-nama">NAMA SANTRI : ${escapeHtml(santri.namaSantri || '')}</div>
        <table class="report-table pindah-table">
          <thead><tr><th style="width:10%">NO</th><th colspan="2">MASUK</th></tr></thead>
          <tbody>
            <tr>
              <td class="col-no">1<br/>2<br/>3</td>
              <td class="pindah-masuk-desc">
                <div>NAMA SANTRI : ..............................</div>
                <div>NOMOR INDUK : ..............................</div>
                <div>NAMA PONDOK ASAL : ......................</div>
                <div>MASUK DI PONDOK INI :</div>
                <div>A. TANGGAL : ...............................</div>
                <div>B. DI KELAS : ...............................</div>
              </td>
              <td class="pindah-ttd" style="width:34%"><div>...., ....................</div><div>KETUA PONDOK</div><div class="sign-space-md"></div><div>${escapeHtml(ketuaPondok)}</div></td>
            </tr>
            <tr>
              <td class="col-no">1<br/>2<br/>3</td>
              <td class="pindah-masuk-desc">
                <div>NAMA SANTRI : ..............................</div>
                <div>NOMOR INDUK : ..............................</div>
                <div>NAMA PONDOK ASAL : ......................</div>
                <div>MASUK DI PONDOK INI :</div>
                <div>A. TANGGAL : ...............................</div>
                <div>B. DI KELAS : ...............................</div>
              </td>
              <td class="pindah-ttd"><div>...., ....................</div><div>KETUA PONDOK</div><div class="sign-space-md"></div><div>${escapeHtml(ketuaPondok)}</div></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
    [pL, pR] = nextSpreadNums();
    sheets.push(wrapSpread({ leftHtml: pindahKeluarHtml, rightHtml: pindahMasukHtml, leftPageNum: pL, rightPageNum: pR, namaSingkat }));
  }

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Rapot - ${escapeHtml(santri.namaSantri || 'Santri')}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #e9e7df; color: #111111; font-family: "Calibri", "Segoe UI", Arial, sans-serif; font-size: 9.5pt; line-height: 1.3; }
    .sheet { width: 297mm; height: 210mm; background: #ffffff; margin: 12px auto; padding: 10mm 12mm 8mm 12mm; display: flex; flex-direction: column; justify-content: space-between; position: relative; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.12); page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .print-bar { position: sticky; top: 0; z-index: 50; background: #1d3b2c; color: #ffffff; padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-family: "Segoe UI", system-ui, sans-serif; }
    .print-bar button, .print-bar a { min-height: 40px; padding: 0 14px; border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; border: 1px solid rgba(255,255,255,0.3); background: transparent; color: #ffffff; }
    .print-bar .btn-primary { background: #f2c900; color: #18221d; border-color: #f2c900; }
    @media print { html, body { background: #ffffff; } .sheet { margin: 0; box-shadow: none; } .print-bar { display: none !important; } }
    .sheet-body { flex: 1; min-height: 0; overflow: hidden; }
    .sheet-body-split { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; height: 100%; }
    .sheet-body-full { display: block; height: 100%; }
    .half-pane, .full-pane { height: 100%; display: flex; flex-direction: column; }
    .sheet-footer { display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; padding-top: 3mm; margin-top: 2mm; font-size: 8.5pt; color: #4a5750; }
    .footer-half { border-top: 0.6pt solid #d1d5db; padding-top: 2mm; }
    .footer-left { text-align: left; }
    .footer-right { text-align: right; }
    .footer-half .sep { color: #111; font-weight: 700; margin: 0 3px; }
    .pane-heading { margin: 0 0 4mm 0; font-size: 11pt; font-weight: 700; letter-spacing: 0.2px; color: #111111; }
    .sub-heading { margin: 5mm 0 2.5mm 0; font-size: 9.8pt; font-weight: 700; }
    .center { text-align: center; }
    .cover-wrap { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6mm 4mm; }
    .cover-logo-box { margin-bottom: 8mm; display: flex; justify-content: center; }
    .cover-logo-img { width: 44mm; height: 44mm; object-fit: contain; }
    .cover-logo-placeholder { width: 42mm; height: 42mm; border: 1.5pt dashed #0f6a3b; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #0f6a3b; font-weight: 700; font-size: 8.5pt; }
    .cover-titles { text-align: center; margin-bottom: 10mm; }
    .cover-main-title { font-size: 11.5pt; font-weight: 700; line-height: 1.5; }
    .cover-sub-title { font-size: 10.5pt; font-weight: 700; line-height: 1.55; margin-top: 1.5mm; }
    .cover-info-table { width: 100%; border-collapse: collapse; font-size: 9.2pt; }
    .cover-info-table td { padding: 1.6mm 1mm; vertical-align: top; }
    .ci-label { width: 32%; font-weight: 600; }
    .ci-colon { width: 4%; }
    .ci-value { width: 64%; }
    .ci-name { font-weight: 700; letter-spacing: 0.8px; }
    .petunjuk-list { margin: 0 0 4mm 0; padding-left: 5mm; font-size: 9pt; line-height: 1.42; }
    .petunjuk-list li { margin-bottom: 2mm; text-align: justify; }
    .nilai-angka-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; margin-bottom: 3mm; }
    .mini-legend { border-collapse: collapse; font-size: 9pt; }
    .mini-legend td { padding: 0.7mm 2mm 0.7mm 0; }
    .mini-legend td:first-child { width: 12mm; font-weight: 600; }
    .bio-table { width: 100%; border-collapse: collapse; font-size: 9pt; }
    .bio-table td { padding: 0.9mm 0.8mm; vertical-align: bottom; }
    .bio-label { width: 42%; }
    .bio-indent { padding-left: 5mm !important; }
    .bio-colon { width: 4%; }
    .bio-val { width: 54%; }
    .bio-val-clean { border-bottom: none; }
    .bio-val-empty { border-bottom: 0.7pt dotted #444; }
    .dots-inline { display: inline-block; width: 100%; border-bottom: 0.7pt dotted #444; min-height: 3mm; }
    .bio-footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 6mm; padding-top: 2mm; }
    .foto-3x4-box { width: 26mm; height: 34mm; border: 0.8pt solid #222; display: flex; align-items: center; justify-content: center; font-size: 9pt; color: #444; }
    .foto-3x4-img { width: 26mm; height: 34mm; object-fit: cover; border: 0.8pt solid #222; }
    .bio-sign { width: 52%; font-size: 9pt; }
    .kelas-meta { margin-bottom: 3.5mm; font-size: 8.8pt; }
    .km-row { display: flex; justify-content: space-between; gap: 4mm; margin-bottom: 1.2mm; }
    .section-block { margin-bottom: 3mm; }
    .section-title { font-size: 8.6pt; font-weight: 700; margin-bottom: 1.2mm; }
    .report-table { width: 100%; border-collapse: collapse; font-size: 8.2pt; }
    .report-table th, .report-table td { border: 0.7pt solid #222222; padding: 0.75mm 1.6mm; vertical-align: middle; }
    .report-table th { background: #f8f8f8; font-weight: 700; text-align: center; }
    .col-no { width: 8%; text-align: center; }
    .col-materi { width: 64%; text-align: left; }
    .col-nilai { width: 28%; text-align: center; font-weight: 600; }
    .absensi-table th, .absensi-table td { padding: 0.6mm 1.2mm; font-size: 8pt; }
    .col-bulan { width: 30%; text-align: left; }
    .col-abs { width: 15.5%; text-align: center; }
    .dotted-lines { margin-top: 1.5mm; }
    .dotted-line { border-bottom: 0.7pt dotted #333; height: 5.5mm; }
    .dotted-lines-tall .dotted-line { height: 8mm; }
    .catatan-filled, .catatan-khusus-text { border: 0.6pt solid #cbd5e1; padding: 2mm 2.5mm; font-size: 8.5pt; line-height: 1.4; background: #fcfcfc; }
    .catatan-filled p, .catatan-khusus-text p { margin: 0 0 1.5mm 0; }
    .catatan-filled p:last-child, .catatan-khusus-text p:last-child { margin-bottom: 0; }
    .sign-area { margin-top: auto; padding-top: 3mm; font-size: 8.5pt; }
    .sign-top { text-align: center; margin-bottom: 1mm; }
    .sign-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
    .sign-col { text-align: center; }
    .sign-space { height: 13mm; }
    .sign-space-md { height: 18mm; }
    .sign-space-lg { height: 16mm; }
    .sign-ttd-wrap { height: 14mm; display: flex; align-items: center; justify-content: center; }
    .sign-ttd-left { justify-content: flex-start; height: 16mm; }
    .sign-ttd-img { max-height: 15mm; width: auto; object-fit: contain; }
    .sign-name { font-weight: 700; }
    .grid-page { display: flex; flex-direction: column; height: 100%; }
    .page-grid { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 7.8pt; margin-bottom: 2.5mm; }
    .page-grid td { border: 0.6pt solid #222222; text-align: center; padding: 0.85mm 0.3mm; line-height: 1.1; }
    .page-grid-compact { font-size: 7.4pt; margin-bottom: 2.8mm; }
    .page-grid-compact td { padding: 0.55mm 0.2mm; }
    .page-grid td.grid-filled { background-color: #fff000 !important; font-weight: 700; color: #111111; }
    .page-grid td.grid-empty { border: none; background: transparent; }
    .grid-caption { display: flex; justify-content: space-between; font-size: 8.4pt; margin-top: 1.5mm; color: #222; }
    .kitab-grid-block { margin-bottom: 2mm; }
    .kitab-grid-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.8mm; }
    .kitab-grid-title { font-size: 8.5pt; font-weight: 700; }
    .kitab-grid-stat { font-size: 7.6pt; color: #444; }
    .pindah-nama { font-size: 9pt; font-weight: 600; margin-bottom: 3mm; }
    .pindah-table td { vertical-align: top; }
    .pindah-tall { height: 48mm; }
    .pindah-ttd { text-align: center; padding: 3mm 2mm !important; }
    .pindah-masuk-desc { line-height: 1.85; padding: 2.5mm !important; }
  </style>
</head>
<body>
  ${
    params.printPreview
      ? `<div class="print-bar">
          <div>Preview Rapot: <strong>${escapeHtml(santri.namaSantri)}</strong></div>
          <div style="display:flex;gap:8px">
            <a href="/santri/${encodeURIComponent(santri.id)}">Kembali</a>
            <button type="button" class="btn-primary" onclick="window.print()">Cetak / Simpan PDF</button>
          </div>
        </div>`
      : ''
  }
  ${sheets.join('\n')}
</body>
</html>`;
}
