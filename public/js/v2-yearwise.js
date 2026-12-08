/**
 * V2.0 Year-wise Tamil Songs Catalogue Module (Phase 5)
 * Supports 2026..2020, 2010-2019, 2000-2009, 1990-1999, 1980-1989, 1970-1979 & Unverified,
 * with genre/category subcategories and pagination.
 */

(function initV2Yearwise() {
  let activeYearId = '2026';
  let activeSubcat = 'All';
  let currentPage = 1;
  let loadedSongs = [];

  async function initBuckets() {
    const bucketsBar = document.getElementById('yearwiseBucketsBar');
    const subcatsBar = document.getElementById('yearwiseSubcatsBar');
    if (!bucketsBar || !subcatsBar) return;

    try {
      const res = await fetch('/api/yearwise');
      const data = await res.json();
      if (!data.success) return;

      bucketsBar.innerHTML = '';
      data.years.forEach(yr => {
        const btn = document.createElement('button');
        btn.className = `v2-pill-btn ${yr.id === activeYearId ? 'active' : ''}`;
        btn.textContent = yr.label;
        btn.addEventListener('click', () => {
          activeYearId = yr.id;
          currentPage = 1;
          bucketsBar.querySelectorAll('.v2-pill-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          loadYearSongs(false);
        });
        bucketsBar.appendChild(btn);
      });

      subcatsBar.innerHTML = '';
      data.subcategories.forEach(sub => {
        const btn = document.createElement('button');
        btn.className = `v2-pill-btn v2-sub-btn ${sub === activeSubcat ? 'active' : ''}`;
        btn.textContent = sub;
        btn.addEventListener('click', () => {
          activeSubcat = sub;
          currentPage = 1;
          subcatsBar.querySelectorAll('.v2-pill-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          loadYearSongs(false);
        });
        subcatsBar.appendChild(btn);
      });
    } catch (e) {
      console.warn('Yearwise init error:', e);
    }
  }

  async function loadYearSongs(append = false) {
    const grid = document.getElementById('yearwiseSongsGrid');
    const status = document.getElementById('yearwiseStatusText');
    const moreWrap = document.getElementById('yearwiseLoadMoreWrap');
    const app = window.musicApp;
    if (!grid || !status || !app) return;

    status.textContent = `Loading verified ${activeYearId} (${activeSubcat}) Tamil tracks...`;
    if (!append) {
      grid.innerHTML = '';
      loadedSongs = [];
    }

    try {
      const url = `/api/yearwise/${encodeURIComponent(activeYearId)}?subcategory=${encodeURIComponent(activeSubcat)}&page=${currentPage}&limit=16`;
      const res = await fetch(url);
      const data = await res.json();

      if (!data.success || !Array.isArray(data.songs) || data.songs.length === 0) {
        if (!append) {
          status.textContent = `No verified songs found for ${activeYearId} (${activeSubcat}). Try "All" or another year.`;
        }
        if (moreWrap) moreWrap.style.display = 'none';
        return;
      }

      loadedSongs = append ? [...loadedSongs, ...data.songs] : data.songs;
      status.textContent = `Showing ${loadedSongs.length} verified Tamil songs • Year: ${data.label} • Category: ${activeSubcat}`;

      data.songs.forEach(song => {
        grid.appendChild(app.createSongCard(song, loadedSongs));
      });

      if (moreWrap) {
        moreWrap.style.display = data.songs.length >= 8 ? 'flex' : 'none';
      }
    } catch (e) {
      status.textContent = 'Error loading year-wise Tamil songs.';
    }
  }

  async function openYearwiseView() {
    window.openV2FeatureView('yearwiseViewSection', 'sidebarYearwiseBtn');
    const bucketsBar = document.getElementById('yearwiseBucketsBar');
    if (bucketsBar && bucketsBar.children.length === 0) {
      await initBuckets();
    }
    loadYearSongs(false);
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['sidebarYearwiseBtn', 'toolYearwiseBtn'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', openYearwiseView);
    });
    const closeBtn = document.getElementById('closeYearwiseBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => window.musicApp?.switchView('home'));

    const moreBtn = document.getElementById('yearwiseLoadMoreBtn');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        currentPage += 1;
        loadYearSongs(true);
      });
    }
  });
})();
