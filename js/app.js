/**
 * Stok Opname KP5 - Main Frontend Controller
 * Dioptimalkan untuk multi-user 15.000+ baris:
 * - Cache IndexedDB berkapasitas besar (tidak mentok batas 5MB localStorage)
 * - Penarikan bertahap 1.000 baris + delta sync hemat kuota
 * - Render daftar bertahap agar ringan di HP
 */
(function () {
  const ITEMS_BATCH_SIZE = 60;
  const RESULTS_BATCH_SIZE = 80;

  const state = {
    currentScreen: 'welcome',
    items: [],
    filteredItems: [],
    renderedItemsCount: 0,
    selectedItem: null,
    results: [],
    filteredResults: [],
    renderedResultsCount: 0,
    resultsSummary: { totalItem: 0, totalQty: 0 },
    pendingBackupItems: [],
    pendingPhoto: null, // { dataUrl, mimeType, sizeKb, name }
    isSaving: false,
    isSyncingItems: false,
    isSyncingResults: false,
    modalRowIndex: null,
    modalRowItem: null
  };

  /* =========================================================
     SVG ASSETS (SESUAI DESAIN FOTO LAMPIRAN)
     ========================================================= */
  const SVG = {
    brandLogo: `
      <svg viewBox="0 0 140 124" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M10 46L65 12L120 46V56H110V104H20V56H10V46Z" fill="#0B5ED7"/>
        <path d="M65 12L10 46L17 53L65 23L113 53L120 46L65 12Z" fill="#083D8A"/>
        <rect x="30" y="52" width="70" height="52" rx="3" fill="#FFFFFF"/>
        <rect x="30" y="52" width="70" height="6" fill="#DBEAFE"/>
        <rect x="46" y="56" width="24" height="20" rx="2" fill="#F5B731"/>
        <path d="M55 56H61V63L58 61.5L55 63V56Z" fill="#D97706"/>
        <rect x="35" y="77" width="26" height="23" rx="2" fill="#F29F38"/>
        <path d="M45 77H51V84L48 82.5L45 84V77Z" fill="#B45309"/>
        <rect x="63" y="77" width="26" height="23" rx="2" fill="#F5B731"/>
        <path d="M73 77H79V84L76 82.5L73 84V77Z" fill="#D97706"/>
        <rect x="82" y="49" width="44" height="56" rx="7" fill="#083D8A" stroke="#FFFFFF" stroke-width="3"/>
        <rect x="88" y="57" width="32" height="42" rx="4" fill="#FFFFFF"/>
        <rect x="96" y="45" width="16" height="8" rx="3" fill="#60A5FA"/>
        <path d="M93 67L96 70L101 64" stroke="#0B5ED7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="105" y1="67" x2="115" y2="67" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M93 78L96 81L101 75" stroke="#0B5ED7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="105" y1="78" x2="115" y2="78" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M93 89L96 92L101 86" stroke="#0B5ED7" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <line x1="105" y1="89" x2="115" y2="89" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
    `,
    cardboardBox: `
      <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M24 6L41 14.5V33.5L24 42L7 33.5V14.5L24 6Z" fill="#E6B16A"/>
        <path d="M24 6L41 14.5L24 23L7 14.5L24 6Z" fill="#F4CC8E"/>
        <path d="M24 23L41 14.5V33.5L24 42V23Z" fill="#C98D44"/>
        <path d="M16 10L33 18.5L29 20.5L12 12L16 10Z" fill="#D99B52"/>
        <path d="M27 25L33 22V27L27 30V25Z" fill="#F8E1BA" opacity="0.8"/>
      </svg>
    `,
    warehouseForkliftBg: `
      <svg viewBox="0 0 430 160" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax slice">
        <rect x="24" y="34" width="120" height="126" fill="#CBD5E1" opacity="0.4"/>
        <rect x="34" y="48" width="44" height="32" rx="3" fill="#E2A458" opacity="0.55"/>
        <rect x="86" y="48" width="44" height="32" rx="3" fill="#D99341" opacity="0.55"/>
        <rect x="34" y="92" width="44" height="32" rx="3" fill="#D99341" opacity="0.55"/>
        <rect x="86" y="92" width="44" height="32" rx="3" fill="#E2A458" opacity="0.55"/>
        <rect x="165" y="48" width="110" height="112" fill="#CBD5E1" opacity="0.3"/>
        <rect x="0" y="138" width="430" height="22" fill="#CBD5E1" opacity="0.5"/>
        <rect x="292" y="92" width="54" height="38" rx="7" fill="#F59E0B"/>
        <path d="M306 92L314 58H336L342 92" stroke="#1E293B" stroke-width="5" stroke-linejoin="round"/>
        <rect x="278" y="46" width="6" height="86" rx="2" fill="#334155"/>
        <rect x="242" y="114" width="38" height="6" rx="2" fill="#475569"/>
        <rect x="242" y="82" width="32" height="30" rx="3" fill="#E5A552"/>
        <circle cx="300" cy="133" r="11" fill="#1E293B"/>
        <circle cx="300" cy="133" r="4.5" fill="#94A3B8"/>
        <circle cx="336" cy="133" r="11" fill="#1E293B"/>
        <circle cx="336" cy="133" r="4.5" fill="#94A3B8"/>
      </svg>
    `,
    kpiWarehouse: `
      <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 16L20 6L36 16V34H29V20H11V34H4V16Z" fill="#0B4EA2"/>
        <rect x="14" y="23" width="12" height="11" rx="1.5" fill="#60A5FA"/>
      </svg>
    `,
    selesaiIllustration: `
      <svg viewBox="0 0 180 170" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="26" y="42" width="9" height="5" rx="2" transform="rotate(-25 26 42)" fill="#F59E0B"/>
        <rect x="142" y="34" width="10" height="5" rx="2" transform="rotate(30 142 34)" fill="#EF4444"/>
        <circle cx="38" cy="24" r="4" fill="#3B82F6"/>
        <circle cx="152" cy="72" r="4" fill="#22C55E"/>
        <rect x="18" y="96" width="8" height="5" rx="2" transform="rotate(20 18 96)" fill="#3B82F6"/>
        <circle cx="122" cy="18" r="3.5" fill="#F59E0B"/>
        <rect x="42" y="24" width="88" height="118" rx="12" fill="#2563EB"/>
        <rect x="50" y="34" width="72" height="98" rx="8" fill="#FFFFFF"/>
        <rect x="68" y="16" width="36" height="16" rx="6" fill="#60A5FA"/>
        <rect x="58" y="50" width="14" height="14" rx="4" fill="#DCFCE7"/>
        <path d="M61 57L64 60L69 54" stroke="#16A34A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="78" y="54" width="34" height="6" rx="3" fill="#CBD5E1"/>
        <rect x="58" y="74" width="14" height="14" rx="4" fill="#DCFCE7"/>
        <path d="M61 81L64 84L69 78" stroke="#16A34A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="78" y="78" width="34" height="6" rx="3" fill="#CBD5E1"/>
        <rect x="58" y="98" width="14" height="14" rx="4" fill="#DCFCE7"/>
        <path d="M61 105L64 108L69 102" stroke="#16A34A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="78" y="102" width="26" height="6" rx="3" fill="#CBD5E1"/>
        <circle cx="128" cy="112" r="24" fill="#22C55E" stroke="#FFFFFF" stroke-width="4"/>
        <path d="M118 112L125 119L139 105" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `
  };

  /* =========================================================
     HELPERS
     ========================================================= */
  function $(id) {
    return document.getElementById(id);
  }

  let toastTimer = null;

  function showToast(message, type) {
    const container = $('toast-container');
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    container.innerHTML = '';

    const el = document.createElement('div');
    el.className = 'toast-item' + (type ? ' ' + type : '');
    el.innerHTML = '<span class="toast-dot"></span><span>' + escapeHtml(message) + '</span>';
    container.appendChild(el);

    toastTimer = setTimeout(function () {
      el.classList.add('hiding');
      setTimeout(function () {
        el.remove();
      }, 220);
    }, 2600);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function resolveImageUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const fileMatch = raw.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch) {
      return 'https://drive.google.com/thumbnail?id=' + fileMatch[1] + '&sz=w400';
    }
    const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch && raw.indexOf('drive.google.com') > -1) {
      return 'https://drive.google.com/thumbnail?id=' + idMatch[1] + '&sz=w400';
    }
    return raw;
  }

  function renderItemThumbHtml(linkGambar) {
    const resolved = resolveImageUrl(linkGambar);
    if (!resolved) return SVG.cardboardBox;
    return `<img src="${escapeHtml(resolved)}" alt="Gambar Barang" loading="lazy" decoding="async" onerror="this.parentElement.innerHTML=window.__BOX_SVG__" />`;
  }

  window.__BOX_SVG__ = SVG.cardboardBox;

  /* =========================================================
     NAVIGATION & BOTTOM BAR
     ========================================================= */
  const USER_NAME_KEY = 'so_kp5_user_name';
  const ITEMS_CACHE_KEY = 'so_kp5_cached_items_v1';
  const RESULTS_CACHE_KEY = 'so_kp5_cached_results_v1';

  const CacheStore = (function () {
    const DB_NAME = 'stok_opname_kp5_db';
    const STORE_NAME = 'kv';
    let dbPromise = null;

    function openDb() {
      if (typeof indexedDB === 'undefined') {
        return Promise.reject(new Error('IndexedDB unavailable'));
      }
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        try {
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = function (ev) {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME);
            }
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { reject(req.error || new Error('IndexedDB error')); };
        } catch (err) {
          reject(err);
        }
      });
      return dbPromise;
    }

    function readFallback(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch (e) {
        return fallback;
      }
    }

    function get(key, fallback) {
      return openDb().then(function (db) {
        return new Promise(function (resolve) {
          try {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(key);
            req.onsuccess = function () {
              if (req.result !== undefined) {
                resolve(req.result);
              } else {
                resolve(readFallback(key, fallback));
              }
            };
            req.onerror = function () { resolve(readFallback(key, fallback)); };
          } catch (e) {
            resolve(readFallback(key, fallback));
          }
        });
      }).catch(function () {
        return readFallback(key, fallback);
      });
    }

    function set(key, val) {
      return openDb().then(function (db) {
        return new Promise(function (resolve) {
          try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(val, key);
            tx.oncomplete = function () {
              try { localStorage.removeItem(key); } catch (e) {}
              resolve();
            };
            tx.onerror = function () { resolve(); };
          } catch (e) {
            resolve();
          }
        });
      }).catch(function () {
        try {
          localStorage.setItem(key, JSON.stringify(val));
        } catch (e) {
          // Abaikan jika localStorage penuh
        }
      });
    }

    return { get: get, set: set };
  })();

  function getMaxId(list) {
    let maxId = 0;
    if (!Array.isArray(list)) return 0;
    for (let i = 0; i < list.length; i++) {
      const id = Number(list[i].id || list[i].rowIndex || 0);
      if (id > maxId) maxId = id;
    }
    return maxId;
  }

  function debounce(fn, waitMs) {
    let timer = null;
    return function () {
      const ctx = this;
      const args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(ctx, args);
      }, waitMs);
    };
  }

  function getStoredUserName() {
    return (localStorage.getItem(USER_NAME_KEY) || '').trim().replace(/\s+/g, ' ');
  }

  function isCustomUserName(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    return clean.length > 0 && clean.toLowerCase() !== 'operator';
  }

  function hasValidUserName() {
    return isCustomUserName(getStoredUserName());
  }

  function getUserName() {
    return getStoredUserName() || 'Operator';
  }

  function normalizePersonName(name) {
    return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function canResetOpname(name) {
    const clean = normalizePersonName(name);
    if (!clean) return false;
    const configured = (window.APP_CONFIG && Array.isArray(window.APP_CONFIG.RESET_ALLOWED_USERS))
      ? window.APP_CONFIG.RESET_ALLOWED_USERS
      : ['Dasema Hulu', 'Masliana'];
    return configured.some(function (allowed) {
      return normalizePersonName(allowed) === clean;
    });
  }

  function applyUserNameToUI() {
    const name = getUserName();
    const valid = hasValidUserName();
    const greetingEl = $('home-greeting-name');
    if (greetingEl) greetingEl.textContent = 'Hallo, ' + name;
    const greetingSub = $('home-greeting-sub');
    if (greetingSub) {
      greetingSub.textContent = valid
        ? 'Selamat bekerja!'
        : 'Ganti nama default Operator di Pengaturan dulu';
      greetingSub.classList.toggle('needs-name', !valid);
    }
    const userInput = $('setting-user-name');
    if (userInput) userInput.value = valid ? name : '';
    const resetCard = $('reset-settings-card') || document.querySelector('.reset-danger-card');
    if (resetCard) {
      resetCard.classList.toggle('hidden', !canResetOpname(name));
    }
  }

  function openUserNameRequiredModal() {
    const modal = $('user-name-required-modal');
    if (modal) modal.classList.remove('hidden');
  }

  function closeUserNameRequiredModal() {
    const modal = $('user-name-required-modal');
    if (modal) modal.classList.add('hidden');
  }

  const BOTTOM_NAV_SCREENS = ['home', 'hasil', 'pengaturan', 'tentang'];

  function updateBottomNav(screenName) {
    const nav = $('bottom-nav');
    const shouldShow = BOTTOM_NAV_SCREENS.indexOf(screenName) > -1;
    nav.classList.toggle('hidden', !shouldShow);

    nav.querySelectorAll('.bottom-nav-item').forEach(function (btn) {
      const tab = btn.dataset.tab;
      const active =
        tab === screenName ||
        (screenName === 'tentang' && tab === 'home');
      btn.classList.toggle('active', active);
    });
  }

  function navigateTo(screenName, options) {
    options = options || {};
    if ((screenName === 'cari-barang' || screenName === 'input-qty') && !hasValidUserName()) {
      openUserNameRequiredModal();
      return;
    }

    const prevScreen = state.currentScreen;

    document.querySelectorAll('.screen').forEach(function (sec) {
      sec.classList.toggle('active', sec.dataset.screen === screenName);
    });
    state.currentScreen = screenName;
    updateBottomNav(screenName);

    // Kelola riwayat Back HP / browser agar Back membawa ke Home dulu sebelum keluar
    if (!options.fromPopState && window.history && window.history.pushState) {
      if (screenName === 'home') {
        if (prevScreen === 'welcome' || prevScreen === 'splash') {
          window.history.replaceState({ screen: 'home' }, '');
        } else if (prevScreen !== 'home') {
          window.history.replaceState({ screen: 'home' }, '');
        }
      } else if (screenName !== 'welcome' && screenName !== 'splash') {
        if (prevScreen === 'home') {
          window.history.pushState({ screen: screenName }, '');
        } else if (screenName === 'input-qty' && prevScreen === 'cari-barang') {
          window.history.pushState({ screen: screenName }, '');
        } else {
          window.history.replaceState({ screen: screenName }, '');
        }
      }
    }

    if (screenName === 'cari-barang') {
      loadItemsFromServer();
    } else if (screenName === 'hasil') {
      loadResultsFromServer();
    } else if (screenName === 'pengaturan') {
      applyUserNameToUI();
    }
    toggleReportAutoSync(screenName === 'hasil');

    if (pendingAppUpdate && (screenName === 'home' || screenName === 'welcome')) {
      applyPendingAppUpdate();
    }
  }

  let reportSyncTimer = null;

  function toggleReportAutoSync(active) {
    if (reportSyncTimer) {
      clearInterval(reportSyncTimer);
      reportSyncTimer = null;
    }
    if (active) {
      reportSyncTimer = setInterval(function () {
        if (state.currentScreen === 'hasil' && navigator.onLine && document.visibilityState === 'visible') {
          loadResultsFromServer(true);
        }
      }, 15000);
    }
  }

  function handleMorphEnter() {
    const btn = $('btn-masuk-app');
    const motoStage = $('moto-stage');
    if (btn.classList.contains('morphing') || motoStage.classList.contains('driving')) return;

    btn.classList.add('morphing');
    setTimeout(function () {
      btn.classList.add('hidden');
      motoStage.classList.remove('hidden');
      // Paksa reflow agar animasi jalan dari awal
      void motoStage.offsetWidth;
      motoStage.classList.add('driving');
    }, 240);

    setTimeout(function () {
      navigateTo('home');
      motoStage.classList.remove('driving');
      motoStage.classList.add('hidden');
      btn.classList.remove('hidden', 'morphing');
    }, 2300);
  }

  /* =========================================================
     STEP 1: CARI BARANG (INDEXEDDB + DELTA SYNC + RENDER BERTAHAP)
     ========================================================= */
  let itemsObserver = null;

  function sortItemsList(list) {
    return (list || []).slice().sort(function (a, b) {
      const cmp = String(a.namaBarang || '').localeCompare(String(b.namaBarang || ''), 'id');
      if (cmp !== 0) return cmp;
      return Number(a.id || 0) - Number(b.id || 0);
    });
  }

  function setItemsLoadingMessage(text) {
    const listEl = $('items-list');
    if (listEl && state.items.length === 0) {
      listEl.innerHTML = '<div class="empty-state-box">' + escapeHtml(text) + '</div>';
    }
  }

  async function loadItemsFromServer(forceRefresh) {
    const listEl = $('items-list');
    if (state.items.length === 0) {
      const cached = await CacheStore.get(ITEMS_CACHE_KEY, []);
      if (Array.isArray(cached) && cached.length > 0 && state.items.length === 0) {
        state.items = cached;
        if (state.currentScreen === 'cari-barang') applyItemSearch();
      } else if (state.currentScreen === 'cari-barang' && state.items.length === 0) {
        setItemsLoadingMessage('Memuat daftar barang...');
      }
    } else if (!forceRefresh && state.currentScreen === 'cari-barang') {
      applyItemSearch();
    }

    if (state.isSyncingItems) return;
    state.isSyncingItems = true;

    try {
      const localCount = state.items.length;
      const localMaxId = getMaxId(state.items);
      const meta = await window.StockApi.fetchItemsSyncMeta();

      if (!forceRefresh && localCount > 0 && meta.totalCount !== null && meta.totalCount === localCount && meta.latestId === localMaxId) {
        return;
      }

      if (meta.totalCount === 0) {
        if (localCount > 0) {
          state.items = [];
          await CacheStore.set(ITEMS_CACHE_KEY, []);
        }
        if (state.currentScreen === 'cari-barang') applyItemSearch();
        return;
      }

      let nextItems = null;
      if (!forceRefresh && localCount > 0 && meta.totalCount !== null && meta.totalCount > localCount && meta.latestId > localMaxId && (meta.totalCount - localCount) <= 1000) {
        const delta = await window.StockApi.fetchItemsSince(localMaxId);
        if (delta.length > 0) {
          const seen = new Set();
          state.items.forEach(function (it) { seen.add(Number(it.id || it.rowIndex)); });
          const merged = state.items.slice();
          delta.forEach(function (it) {
            if (!seen.has(Number(it.id || it.rowIndex))) {
              merged.push(it);
              seen.add(Number(it.id || it.rowIndex));
            }
          });
          if (merged.length === meta.totalCount) {
            nextItems = sortItemsList(merged);
          }
        }
      }

      if (!nextItems) {
        nextItems = await window.StockApi.fetchItems(function (loaded, total) {
          if (state.currentScreen === 'cari-barang' && state.items.length === 0) {
            const totalText = total ? (' / ' + Number(total).toLocaleString('id-ID')) : '';
            setItemsLoadingMessage('Memuat daftar barang (' + Number(loaded).toLocaleString('id-ID') + totalText + ')...');
          }
        });
      }

      state.items = nextItems;
      await CacheStore.set(ITEMS_CACHE_KEY, nextItems);
      if (state.currentScreen === 'cari-barang') {
        applyItemSearch();
      }
    } catch (err) {
      if (state.items.length === 0 && state.currentScreen === 'cari-barang') {
        listEl.innerHTML = `
          <div class="empty-state-box">
            <strong>Gagal memuat daftar barang</strong>
            <span>${escapeHtml(err.message)}</span>
          </div>
        `;
      }
    } finally {
      state.isSyncingItems = false;
    }
  }

  function applyItemSearch() {
    const q = ($('search-barang-input').value || '').trim().toLowerCase();
    $('clear-search-barang').classList.toggle('hidden', q.length === 0);

    if (!q) {
      state.filteredItems = state.items;
    } else {
      state.filteredItems = state.items.filter(function (it) {
        return (
          String(it.kodeBarang || '').toLowerCase().indexOf(q) > -1 ||
          String(it.namaBarang || '').toLowerCase().indexOf(q) > -1 ||
          String(it.satuan || '').toLowerCase().indexOf(q) > -1
        );
      });
    }

    renderItemsList(true);
  }

  function buildItemCardHtml(item) {
    const isSelected = state.selectedItem && state.selectedItem.rowIndex === item.rowIndex && state.selectedItem.namaBarang === item.namaBarang;
    const kodeText = String(item.kodeBarang || '').trim();
    const satuanText = String(item.satuan || '').trim();
    const metaParts = [];
    if (satuanText) metaParts.push('Satuan: ' + satuanText);
    if (item.qtySistem !== undefined && item.qtySistem !== null && Number(item.qtySistem) > 0) {
      metaParts.push('Stok: ' + Number(item.qtySistem).toLocaleString('id-ID'));
    }
    const metaLine = metaParts.length > 0 ? metaParts.join(' • ') : 'Satuan: -';
    return `
      <div class="item-card ${isSelected ? 'selected' : ''}" data-row="${item.rowIndex}" data-nama="${escapeHtml(item.namaBarang)}">
        <div class="item-thumb">${renderItemThumbHtml(item.linkGambar)}</div>
        <div class="item-card-info">
          ${kodeText ? `<div class="item-card-code">${escapeHtml(kodeText)}</div>` : ''}
          <div class="item-card-name">${escapeHtml(item.namaBarang)}</div>
          <div class="item-card-satuan">${escapeHtml(metaLine)}</div>
        </div>
        <div class="item-card-status">
          ${isSelected ? '<span class="item-check-circle">&#10003;</span>' : ''}
        </div>
      </div>
    `;
  }

  function updateItemCardSelectionUI(prevItem, nextItem) {
    const listEl = $('items-list');
    function setCardSelected(item, selected) {
      if (!item || !listEl) return;
      const cards = listEl.querySelectorAll('.item-card[data-row="' + item.rowIndex + '"]');
      cards.forEach(function (card) {
        if (card.dataset.nama === item.namaBarang) {
          card.classList.toggle('selected', selected);
          const statusEl = card.querySelector('.item-card-status');
          if (statusEl) {
            statusEl.innerHTML = selected ? '<span class="item-check-circle">&#10003;</span>' : '';
          }
        }
      });
    }
    if (prevItem) setCardSelected(prevItem, false);
    if (nextItem) setCardSelected(nextItem, true);
  }

  function disconnectItemsObserver() {
    if (itemsObserver) {
      itemsObserver.disconnect();
      itemsObserver = null;
    }
  }

  function appendNextItemsBatch() {
    const listEl = $('items-list');
    if (!listEl) return;
    const oldFooter = $('items-load-more-wrap');
    if (oldFooter) oldFooter.remove();
    disconnectItemsObserver();

    const start = state.renderedItemsCount;
    const total = state.filteredItems.length;
    if (start >= total) return;

    const end = Math.min(start + ITEMS_BATCH_SIZE, total);
    let html = '';
    for (let i = start; i < end; i++) {
      html += buildItemCardHtml(state.filteredItems[i]);
    }
    listEl.insertAdjacentHTML('beforeend', html);
    state.renderedItemsCount = end;

    if (end < total) {
      const remaining = total - end;
      const nextBatch = Math.min(ITEMS_BATCH_SIZE, remaining);
      listEl.insertAdjacentHTML(
        'beforeend',
        '<div class="list-load-more-wrap" id="items-load-more-wrap">' +
          '<button type="button" class="btn-load-more-batch" id="btn-load-more-items">' +
            'Tampilkan ' + nextBatch + ' barang lagi (' + remaining.toLocaleString('id-ID') + ' tersisa)' +
          '</button>' +
        '</div>'
      );
      const wrap = $('items-load-more-wrap');
      const btn = $('btn-load-more-items');
      if (btn) {
        btn.addEventListener('click', appendNextItemsBatch);
      }
      if (wrap && typeof IntersectionObserver === 'function') {
        const scrollRoot = listEl.closest('.cari-list-body');
        itemsObserver = new IntersectionObserver(function (entries) {
          if (entries.some(function (en) { return en.isIntersecting; })) {
            appendNextItemsBatch();
          }
        }, { root: scrollRoot || null, rootMargin: '180px' });
        itemsObserver.observe(wrap);
      }
    }
  }

  function renderItemsList(reset) {
    const listEl = $('items-list');
    $('items-count-badge').textContent = state.filteredItems.length.toLocaleString('id-ID') + ' Barang';

    if (state.filteredItems.length === 0) {
      disconnectItemsObserver();
      state.renderedItemsCount = 0;
      listEl.innerHTML = `
        <div class="empty-state-box">
          <strong>Belum ada barang ditemukan</strong>
          <span>Tambahkan barang baru melalui menu Pengaturan di bawah.</span>
        </div>
      `;
      $('btn-pilih-barang').disabled = !state.selectedItem;
      return;
    }

    if (reset !== false) {
      disconnectItemsObserver();
      listEl.innerHTML = '';
      state.renderedItemsCount = 0;
      const scrollBody = listEl.closest('.cari-list-body');
      if (scrollBody) scrollBody.scrollTop = 0;
    }

    appendNextItemsBatch();
    $('btn-pilih-barang').disabled = !state.selectedItem;
  }

  /* =========================================================
     STEP 2: INPUT QTY (ANGKA ONLY) & KETERANGAN AUTO-GROW
     ========================================================= */
  function goToInputQty() {
    if (!state.selectedItem) {
      showToast('Pilih barang terlebih dahulu.', 'error');
      return;
    }

    const item = state.selectedItem;
    const kodeClean = String(item.kodeBarang || '').trim();
    const satuanClean = String(item.satuan || '').trim();
    const qtySistem = Number(item.qtySistem || 0);
    $('selected-item-thumb').innerHTML = renderItemThumbHtml(item.linkGambar);
    $('selected-item-row-badge').textContent = kodeClean ? ('Kode : ' + kodeClean) : ('Item #' + Math.max(1, item.rowIndex));
    $('selected-item-name').textContent = item.namaBarang;
    $('selected-item-satuan').textContent =
      'Satuan : ' + (satuanClean || '-') +
      (qtySistem > 0 ? ('  •  Stok : ' + qtySistem.toLocaleString('id-ID')) : '');
    $('label-jumlah-barang').textContent = 'Jumlah Barang';

    $('input-qty-value').value = '';
    const ketEl = $('input-keterangan');
    ketEl.value = '';
    autoResizeTextarea(ketEl);
    clearPendingPhoto();

    navigateTo('input-qty');
    setTimeout(function () {
      $('input-qty-value').focus();
    }, 180);
  }

  function autoResizeTextarea(el) {
    el.style.height = 'auto';
    el.style.height = Math.max(44, el.scrollHeight) + 'px';
  }

  function sanitizeDigitsOnly(inputEl) {
    const cleaned = String(inputEl.value || '').replace(/[^0-9]/g, '');
    if (inputEl.value !== cleaned) {
      inputEl.value = cleaned;
    }
  }

  function clearPendingPhoto() {
    state.pendingPhoto = null;
    $('input-foto-opname').value = '';
    $('input-foto-galeri').value = '';
    $('photo-empty-state').classList.remove('hidden');
    $('photo-preview-state').classList.add('hidden');
    $('photo-preview-img').src = '';
  }

  async function handlePhotoSelected(file) {
    if (!file) return;
    try {
      showToast('Memproses foto...', '');
      const compressed = await window.StockApi.compressImageFile(file, 1024, 0.72);
      state.pendingPhoto = compressed;
      $('photo-preview-img').src = compressed.dataUrl;
      $('photo-meta-name').textContent = compressed.name;
      $('photo-meta-size').textContent = compressed.sizeKb + ' KB • Siap unggah';
      $('photo-empty-state').classList.add('hidden');
      $('photo-preview-state').classList.remove('hidden');
    } catch (err) {
      showToast(err.message || 'Gagal memproses foto.', 'error');
    }
  }

  async function handleSaveOpname(e) {
    e.preventDefault();
    if (!hasValidUserName()) {
      showToast('Ganti nama default Operator di Pengaturan terlebih dahulu.', 'error');
      openUserNameRequiredModal();
      return;
    }
    if (state.isSaving || !state.selectedItem) return;

    const rawQty = $('input-qty-value').value.trim();
    if (!rawQty || !/^[0-9]+$/.test(rawQty)) {
      showToast('Masukkan jumlah Qty berupa angka.', 'error');
      $('input-qty-value').focus();
      return;
    }

    const qtyVal = Number(rawQty);
    const keterangan = $('input-keterangan').value.trim();
    const btn = $('btn-simpan-data');

    state.isSaving = true;
    btn.disabled = true;
    btn.classList.remove('is-saved');
    btn.classList.add('is-saving');

    try {
      const res = await window.StockApi.saveOpname({
        kodeBarang: state.selectedItem.kodeBarang || '',
        namaBarang: state.selectedItem.namaBarang,
        satuan: state.selectedItem.satuan,
        qty: qtyVal,
        keterangan: keterangan,
        inputBy: getUserName(),
        photoBase64: state.pendingPhoto ? state.pendingPhoto.dataUrl : '',
        photoMimeType: state.pendingPhoto ? state.pendingPhoto.mimeType : ''
      });

      const saved = res.data || {};
      $('saved-subtitle').textContent = 'Stok Opname untuk ' + saved.namaBarang + ' telah tercatat.';
      $('saved-no').textContent = saved.no || '-';
      if (saved.kodeBarang) {
        $('saved-kode-row').classList.remove('hidden');
        $('saved-kode').textContent = saved.kodeBarang;
      } else {
        $('saved-kode-row').classList.add('hidden');
      }
      $('saved-nama').textContent = saved.namaBarang || '-';
      $('saved-qty').textContent = (saved.qty !== undefined ? saved.qty : qtyVal) + (state.selectedItem.satuan ? (' ' + state.selectedItem.satuan) : '');
      $('saved-waktu').textContent = saved.tanggalInput || '-';

      if (saved.linkFoto) {
        $('saved-foto-row').classList.remove('hidden');
        $('saved-foto-link').innerHTML = `<a href="${escapeHtml(saved.linkFoto)}" target="_blank" rel="noopener">Lihat Foto di Drive</a>`;
      } else {
        $('saved-foto-row').classList.add('hidden');
      }

      if (res.photoWarning) {
        showToast(res.photoWarning, 'error');
      }

      // Optimistic cache update agar Report langsung terbaru di posisi paling atas
      if (saved && saved.namaBarang) {
        state.results.unshift(saved);
        state.resultsSummary.totalItem = state.results.length;
        state.resultsSummary.totalQty = Number(state.resultsSummary.totalQty || 0) + Number(saved.qty || 0);
        CacheStore.set(RESULTS_CACHE_KEY, { items: state.results, summary: state.resultsSummary });
      }

      // Morph dari spinner ke lingkaran hijau ceklis
      btn.classList.remove('is-saving');
      btn.classList.add('is-saved');

      setTimeout(function () {
        clearPendingPhoto();
        state.selectedItem = null;
        navigateTo('saved');
        btn.classList.remove('is-saved');
        btn.disabled = false;
        state.isSaving = false;
      }, 450);
    } catch (err) {
      btn.classList.remove('is-saving', 'is-saved');
      btn.disabled = false;
      state.isSaving = false;
      showToast('Gagal menyimpan: ' + err.message, 'error');
    }
  }

  /* =========================================================
     SCREEN 7: REPORT / HASIL STOK OPNAME (DELTA SYNC + RENDER BERTAHAP)
     ========================================================= */
  let resultsObserver = null;

  function sortResultsNewestFirst(list) {
    return (list || []).slice().sort(function (a, b) {
      const idDiff = Number(b.id || b.rowIndex || 0) - Number(a.id || a.rowIndex || 0);
      if (idDiff !== 0) return idDiff;
      return Number(b.no || 0) - Number(a.no || 0);
    });
  }

  function computeResultsSummary(list) {
    let totalQty = 0;
    for (let i = 0; i < list.length; i++) {
      const q = Number(list[i].qty || 0);
      if (!isNaN(q)) totalQty += q;
    }
    return { totalItem: list.length, totalQty: totalQty };
  }

  function applyResultsHeaderSummary() {
    $('hasil-total-item').textContent = Number(state.resultsSummary.totalItem || 0).toLocaleString('id-ID') + ' Barang';
    $('hasil-total-qty').textContent = Number(state.resultsSummary.totalQty || 0).toLocaleString('id-ID') + ' Unit';
  }

  function setResultsLoadingMessage(text) {
    const tbody = $('results-tbody');
    if (tbody && state.results.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:#64748B;">' + escapeHtml(text) + '</td></tr>';
    }
  }

  function patchRecentPhotos(recentPhotos) {
    if (!Array.isArray(recentPhotos) || recentPhotos.length === 0 || state.results.length === 0) {
      return false;
    }
    const photoMap = new Map();
    for (let i = 0; i < recentPhotos.length; i++) {
      photoMap.set(Number(recentPhotos[i].id), String(recentPhotos[i].linkFoto || ''));
    }
    let changed = false;
    const limit = Math.min(state.results.length, 40);
    for (let i = 0; i < limit; i++) {
      const row = state.results[i];
      const rid = Number(row.id || row.rowIndex);
      if (photoMap.has(rid)) {
        const nextFoto = photoMap.get(rid);
        if (String(row.linkFoto || '') !== nextFoto) {
          row.linkFoto = nextFoto;
          changed = true;
        }
      }
    }
    return changed;
  }

  async function loadResultsFromServer(silent) {
    const tbody = $('results-tbody');
    if (state.results.length === 0) {
      const cached = await CacheStore.get(RESULTS_CACHE_KEY, null);
      if (cached && Array.isArray(cached.items) && state.results.length === 0) {
        state.results = sortResultsNewestFirst(cached.items);
        state.resultsSummary = cached.summary || computeResultsSummary(state.results);
        if (!silent) {
          applyResultsHeaderSummary();
          applyResultsSearch();
        }
      } else if (!silent && state.results.length === 0) {
        setResultsLoadingMessage('Memuat hasil Stok Opname...');
      }
    } else if (!silent) {
      state.results = sortResultsNewestFirst(state.results);
      applyResultsHeaderSummary();
      applyResultsSearch();
    }

    if (state.isSyncingResults) return;
    state.isSyncingResults = true;

    try {
      const localCount = state.results.length;
      const localMaxId = getMaxId(state.results);
      const meta = await window.StockApi.fetchResultsSyncMeta();

      // 1. Jika di server kosong (0 baris), langsung kosongkan cache tanpa tarik data
      if (meta.totalCount === 0) {
        if (localCount > 0 || !silent) {
          state.results = [];
          state.resultsSummary = { totalItem: 0, totalQty: 0 };
          await CacheStore.set(RESULTS_CACHE_KEY, { items: [], summary: state.resultsSummary });
          applyResultsHeaderSummary();
          applyResultsSearch();
        }
        return;
      }

      // 2. Jika jumlah baris & ID terbaru sama persis -> hemat kuota, cek perubahan foto terbaru saja
      if (localCount > 0 && meta.totalCount !== null && meta.totalCount === localCount && meta.latestId === localMaxId) {
        const photoUpdated = patchRecentPhotos(meta.recentPhotos);
        if (photoUpdated) {
          await CacheStore.set(RESULTS_CACHE_KEY, { items: state.results, summary: state.resultsSummary });
          if (state.currentScreen === 'hasil') {
            applyResultsSearch();
          }
        }
        return;
      }

      // 3. Jika hanya ada tambahan baris baru -> tarik delta (id > localMaxId) saja
      if (localCount > 0 && meta.totalCount !== null && meta.totalCount > localCount && meta.latestId > localMaxId) {
        const deltaRows = await window.StockApi.fetchResultsSince(localMaxId);
        const seen = new Set();
        for (let i = 0; i < state.results.length; i++) {
          seen.add(Number(state.results[i].id || state.results[i].rowIndex));
        }
        const uniqueDelta = deltaRows.filter(function (row) {
          return !seen.has(Number(row.id || row.rowIndex));
        });
        const merged = sortResultsNewestFirst(uniqueDelta.concat(state.results));
        if (merged.length === meta.totalCount) {
          state.results = merged;
          patchRecentPhotos(meta.recentPhotos);
          state.resultsSummary = computeResultsSummary(merged);
          await CacheStore.set(RESULTS_CACHE_KEY, { items: state.results, summary: state.resultsSummary });
          applyResultsHeaderSummary();
          applyResultsSearch();
          return;
        }
      }

      // 4. Penarikan penuh bertahap 1.000 baris/batch (awal buka, ada penghapusan, atau reset)
      const res = await window.StockApi.fetchResults(function (loaded, total) {
        if (!silent && state.results.length === 0) {
          const totalText = total ? (' / ' + Number(total).toLocaleString('id-ID')) : '';
          setResultsLoadingMessage('Memuat hasil (' + Number(loaded).toLocaleString('id-ID') + totalText + ')...');
        }
      });
      const sortedItems = sortResultsNewestFirst(res.items || []);
      state.results = sortedItems;
      state.resultsSummary = res.summary || computeResultsSummary(sortedItems);
      await CacheStore.set(RESULTS_CACHE_KEY, { items: state.results, summary: state.resultsSummary });

      applyResultsHeaderSummary();
      applyResultsSearch();
    } catch (err) {
      if (state.results.length === 0 && !silent) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#DC2626;">Gagal memuat hasil: ${escapeHtml(err.message)}</td></tr>`;
      }
    } finally {
      state.isSyncingResults = false;
    }
  }

  function applyResultsSearch() {
    const q = ($('search-hasil-input').value || '').trim().toLowerCase();
    if (!q) {
      state.filteredResults = state.results;
    } else {
      state.filteredResults = state.results.filter(function (row) {
        return (
          String(row.no || '').toLowerCase().indexOf(q) > -1 ||
          String(row.kodeBarang || '').toLowerCase().indexOf(q) > -1 ||
          String(row.namaBarang || '').toLowerCase().indexOf(q) > -1 ||
          String(row.tanggalInput || '').toLowerCase().indexOf(q) > -1 ||
          String(row.inputBy || '').toLowerCase().indexOf(q) > -1
        );
      });
    }
    renderResultsTable(true);
  }

  function buildResultRowHtml(row, idx) {
    const hasPhoto = Boolean(row.linkFoto);
    const shortDate = String(row.tanggalInput || '').split(' ')[0] || '-';
    const inputByText = String(row.inputBy || '').trim() || '-';
    const kodeText = String(row.kodeBarang || '').trim();
    return `
      <tr data-idx="${idx}">
        <td class="col-no">${escapeHtml(row.no)}</td>
        <td class="col-tgl">${escapeHtml(shortDate)}</td>
        <td>
          <div class="nama-cell-wrap">
            <div class="nama-cell-text">
              ${kodeText ? `<span class="kode-mini-badge">${escapeHtml(kodeText)}</span>` : ''}
              <span>${escapeHtml(row.namaBarang)}</span>
            </div>
            ${hasPhoto ? '<span class="foto-mini-badge" title="Ada Lampiran Foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></span>' : ''}
          </div>
        </td>
        <td class="col-qty">${Number(row.qty || 0).toLocaleString('id-ID')}</td>
        <td class="col-input">${escapeHtml(inputByText)}</td>
      </tr>
    `;
  }

  function disconnectResultsObserver() {
    if (resultsObserver) {
      resultsObserver.disconnect();
      resultsObserver = null;
    }
  }

  function appendNextResultsBatch(customLimit) {
    const tbody = $('results-tbody');
    if (!tbody) return;
    const oldRow = $('results-load-more-row');
    if (oldRow) oldRow.remove();
    disconnectResultsObserver();

    const start = state.renderedResultsCount;
    const total = state.filteredResults.length;
    if (start >= total) return;

    const batchSize = customLimit || RESULTS_BATCH_SIZE;
    const end = Math.min(start + batchSize, total);
    let html = '';
    for (let i = start; i < end; i++) {
      html += buildResultRowHtml(state.filteredResults[i], i);
    }
    tbody.insertAdjacentHTML('beforeend', html);
    state.renderedResultsCount = end;

    if (end < total) {
      const remaining = total - end;
      const nextBatch = Math.min(RESULTS_BATCH_SIZE, remaining);
      tbody.insertAdjacentHTML(
        'beforeend',
        '<tr class="results-load-more-row" id="results-load-more-row">' +
          '<td colspan="5">' +
            '<button type="button" class="btn-load-more-batch" id="btn-load-more-results">' +
              'Tampilkan ' + nextBatch + ' baris lagi (' + remaining.toLocaleString('id-ID') + ' tersisa)' +
            '</button>' +
          '</td>' +
        '</tr>'
      );
      const sentinelRow = $('results-load-more-row');
      if (sentinelRow && typeof IntersectionObserver === 'function') {
        const scrollRoot = tbody.closest('.results-table-card');
        resultsObserver = new IntersectionObserver(function (entries) {
          if (entries.some(function (en) { return en.isIntersecting; })) {
            appendNextResultsBatch();
          }
        }, { root: scrollRoot || null, rootMargin: '220px' });
        resultsObserver.observe(sentinelRow);
      }
    }
  }

  function renderResultsTable(reset) {
    const tbody = $('results-tbody');
    if (state.filteredResults.length === 0) {
      disconnectResultsObserver();
      state.renderedResultsCount = 0;
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:26px;color:#64748B;">Belum ada data hasil Stok Opname.</td></tr>';
      return;
    }

    if (reset !== false) {
      disconnectResultsObserver();
      tbody.innerHTML = '';
      state.renderedResultsCount = 0;
      const scrollCard = tbody.closest('.results-table-card');
      if (scrollCard) scrollCard.scrollTop = 0;
    }

    appendNextResultsBatch();
  }

  function ensureResultsRenderedForPrint() {
    const maxPrintRows = 2000;
    const targetCount = Math.min(state.filteredResults.length, maxPrintRows);
    if (state.renderedResultsCount < targetCount) {
      appendNextResultsBatch(targetCount - state.renderedResultsCount);
    }
    if (state.filteredResults.length > maxPrintRows) {
      showToast('Menampilkan 2.000 baris terbaru untuk cetak (gunakan Download Excel untuk semua data).', '');
    }
  }

  function openResultDetailModal(row) {
    state.modalRowIndex = row.rowIndex;
    state.modalRowItem = row;
    let photoHtml = '<span style="color:#64748B;">Tidak ada lampiran foto</span>';
    if (row.linkFoto) {
      photoHtml = `<a href="${escapeHtml(row.linkFoto)}" target="_blank" rel="noopener" style="color:#1D6FE2;font-weight:700;">Buka Foto di Google Drive &rsaquo;</a>`;
    }

    $('modal-detail-body').innerHTML = `
      <div><strong>No:</strong> ${escapeHtml(row.no)}</div>
      <div><strong>Tanggal Input:</strong> ${escapeHtml(row.tanggalInput)}</div>
      <div><strong>Kode Barang:</strong> ${escapeHtml(row.kodeBarang || '-')}</div>
      <div><strong>Nama Barang:</strong> ${escapeHtml(row.namaBarang)}</div>
      <div><strong>Qty:</strong> ${escapeHtml(row.qty)} ${escapeHtml(row.satuan || '')}</div>
      <div><strong>Diinput Oleh:</strong> ${escapeHtml(row.inputBy || '-')}</div>
      <div><strong>Keterangan:</strong> ${escapeHtml(row.keterangan || '-')}</div>
      <div><strong>Dokumentasi Foto:</strong><br/>${photoHtml}</div>
    `;

    $('btn-modal-delete').classList.remove('hidden');
    $('detail-modal').classList.remove('hidden');
  }

  function closeDetailModal() {
    $('detail-modal').classList.add('hidden');
    state.modalRowIndex = null;
    state.modalRowItem = null;
  }

  function openDeleteRowModal() {
    if (!state.modalRowIndex) return;
    const item = state.modalRowItem;
    if (item && item.namaBarang) {
      $('delete-row-desc').innerHTML =
        'Data <strong>' + escapeHtml(item.namaBarang) + '</strong> (Qty: <strong>' +
        escapeHtml(item.qty) + '</strong>) akan dihapus. Lanjutkan?';
    } else {
      $('delete-row-desc').textContent = 'Baris data ini akan dihapus permanen. Lanjutkan?';
    }
    $('delete-row-confirm-modal').classList.remove('hidden');
  }

  function closeDeleteRowModal() {
    $('delete-row-confirm-modal').classList.add('hidden');
  }

  async function handleConfirmDeleteRow() {
    if (!state.modalRowIndex) return;
    const rowIndex = state.modalRowIndex;
    const btn = $('btn-confirm-delete-row');
    const cancelBtn = $('btn-cancel-delete-row');
    btn.disabled = true;
    cancelBtn.disabled = true;
    btn.innerHTML = '<span class="btn-loading-dots" aria-label="Menghapus"><span></span><span></span><span></span></span>';

    try {
      await window.StockApi.deleteResult(rowIndex);
      state.results = state.results.filter(function (r) { return Number(r.rowIndex) !== Number(rowIndex); });
      state.resultsSummary.totalItem = state.results.length;
      state.resultsSummary.totalQty = state.results.reduce(function (acc, r) { return acc + Number(r.qty || 0); }, 0);
      await CacheStore.set(RESULTS_CACHE_KEY, { items: state.results, summary: state.resultsSummary });
      closeDeleteRowModal();
      closeDetailModal();
      showToast('Baris data berhasil dihapus.', 'success');
      loadResultsFromServer();
    } catch (err) {
      showToast('Gagal menghapus: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      cancelBtn.disabled = false;
      btn.textContent = 'Ya, Hapus';
    }
  }

  function buildExcelResumeWorkbook(source, includeDetailSheet) {
    // Resume / Rekap total Qty & gabungan Keterangan berdasarkan Kode & Nama Barang
    const groupedMap = new Map();
    source.forEach(function (item) {
      const displayCode = String(item.kodeBarang || '').trim();
      const displayName = String(item.namaBarang || '').trim();
      if (!displayName) return;
      const key = (displayCode.toLowerCase() + '||' + displayName.toLowerCase());
      const qty = Number(item.qty || 0);
      const ket = String(item.keterangan || '').trim();

      if (groupedMap.has(key)) {
        const existing = groupedMap.get(key);
        existing.qty += isNaN(qty) ? 0 : qty;
        if (ket && existing.kets.indexOf(ket) === -1) {
          existing.kets.push(ket);
        }
      } else {
        groupedMap.set(key, {
          kodeBarang: displayCode,
          namaBarang: displayName,
          qty: isNaN(qty) ? 0 : qty,
          kets: ket ? [ket] : []
        });
      }
    });

    const rows = [];
    let no = 1;
    groupedMap.forEach(function (entry) {
      rows.push({
        'No': no++,
        'Kode Barang': entry.kodeBarang || '-',
        'Nama Barang': entry.namaBarang,
        'Qty': entry.qty,
        'Keterangan': entry.kets.join('; ')
      });
    });

    const worksheet = XLSX.utils.json_to_sheet(rows, {
      header: ['No', 'Kode Barang', 'Nama Barang', 'Qty', 'Keterangan']
    });
    worksheet['!cols'] = [{ wch: 8 }, { wch: 18 }, { wch: 36 }, { wch: 12 }, { wch: 30 }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Resume_Stok_Opname_KP5');

    if (includeDetailSheet) {
      const chronological = source.slice().sort(function (a, b) {
        return (Number(a.no || 0) - Number(b.no || 0)) || (Number(a.id || 0) - Number(b.id || 0));
      });
      const detailRows = chronological.map(function (it) {
        return {
          'Tanggal Input': it.tanggalInput || '',
          'No': it.no,
          'Kode Barang': it.kodeBarang || '-',
          'Nama Barang': it.namaBarang,
          'Qty': Number(it.qty || 0),
          'Satuan': it.satuan || '',
          'Diinput Oleh': it.inputBy || '-',
          'Keterangan': it.keterangan || '',
          'Link Foto': it.linkFoto || ''
        };
      });
      const detailSheet = XLSX.utils.json_to_sheet(detailRows);
      detailSheet['!cols'] = [
        { wch: 20 }, { wch: 8 }, { wch: 18 }, { wch: 32 },
        { wch: 10 }, { wch: 12 }, { wch: 18 }, { wch: 24 }, { wch: 40 }
      ];
      XLSX.utils.book_append_sheet(workbook, detailSheet, 'Detail_Inputan_KP5');
    }

    return { workbook: workbook, resumeCount: rows.length };
  }

  function saveWorkbookFile(workbook, filename) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveBase64File === 'function') {
      const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
      window.AndroidBridge.saveBase64File(
        base64,
        filename,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      return true;
    }

    const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
    return true;
  }

  function makeDateTimeStamp() {
    const now = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return (
      now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate()) + '_' +
      p(now.getHours()) + p(now.getMinutes()) + p(now.getSeconds())
    );
  }

  function exportResultsToExcel() {
    const source = state.filteredResults.length > 0 ? state.filteredResults : state.results;
    if (!source || source.length === 0) {
      showToast('Belum ada data untuk diexport.', 'error');
      return;
    }

    if (typeof XLSX === 'undefined') {
      showToast('Library Excel belum termuat. Periksa koneksi internet.', 'error');
      return;
    }

    const built = buildExcelResumeWorkbook(source, false);
    saveWorkbookFile(built.workbook, 'Resume_Stok_Opname_KP5_' + makeDateTimeStamp() + '.xlsx');
    showToast('Resume Excel berhasil diunduh (' + built.resumeCount + ' barang).', 'success');
  }

  async function openResetConfirmModal() {
    if (!canResetOpname(getUserName())) return;
    const modal = $('reset-confirm-modal');
    const descEl = modal.querySelector('.reset-modal-desc');
    const confirmBtn = $('btn-confirm-reset');
    const cancelBtn = $('btn-cancel-reset');

    state.pendingBackupItems = [];
    descEl.innerHTML = 'Memeriksa data tersimpan...';
    confirmBtn.classList.remove('hidden');
    confirmBtn.disabled = true;
    cancelBtn.textContent = 'Batal';
    modal.classList.remove('hidden');

    try {
      const latest = await window.StockApi.fetchResults();
      const items = latest.items || [];
      state.pendingBackupItems = items;

      if (items.length > 0) {
        descEl.innerHTML =
          'Ditemukan <strong>' + items.length + ' data</strong> hasil stok opname. ' +
          'File Excel akan <strong>otomatis diunduh</strong> sebagai cadangan sebelum data dibersihkan. Lanjutkan?';
        confirmBtn.classList.remove('hidden');
        confirmBtn.disabled = false;
        cancelBtn.textContent = 'Batal';
      } else {
        descEl.innerHTML = 'Saat ini belum ada data hasil stok opname yang tersimpan (0 data).';
        confirmBtn.classList.add('hidden');
        cancelBtn.textContent = 'Tutup';
      }
    } catch (err) {
      descEl.innerHTML = 'Gagal memeriksa data: ' + escapeHtml(err.message);
      confirmBtn.classList.add('hidden');
      cancelBtn.textContent = 'Tutup';
    }
  }

  function closeResetConfirmModal() {
    $('reset-confirm-modal').classList.add('hidden');
  }

  async function handleConfirmBackupAndReset() {
    const btn = $('btn-confirm-reset');
    const cancelBtn = $('btn-cancel-reset');
    const items = state.pendingBackupItems || [];

    // Jalankan download secara sinkron tepat saat klik agar tidak diblokir browser mobile
    let didDownload = false;
    if (items.length > 0) {
      if (typeof XLSX === 'undefined') {
        showToast('Library Excel belum siap. Periksa koneksi internet.', 'error');
        return;
      }
      const built = buildExcelResumeWorkbook(items, true);
      didDownload = saveWorkbookFile(built.workbook, 'Backup_Stok_Opname_KP5_' + makeDateTimeStamp() + '.xlsx');
    }

    btn.disabled = true;
    cancelBtn.disabled = true;
    btn.innerHTML = '<span class="btn-loading-dots" aria-label="Memuat"><span></span><span></span><span></span></span>';

    try {
      if (items.length > 0) {
        await window.StockApi.resetResults();
      }

      state.results = [];
      state.filteredResults = [];
      state.pendingBackupItems = [];
      state.resultsSummary = { totalItem: 0, totalQty: 0 };
      await CacheStore.set(RESULTS_CACHE_KEY, { items: [], summary: state.resultsSummary });

      closeResetConfirmModal();
      showToast(
        didDownload ? 'Backup Excel terunduh & data berhasil direset!' : 'Belum ada data untuk di-backup.',
        'success'
      );
    } catch (err) {
      showToast('Gagal reset data: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      cancelBtn.disabled = false;
      btn.textContent = 'Ya, Backup & Reset';
    }
  }

  /* =========================================================
     INIT & EVENT LISTENERS
     ========================================================= */
  function injectIllustrations() {
    $('welcome-logo').innerHTML = SVG.brandLogo;
    $('tentang-logo').innerHTML = SVG.brandLogo;
    $('welcome-forklift-bg').innerHTML = SVG.warehouseForkliftBg;
    $('home-forklift-bg').innerHTML = SVG.warehouseForkliftBg;
    $('kpi-warehouse-icon').innerHTML = SVG.kpiWarehouse;
    $('kpi-box-icon').innerHTML = SVG.cardboardBox;
    $('selesai-illustration').innerHTML = SVG.selesaiIllustration;
  }

  function bindEvents() {
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigateTo(btn.dataset.nav);
      });
    });

    // Bottom Navigation Bar
    $('bottom-nav').querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const tab = btn.dataset.tab;
        if (tab === 'cari-barang') {
          state.selectedItem = null;
        }
        navigateTo(tab);
      });
    });

    // Tombol Masuk dengan animasi motor
    $('btn-masuk-app').addEventListener('click', handleMorphEnter);

    // Home actions
    $('btn-mulai-opname').addEventListener('click', function () {
      state.selectedItem = null;
      navigateTo('cari-barang');
    });

    // Step 1: Cari Barang (Event delegation untuk performa cepat)
    $('items-list').addEventListener('click', function (e) {
      const card = e.target.closest('.item-card');
      if (!card) return;
      const row = Number(card.dataset.row);
      const nama = card.dataset.nama;
      const found = state.items.find(function (it) {
        return it.rowIndex === row && it.namaBarang === nama;
      });
      if (!found) return;

      if (state.selectedItem && state.selectedItem.rowIndex === found.rowIndex && state.selectedItem.namaBarang === found.namaBarang) {
        goToInputQty();
        return;
      }

      const prevSelected = state.selectedItem;
      state.selectedItem = found;
      updateItemCardSelectionUI(prevSelected, found);
      $('btn-pilih-barang').disabled = false;
    });

    $('search-barang-input').addEventListener('input', debounce(applyItemSearch, 120));
    $('clear-search-barang').addEventListener('click', function () {
      $('search-barang-input').value = '';
      applyItemSearch();
    });
    $('btn-pilih-barang').addEventListener('click', goToInputQty);

    // Event delegation untuk tabel hasil Report
    $('results-tbody').addEventListener('click', function (e) {
      if (e.target.closest('#results-load-more-row')) {
        appendNextResultsBatch();
        return;
      }
      const tr = e.target.closest('tr[data-idx]');
      if (!tr) return;
      const idx = Number(tr.dataset.idx);
      const item = state.filteredResults[idx];
      if (item) openResultDetailModal(item);
    });

    // Step 2: Input Qty (Angka saja, tanpa huruf)
    const qtyInput = $('input-qty-value');
    qtyInput.addEventListener('keydown', function (e) {
      const allowedKeys = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End', 'Enter'];
      if (allowedKeys.indexOf(e.key) > -1 || e.ctrlKey || e.metaKey) return;
      if (!/^[0-9]$/.test(e.key)) {
        e.preventDefault();
      }
    });
    qtyInput.addEventListener('input', function () {
      sanitizeDigitsOnly(qtyInput);
    });
    qtyInput.addEventListener('paste', function () {
      setTimeout(function () {
        sanitizeDigitsOnly(qtyInput);
      }, 0);
    });

    // Keterangan auto-grow tanpa scrollbar
    const ketInput = $('input-keterangan');
    ketInput.addEventListener('input', function () {
      autoResizeTextarea(ketInput);
    });

    // Foto Dokumentasi
    $('btn-ambil-kamera').addEventListener('click', function () {
      $('input-foto-opname').click();
    });
    $('btn-pilih-galeri').addEventListener('click', function () {
      $('input-foto-galeri').click();
    });
    $('input-foto-opname').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handlePhotoSelected(e.target.files[0]);
      }
    });
    $('input-foto-galeri').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) {
        handlePhotoSelected(e.target.files[0]);
      }
    });
    $('btn-hapus-foto').addEventListener('click', clearPendingPhoto);
    $('input-qty-form').addEventListener('submit', handleSaveOpname);

    // Screen 7: Report / Hasil Stock Opname
    $('search-hasil-input').addEventListener('input', debounce(applyResultsSearch, 120));
    $('btn-download-excel').addEventListener('click', exportResultsToExcel);
    $('btn-cetak-hasil').addEventListener('click', function () {
      ensureResultsRenderedForPrint();
      $('print-timestamp').textContent = 'Dicetak pada: ' + new Date().toLocaleString('id-ID');
      if (window.AndroidBridge && typeof window.AndroidBridge.printPage === 'function') {
        window.AndroidBridge.printPage();
        return;
      }
      window.print();
    });

    // Modal Detail
    $('btn-close-modal').addEventListener('click', closeDetailModal);
    $('btn-modal-ok').addEventListener('click', closeDetailModal);
    $('detail-modal').addEventListener('click', function (e) {
      if (e.target === $('detail-modal')) closeDetailModal();
    });
    $('btn-modal-delete').addEventListener('click', openDeleteRowModal);
    $('btn-cancel-delete-row').addEventListener('click', closeDeleteRowModal);
    $('delete-row-confirm-modal').addEventListener('click', function (e) {
      if (e.target === $('delete-row-confirm-modal')) closeDeleteRowModal();
    });
    $('btn-confirm-delete-row').addEventListener('click', handleConfirmDeleteRow);

    // Modal Wajib Isi Nama User (Pengganti Default "Operator")
    $('btn-cancel-user-required').addEventListener('click', closeUserNameRequiredModal);
    $('user-name-required-modal').addEventListener('click', function (e) {
      if (e.target === $('user-name-required-modal')) closeUserNameRequiredModal();
    });
    $('btn-go-pengaturan-nama').addEventListener('click', function () {
      closeUserNameRequiredModal();
      navigateTo('pengaturan');
      setTimeout(function () {
        const input = $('setting-user-name');
        if (input) input.focus();
      }, 150);
    });

    function completeSaveMorph(btn, holdMs) {
      btn.classList.remove('is-saving');
      btn.classList.add('is-saved');
      setTimeout(function () {
        btn.classList.remove('is-saved');
        btn.disabled = false;
      }, holdMs || 850);
    }

    // Pengaturan: Simpan Nama User dengan Motion Morphing -> Ceklis
    $('form-user-name').addEventListener('submit', function (e) {
      e.preventDefault();
      const btn = $('btn-submit-user-name');
      if (btn.disabled) return;

      const newName = $('setting-user-name').value.trim().replace(/\s+/g, ' ');
      if (!isCustomUserName(newName)) {
        showToast('Ganti nama default "Operator" dengan nama asli Anda.', 'error');
        $('setting-user-name').focus();
        return;
      }

      btn.disabled = true;
      btn.classList.remove('is-saved');
      btn.classList.add('is-saving');

      setTimeout(function () {
        localStorage.setItem(USER_NAME_KEY, newName);
        applyUserNameToUI();
        completeSaveMorph(btn, 850);
        showToast('Nama User disimpan. Silakan mulai Stock Opname.', 'success');
      }, 280);
    });

    // Pengaturan: Reset Hasil Stok Opname (dengan Validasi Backup)
    $('btn-open-reset-modal').addEventListener('click', openResetConfirmModal);
    $('btn-cancel-reset').addEventListener('click', closeResetConfirmModal);
    $('reset-confirm-modal').addEventListener('click', function (e) {
      if (e.target === $('reset-confirm-modal')) closeResetConfirmModal();
    });
    $('btn-confirm-reset').addEventListener('click', handleConfirmBackupAndReset);

    // Pengaturan: Paksa Kode & Nama Barang selalu HURUF KAPITAL, Qty angka saja
    function bindUppercaseInput(el) {
      if (!el) return;
      el.addEventListener('input', function () {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const upper = el.value.toUpperCase();
        if (el.value !== upper) {
          el.value = upper;
          if (typeof start === 'number' && typeof end === 'number') {
            el.setSelectionRange(start, end);
          }
        }
      });
    }
    bindUppercaseInput($('add-kode-barang'));
    bindUppercaseInput($('add-nama-barang'));

    const addQtyInput = $('add-qty-barang');
    if (addQtyInput) {
      addQtyInput.addEventListener('input', function () {
        sanitizeDigitsOnly(addQtyInput);
      });
    }

    // Pengaturan: Tambah Barang dengan Motion Morphing -> Ceklis
    $('form-add-item').addEventListener('submit', async function (e) {
      e.preventDefault();
      const btn = $('btn-submit-new-item');
      if (btn.disabled) return;

      const kodeBarang = $('add-kode-barang').value.trim().toUpperCase();
      const namaBarang = $('add-nama-barang').value.trim().toUpperCase();
      const rawQtyAwal = $('add-qty-barang').value.trim();
      const qty = rawQtyAwal ? Number(rawQtyAwal) : 0;
      const satuan = $('add-satuan-barang').value.trim();
      const linkGambar = $('add-link-gambar').value.trim();
      if (!namaBarang) {
        showToast('Nama Barang wajib diisi.', 'error');
        $('add-nama-barang').focus();
        return;
      }

      btn.disabled = true;
      btn.classList.remove('is-saved');
      btn.classList.add('is-saving');

      try {
        const added = await window.StockApi.addItem({ kodeBarang, namaBarang, qty, satuan, linkGambar });
        $('add-kode-barang').value = '';
        $('add-nama-barang').value = '';
        $('add-qty-barang').value = '';
        $('add-satuan-barang').value = '';
        $('add-link-gambar').value = '';
        if (added && added.data) {
          state.items.push(added.data);
          state.items = sortItemsList(state.items);
          await CacheStore.set(ITEMS_CACHE_KEY, state.items);
        } else {
          state.items = [];
        }
        completeSaveMorph(btn, 850);
        showToast('Barang berhasil ditambahkan!', 'success');
      } catch (err) {
        btn.classList.remove('is-saving', 'is-saved');
        btn.disabled = false;
        showToast('Gagal menambah barang: ' + err.message, 'error');
      }
    });
    // Bridge tombol Back native Android (kembali ke Home dulu, lalu butuh 2x tekan untuk keluar)
    let lastBackExitAt = 0;
    window.__handleAndroidBack = function () {
      if (!$('user-name-required-modal').classList.contains('hidden')) {
        closeUserNameRequiredModal();
        return 'handled';
      }
      if (!$('delete-row-confirm-modal').classList.contains('hidden')) {
        closeDeleteRowModal();
        return 'handled';
      }
      if (!$('reset-confirm-modal').classList.contains('hidden')) {
        closeResetConfirmModal();
        return 'handled';
      }
      if (!$('detail-modal').classList.contains('hidden')) {
        closeDetailModal();
        return 'handled';
      }
      if (state.currentScreen === 'input-qty') {
        navigateTo('cari-barang');
        return 'handled';
      }
      if (state.currentScreen !== 'home' && state.currentScreen !== 'welcome') {
        navigateTo('home');
        return 'handled';
      }
      const now = Date.now();
      if (now - lastBackExitAt < 2000) {
        return 'exit';
      }
      lastBackExitAt = now;
      showToast('Tekan kembali sekali lagi untuk keluar', '');
      return 'handled';
    };

    window.__checkAppUpdateNow = checkForAppUpdate;

    // Handler tombol Back Browser
    window.addEventListener('popstate', function (e) {
      if (!$('user-name-required-modal').classList.contains('hidden')) {
        closeUserNameRequiredModal();
        window.history.pushState({ screen: state.currentScreen }, '');
        return;
      }
      if (!$('delete-row-confirm-modal').classList.contains('hidden')) {
        closeDeleteRowModal();
        window.history.pushState({ screen: state.currentScreen }, '');
        return;
      }
      if (!$('reset-confirm-modal').classList.contains('hidden')) {
        closeResetConfirmModal();
        window.history.pushState({ screen: state.currentScreen }, '');
        return;
      }

      if (!$('detail-modal').classList.contains('hidden')) {
        closeDetailModal();
        window.history.pushState({ screen: state.currentScreen }, '');
        return;
      }

      if (state.currentScreen === 'input-qty') {
        navigateTo('cari-barang', { fromPopState: true });
        return;
      }

      if (state.currentScreen !== 'home' && state.currentScreen !== 'welcome' && state.currentScreen !== 'splash') {
        const nextScreen = (e.state && e.state.screen) ? e.state.screen : 'home';
        const target = (nextScreen === 'welcome' || nextScreen === 'splash') ? 'home' : nextScreen;
        navigateTo(target, { fromPopState: true });
      }
    });
  }

  /* =========================================================
     AUTO-UPDATE & SERVICE WORKER (PWA)
     ========================================================= */
  const APP_VERSION_KEY = 'so_kp5_app_version_v1';
  let swRegistration = null;
  let isCheckingUpdate = false;
  let pendingAppUpdate = false;
  let pendingRemoteVersion = '';

  function isSafeScreenForReload() {
    const motoStage = $('moto-stage');
    if (state.isSaving || (motoStage && motoStage.classList.contains('driving'))) {
      return false;
    }
    const anyModalOpen =
      !$('detail-modal').classList.contains('hidden') ||
      !$('reset-confirm-modal').classList.contains('hidden') ||
      !$('delete-row-confirm-modal').classList.contains('hidden') ||
      !$('user-name-required-modal').classList.contains('hidden');
    if (anyModalOpen) return false;
    return state.currentScreen === 'welcome' || state.currentScreen === 'home';
  }

  async function applyPendingAppUpdate() {
    if (!pendingAppUpdate || !isSafeScreenForReload()) return;
    pendingAppUpdate = false;
    if (pendingRemoteVersion) {
      localStorage.setItem(APP_VERSION_KEY, pendingRemoteVersion);
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(function (k) { return caches.delete(k); }));
    }
    showToast('Memperbarui ke versi terbaru...', 'success');
    setTimeout(function () {
      window.location.reload();
    }, 500);
  }

  async function fetchRemoteAppVersion() {
    const res = await fetch('./version.json?_chk=' + Date.now(), {
      method: 'GET',
      cache: 'no-store'
    });
    if (!res.ok) return '';
    const json = await res.json();
    return String((json && json.version) || '').trim();
  }

  async function checkForAppUpdate() {
    if (isCheckingUpdate || !navigator.onLine) return;
    if (window.location.protocol === 'file:') return;
    isCheckingUpdate = true;

    try {
      if (swRegistration) {
        swRegistration.update().catch(function () {});
      }

      const remoteVersion = await fetchRemoteAppVersion();
      if (!remoteVersion) return;

      const savedVersion = localStorage.getItem(APP_VERSION_KEY);
      if (!savedVersion) {
        localStorage.setItem(APP_VERSION_KEY, remoteVersion);
        return;
      }

      if (savedVersion !== remoteVersion) {
        pendingRemoteVersion = remoteVersion;
        pendingAppUpdate = true;
        if (isSafeScreenForReload()) {
          await applyPendingAppUpdate();
        }
      }
    } catch (err) {
      // Abaikan saat offline / jaringan tidak stabil
    } finally {
      isCheckingUpdate = false;
    }
  }

  function initServiceWorkerAndAutoUpdate() {
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then(function (reg) {
          swRegistration = reg;
        })
        .catch(function () {});
    }

    setTimeout(checkForAppUpdate, 300);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        checkForAppUpdate();
      }
    });
  }

  function initApp() {
    injectIllustrations();
    bindEvents();
    applyUserNameToUI();
    initServiceWorkerAndAutoUpdate();

    // Preload daftar barang di latar belakang secara hemat kuota (cek meta dulu)
    setTimeout(function () {
      if (navigator.onLine) {
        loadItemsFromServer();
      }
    }, 600);

    if (window.history && window.history.replaceState) {
      window.history.replaceState({ screen: 'welcome' }, '');
    }
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
