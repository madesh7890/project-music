/**
 * V2.0 Genre Explorer Module (Phase 6)
 */

(function initV2Genres() {
  let activeGenre = 'Tamil Kuthu';

  async function initGenreButtons() {
    const bar = document.getElementById('genresFilterBar');
    if (!bar) return;
    try {
      const res = await fetch('/api/genres');
      const data = await res.json();
      if (!data.success || !Array.isArray(data.genres)) return;

      bar.innerHTML = '';
      data.genres.forEach(genre => {
        const btn = document.createElement('button');
        btn.className = `v2-pill-btn ${genre === activeGenre ? 'active' : ''}`;
        btn.textContent = genre;
        btn.addEventListener('click', () => {
          activeGenre = genre;
          bar.querySelectorAll('.v2-pill-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          loadGenreSongs();
        });
        bar.appendChild(btn);
      });
    } catch (e) {}
  }

  async function loadGenreSongs() {
    const grid = document.getElementById('genresSongsGrid');
    const status = document.getElementById('genresStatusText');
    const app = window.musicApp;
    if (!grid || !status || !app) return;

    status.textContent = `Loading ${activeGenre} tracks...`;
    grid.innerHTML = '';

    try {
      const res = await fetch(`/api/genres/${encodeURIComponent(activeGenre)}?language=tamil`);
      const data = await res.json();
      const songs = data.songs || [];
      if (songs.length === 0) {
        status.textContent = `No tracks found for ${activeGenre}.`;
        return;
      }
      status.textContent = `${songs.length} classified "${activeGenre}" Tamil tracks`;
      songs.forEach(song => grid.appendChild(app.createSongCard(song, songs)));
    } catch (e) {
      status.textContent = 'Error loading genre songs.';
    }
  }

  async function openGenresView() {
    window.openV2FeatureView('genresViewSection', 'sidebarGenresBtn');
    const bar = document.getElementById('genresFilterBar');
    if (bar && bar.children.length === 0) {
      await initGenreButtons();
    }
    loadGenreSongs();
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['sidebarGenresBtn', 'toolGenresBtn'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', openGenresView);
    });
    const closeBtn = document.getElementById('closeGenresBtn');
    if (closeBtn) closeBtn.addEventListener('click', () => window.musicApp?.switchView('home'));
  });
})();
