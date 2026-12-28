/**
 * ============================================================================
 * STOK OPNAME KP5 - GOOGLE APPS SCRIPT (KHUSUS FOTO GOOGLE DRIVE)
 * ============================================================================
 * Script ID : 1zyjEzYvaRpWucQZrqejEvsOW0XY0DAavf7zLfxSsCqPH8E484k3Sq6D5
 * Database teks menggunakan Supabase.
 * Script ini khusus menerima unggahan lampiran foto ke Google Drive
 * dalam folder: "Dokumentasi Stok Opname KP5".
 * ============================================================================
 */

const CONFIG = {
  DRIVE_FOLDER_NAME: 'Dokumentasi Stok Opname KP5',
  TIMEZONE: 'Asia/Jakarta'
};

/**
 * Inisialisasi folder Google Drive (bisa dijalankan manual 1x untuk izin Drive).
 */
function setupDriveFolder() {
  const folder = getOrCreateDriveFolder_(CONFIG.DRIVE_FOLDER_NAME);
  return {
    driveFolderName: folder.getName(),
    driveFolderId: folder.getId(),
    driveFolderUrl: folder.getUrl()
  };
}

/**
 * Penjaga otomatis agar Supabase Free Plan tidak pernah auto-pause walau jarang dibuka.
 * Jalankan 1x untuk memberi izin, lalu pasang Time-driven Trigger (setiap 12 jam) di menu Triggers.
 */
function keepSupabaseAlive() {
  const url = 'https://bsfvkdlwefwdqptjadyp.supabase.co/rest/v1/kode_nama_barang?select=id&limit=1';
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'apikey': 'sb_publishable_rTgnVHw5XFvLHCdAR8zOIQ_JD7cy9Yk'
    },
    muteHttpExceptions: true
  });
  Logger.log('Supabase keep-alive HTTP: ' + res.getResponseCode());
}

/**
 * HTTP GET Handler - Cek status koneksi & folder Google Drive.
 */
function doGet() {
  try {
    const info = setupDriveFolder();
    return jsonResponse_({
      success: true,
      message: 'Layanan upload foto Google Drive Stok Opname KP5 aktif.',
      info: info
    });
  } catch (err) {
    return jsonResponse_({
      success: false,
      error: err.message || String(err)
    });
  }
}

/**
 * HTTP POST Handler - Mengunggah foto dokumentasi ke Google Drive.
 */
function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);
    const action = payload.action || 'uploadPhotoOnly';

    if (action === 'uploadPhotoOnly' || action === 'saveOpname') {
      return jsonResponse_(handleUploadPhoto_(payload));
    }

    return jsonResponse_({
      success: false,
      error: 'Action POST tidak dikenali: ' + action
    });
  } catch (err) {
    return jsonResponse_({
      success: false,
      error: err.message || String(err)
    });
  }
}

function handleUploadPhoto_(payload) {
  const kodeBarang = String(payload.kodeBarang || '').trim();
  const namaBarang = String(payload.namaBarang || '').trim() || 'Barang';
  const no = payload.no ? Number(payload.no) : 1;
  const qty = payload.qty !== undefined && payload.qty !== '' ? Number(payload.qty) : '';
  const satuan = String(payload.satuan || '').trim();
  const keterangan = String(payload.keterangan || '').trim();
  const diinputOleh = String(payload.diinputOleh || payload.inputBy || '').trim();
  const photoBase64 = payload.photoBase64 || '';
  const photoMimeType = payload.photoMimeType || 'image/jpeg';

  if (!photoBase64) {
    throw new Error('Data foto tidak ditemukan.');
  }

  const folder = getOrCreateDriveFolder_(CONFIG.DRIVE_FOLDER_NAME);
  const now = new Date();
  const tanggalInput = Utilities.formatDate(now, CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm:ss');
  const cleanBase64 = photoBase64.indexOf(',') > -1 ? photoBase64.split(',')[1] : photoBase64;
  const bytes = Utilities.base64Decode(cleanBase64);
  const ext = photoMimeType.indexOf('png') > -1 ? 'png' : 'jpg';
  const safeCode = kodeBarang
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 20);
  const safeItemName = namaBarang
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 40) || 'Barang';
  const fileStamp = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyyMMdd_HHmmss');
  const paddedNo = String(no).padStart(3, '0');
  const codePart = safeCode ? (safeCode + '_') : '';
  const fileName = 'SO_KP5_' + paddedNo + '_' + codePart + safeItemName + '_' + fileStamp + '.' + ext;

  const blob = Utilities.newBlob(bytes, photoMimeType, fileName);
  const file = folder.createFile(blob);
  file.setDescription(
    'Stok Opname KP5 #' + no +
    '\nTanggal: ' + tanggalInput +
    (kodeBarang ? '\nKode Barang: ' + kodeBarang : '') +
    '\nNama Barang: ' + namaBarang +
    (qty !== '' ? '\nQty: ' + qty + (satuan ? ' ' + satuan : '') : '') +
    (diinputOleh ? '\nDiinput Oleh: ' + diinputOleh : '') +
    (keterangan ? '\nKeterangan: ' + keterangan : '')
  );

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    // Abaikan jika kebijakan domain membatasi sharing publik
  }

  return {
    success: true,
    message: 'Foto berhasil diunggah ke Google Drive.',
    data: {
      linkFoto: file.getUrl(),
      fileId: file.getId(),
      fileName: fileName
    }
  };
}

function getOrCreateDriveFolder_(folderName) {
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(folderName);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
