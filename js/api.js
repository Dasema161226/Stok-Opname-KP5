/**
 * API Client Hybrid Stok Opname KP5:
 * - Supabase REST API untuk seluruh data teks (kode_nama_barang & hasil_stok_opname_kp5)
 *   menggunakan keyset/cursor pagination 1.000 baris per batch + delta sync hemat kuota.
 * - Google Apps Script untuk unggah foto dokumentasi ke Google Drive ("Dokumentasi Stok Opname KP5")
 */
(function (global) {
  const PAGE_SIZE = 1000;

  function getSupabaseBase() {
    return String(global.APP_CONFIG.SUPABASE_URL || '').replace(/\/+$/, '') + '/rest/v1';
  }

  function getSupabaseKey() {
    return String(global.APP_CONFIG.SUPABASE_PUBLISHABLE_KEY || '').trim();
  }

  function getGasUrl() {
    return String(global.APP_CONFIG.GAS_WEB_APP_URL || '').trim();
  }

  function formatTimestampLocal(isoStr) {
    if (!isoStr) return '-';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    const p = function (n) { return String(n).padStart(2, '0'); };
    return (
      p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
      p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
    );
  }

  function parseContentRangeTotal(contentRange) {
    if (!contentRange) return null;
    const slashIdx = String(contentRange).lastIndexOf('/');
    if (slashIdx === -1) return null;
    const totalPart = String(contentRange).slice(slashIdx + 1).trim();
    if (!totalPart || totalPart === '*') return null;
    const total = Number(totalPart);
    return isFinite(total) && total >= 0 ? total : null;
  }

  async function sbRequest(path, options) {
    options = options || {};
    const key = getSupabaseKey();
    const headers = Object.assign({
      'apikey': key,
      'Content-Type': 'application/json'
    }, options.headers || {});

    const res = await fetch(getSupabaseBase() + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    });

    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try {
        const errJson = await res.json();
        msg = errJson.message || errJson.hint || msg;
      } catch (e) {
        // ignore
      }
      throw new Error(msg);
    }

    let data = null;
    if (res.status !== 204) {
      const text = await res.text();
      data = text ? JSON.parse(text) : null;
    }

    if (options.withMeta) {
      const totalCount = parseContentRangeTotal(res.headers.get('Content-Range'));
      return { data: data, totalCount: totalCount };
    }
    return data;
  }

  async function uploadPhotoToDrive(payload) {
    const baseUrl = getGasUrl();
    if (!baseUrl) {
      throw new Error('URL Google Apps Script belum diatur untuk upload foto.');
    }

    const res = await fetch(baseUrl, {
      method: 'POST',
      redirect: 'follow',
      cache: 'no-store',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(Object.assign({ action: 'uploadPhotoOnly' }, payload))
    });

    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' saat mengunggah foto ke Drive.');
    }
    const json = await res.json();
    if (!json.success) {
      if (String(json.error || '').indexOf('uploadPhotoOnly') > -1) {
        const fallbackRes = await fetch(baseUrl, {
          method: 'POST',
          redirect: 'follow',
          cache: 'no-store',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(Object.assign({ action: 'saveOpname' }, payload))
        });
        const fallbackJson = await fallbackRes.json();
        if (fallbackJson.success) {
          return fallbackJson.data || {};
        }
      }
      throw new Error(json.error || 'Gagal mengunggah foto ke Google Drive.');
    }
    return json.data || {};
  }

  /**
   * Penarikan bertahap berbasis keyset/cursor (id > cursor atau id < cursor),
   * masing-masing batch 1.000 baris agar aman sampai 15.000+ baris tanpa duplikasi/geser offset.
   */
  async function sbFetchByCursor(basePath, options) {
    options = options || {};
    const pageSize = options.pageSize || PAGE_SIZE;
    const direction = options.direction === 'asc' ? 'asc' : 'desc';
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
    let cursorId = (options.startAfterId !== undefined && options.startAfterId !== null)
      ? Number(options.startAfterId)
      : null;
    let totalCount = null;
    let allRows = [];
    let isFirstPage = true;
    let page = 0;

    while (page < 250) {
      page += 1;
      const sep = basePath.indexOf('?') > -1 ? '&' : '?';
      let pagedPath = basePath + sep + 'order=id.' + direction + '&limit=' + pageSize;
      if (cursorId !== null) {
        const op = direction === 'asc' ? 'gt' : 'lt';
        pagedPath += '&id=' + op + '.' + encodeURIComponent(cursorId);
      }

      const reqOpts = isFirstPage
        ? { headers: { 'Prefer': 'count=exact' }, withMeta: true }
        : {};
      const res = await sbRequest(pagedPath, reqOpts);
      const rows = isFirstPage ? res.data : res;
      if (isFirstPage && res.totalCount !== null) {
        totalCount = res.totalCount;
      }
      isFirstPage = false;

      if (!Array.isArray(rows) || rows.length === 0) {
        if (onProgress) onProgress(allRows.length, totalCount);
        break;
      }

      for (let i = 0; i < rows.length; i++) {
        allRows.push(rows[i]);
      }

      cursorId = Number(rows[rows.length - 1].id);
      if (onProgress) {
        onProgress(allRows.length, totalCount);
      }

      if (rows.length < pageSize) break;
    }

    return { rows: allRows, totalCount: totalCount };
  }

  function mapItemRow(row) {
    const qtySistem = Number(row.qty || 0);
    return {
      rowIndex: row.id,
      id: row.id,
      kodeBarang: String(row.kode_barang || '').trim(),
      namaBarang: row.nama_barang,
      qtySistem: isNaN(qtySistem) ? 0 : qtySistem,
      satuan: row.satuan || '',
      linkGambar: row.link_gambar || ''
    };
  }

  function mapResultRow(row) {
    const qty = Number(row.qty || 0);
    return {
      rowIndex: row.id,
      id: row.id,
      tanggalInput: formatTimestampLocal(row.tanggal_input),
      no: row.no,
      kodeBarang: String(row.kode_barang || '').trim(),
      namaBarang: row.nama_barang,
      qty: isNaN(qty) ? 0 : qty,
      satuan: row.satuan || '',
      keterangan: row.keterangan || '',
      linkFoto: row.link_foto || '',
      inputBy: row.diinput_oleh || ''
    };
  }

  function sortItemsByName(items) {
    items.sort(function (a, b) {
      const cmp = String(a.namaBarang || '').localeCompare(String(b.namaBarang || ''), 'id');
      if (cmp !== 0) return cmp;
      return Number(a.id || 0) - Number(b.id || 0);
    });
    return items;
  }

  /**
   * Cek ringan (~200 byte) untuk mengetahui apakah master barang ada perubahan di server.
   */
  async function fetchItemsSyncMeta() {
    const res = await sbRequest('/kode_nama_barang?select=id&order=id.desc&limit=1', {
      headers: { 'Prefer': 'count=exact' },
      withMeta: true
    });
    const rows = Array.isArray(res.data) ? res.data : [];
    return {
      totalCount: res.totalCount,
      latestId: rows.length > 0 ? Number(rows[0].id || 0) : 0
    };
  }

  async function fetchItemsSince(sinceId, onProgress) {
    const fetched = await sbFetchByCursor(
      '/kode_nama_barang?select=id,kode_barang,nama_barang,qty,satuan,link_gambar',
      {
        direction: 'asc',
        startAfterId: Number(sinceId || 0),
        onProgress: onProgress
      }
    );
    return fetched.rows.map(mapItemRow);
  }

  async function fetchItems(onProgress) {
    const fetched = await sbFetchByCursor(
      '/kode_nama_barang?select=id,kode_barang,nama_barang,qty,satuan,link_gambar',
      {
        direction: 'asc',
        onProgress: onProgress
      }
    );
    return sortItemsByName(fetched.rows.map(mapItemRow));
  }

  /**
   * Cek ringan (~500 byte) untuk sinkronisasi Report hemat kuota:
   * mengembalikan total baris, ID terbaru, dan 10 status link_foto terbaru.
   */
  async function fetchResultsSyncMeta() {
    const res = await sbRequest('/hasil_stok_opname_kp5?select=id,link_foto&order=id.desc&limit=10', {
      headers: { 'Prefer': 'count=exact' },
      withMeta: true
    });
    const rows = Array.isArray(res.data) ? res.data : [];
    return {
      totalCount: res.totalCount,
      latestId: rows.length > 0 ? Number(rows[0].id || 0) : 0,
      recentPhotos: rows.map(function (r) {
        return { id: Number(r.id), linkFoto: String(r.link_foto || '') };
      })
    };
  }

  async function fetchResultsSince(sinceId, onProgress) {
    const fetched = await sbFetchByCursor(
      '/hasil_stok_opname_kp5?select=id,no,tanggal_input,kode_barang,nama_barang,qty,satuan,keterangan,link_foto,diinput_oleh',
      {
        direction: 'asc',
        startAfterId: Number(sinceId || 0),
        onProgress: onProgress
      }
    );
    return fetched.rows.map(mapResultRow).reverse();
  }

  async function fetchResults(onProgress) {
    const fetched = await sbFetchByCursor(
      '/hasil_stok_opname_kp5?select=id,no,tanggal_input,kode_barang,nama_barang,qty,satuan,keterangan,link_foto,diinput_oleh',
      {
        direction: 'desc',
        onProgress: onProgress
      }
    );

    let totalQty = 0;
    const items = fetched.rows.map(function (row) {
      const item = mapResultRow(row);
      totalQty += item.qty;
      return item;
    });

    return {
      items: items,
      summary: {
        totalItem: items.length,
        totalQty: totalQty
      }
    };
  }

  async function saveOpname(payload) {
    // 1. Simpan teks ke Supabase secara instan (~150ms) dengan advisory lock nomor urut
    const diinputOleh = String(payload.inputBy || '').trim();
    const kodeBarang = String(payload.kodeBarang || '').trim();
    const body = {
      kode_barang: kodeBarang,
      nama_barang: String(payload.namaBarang || '').trim(),
      qty: Number(payload.qty),
      satuan: String(payload.satuan || '').trim(),
      keterangan: String(payload.keterangan || '').trim(),
      link_foto: '',
      diinput_oleh: diinputOleh
    };

    const inserted = await sbRequest('/hasil_stok_opname_kp5', {
      method: 'POST',
      headers: {
        'Prefer': 'return=representation'
      },
      body: body
    });

    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    let linkFoto = '';
    let photoWarning = '';

    // 2. Jika ada lampiran foto, unggah ke Google Drive.
    //    Jika upload foto bermasalah, teks di Supabase TIDAK diulang agar Qty tidak ganda.
    if (payload.photoBase64) {
      try {
        const driveRes = await uploadPhotoToDrive({
          no: row.no,
          kodeBarang: row.kode_barang || kodeBarang,
          namaBarang: row.nama_barang,
          qty: row.qty,
          satuan: row.satuan,
          keterangan: row.keterangan,
          diinputOleh: row.diinput_oleh || diinputOleh,
          photoBase64: payload.photoBase64,
          photoMimeType: payload.photoMimeType
        });

        linkFoto = driveRes.linkFoto || '';
        if (linkFoto) {
          await sbRequest('/hasil_stok_opname_kp5?id=eq.' + encodeURIComponent(row.id), {
            method: 'PATCH',
            headers: {
              'Prefer': 'return=minimal'
            },
            body: { link_foto: linkFoto }
          });
        }
      } catch (photoErr) {
        photoWarning = 'Data teks tersimpan, namun foto gagal diunggah ke Drive.';
      }
    }

    return {
      success: true,
      photoWarning: photoWarning,
      data: {
        rowIndex: row.id,
        id: row.id,
        tanggalInput: formatTimestampLocal(row.tanggal_input),
        no: row.no,
        kodeBarang: row.kode_barang || kodeBarang,
        namaBarang: row.nama_barang,
        qty: Number(row.qty),
        satuan: row.satuan || '',
        keterangan: row.keterangan || '',
        linkFoto: linkFoto,
        inputBy: row.diinput_oleh || diinputOleh
      }
    };
  }

  async function addItem(payload) {
    const qtyVal = payload.qty !== undefined && payload.qty !== '' ? Number(payload.qty) : 0;
    const inserted = await sbRequest('/kode_nama_barang', {
      method: 'POST',
      headers: {
        'Prefer': 'return=representation'
      },
      body: {
        kode_barang: String(payload.kodeBarang || '').trim(),
        nama_barang: String(payload.namaBarang || '').trim(),
        qty: isNaN(qtyVal) || qtyVal < 0 ? 0 : qtyVal,
        satuan: String(payload.satuan || '').trim(),
        link_gambar: String(payload.linkGambar || '').trim()
      }
    });

    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return {
      success: true,
      data: mapItemRow(row)
    };
  }

  async function deleteResult(rowId) {
    await sbRequest('/hasil_stok_opname_kp5?id=eq.' + encodeURIComponent(rowId), {
      method: 'DELETE',
      headers: {
        'Prefer': 'return=minimal'
      }
    });
    return { success: true };
  }

  async function resetResults() {
    await sbRequest('/hasil_stok_opname_kp5?id=gt.0', {
      method: 'DELETE',
      headers: {
        'Prefer': 'return=minimal'
      }
    });
    return { success: true };
  }

  /**
   * Mengompres foto kamera secara hemat memori agar WebView Android tidak OOM / keluar sendiri.
   */
  function compressImageFile(file, maxDim, quality) {
    maxDim = maxDim || 1024;
    quality = quality || 0.72;

    function drawScaledToJpeg(source, srcWidth, srcHeight) {
      let width = srcWidth;
      let height = srcHeight;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(source, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      canvas.width = 0;
      canvas.height = 0;
      const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
      return {
        dataUrl: dataUrl,
        mimeType: 'image/jpeg',
        sizeKb: approxKb,
        name: file.name || 'dokumentasi.jpg'
      };
    }

    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(file)
        .then(function (bitmap) {
          try {
            return drawScaledToJpeg(bitmap, bitmap.width, bitmap.height);
          } finally {
            if (typeof bitmap.close === 'function') bitmap.close();
          }
        })
        .catch(function () {
          return compressViaObjectUrlOrReader();
        });
    }

    return compressViaObjectUrlOrReader();

    function compressViaObjectUrlOrReader() {
      return new Promise(function (resolve, reject) {
        const useObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
        const objectUrl = useObjectUrl ? URL.createObjectURL(file) : '';
        const img = new Image();

        img.onerror = function () {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          reject(new Error('File bukan gambar yang valid.'));
        };
        img.onload = function () {
          try {
            resolve(drawScaledToJpeg(img, img.width, img.height));
          } catch (err) {
            reject(err);
          } finally {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          }
        };

        if (objectUrl) {
          img.src = objectUrl;
          return;
        }

        const reader = new FileReader();
        reader.onerror = function () { reject(new Error('Gagal membaca file gambar.')); };
        reader.onload = function (ev) { img.src = ev.target.result; };
        reader.readAsDataURL(file);
      });
    }
  }

  global.StockApi = {
    getGasUrl: getGasUrl,
    fetchItemsSyncMeta: fetchItemsSyncMeta,
    fetchItemsSince: fetchItemsSince,
    fetchItems: fetchItems,
    fetchResultsSyncMeta: fetchResultsSyncMeta,
    fetchResultsSince: fetchResultsSince,
    fetchResults: fetchResults,
    saveOpname: saveOpname,
    addItem: addItem,
    deleteResult: deleteResult,
    resetResults: resetResults,
    compressImageFile: compressImageFile
  };
})(window);
