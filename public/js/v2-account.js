/**
 * V2.0 Cloud Synchronization & Navigation Helpers (Phase 15)
 */

window.hideV2FeatureViews = function hideV2FeatureViews() {
  ['yearwiseViewSection', 'genresViewSection', 'youtubeViewSection'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
};

window.openV2FeatureView = function openV2FeatureView(sectionId, sidebarBtnId) {
  window.hideV2FeatureViews();
  ['homeView', 'searchResultsSection', 'customView'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  if (sidebarBtnId) {
    const btn = document.getElementById(sidebarBtnId);
    if (btn) btn.classList.add('active');
  }
  const target = document.getElementById(sectionId);
  if (target) target.style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

(function initV2AccountSync() {
  function getSessionToken() {
    try {
      const raw = localStorage.getItem('music_auth_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.token || null;
    } catch (e) {
      return null;
    }
  }

  async function pullCloudLibrary() {
    const token = getSessionToken();
    if (!token || !window.musicApp) return;
    try {
      const res = await fetch('/api/v2/user/sync', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.success) return;

      const app = window.musicApp;
      if (Array.isArray(data.favorites) && data.favorites.length > 0 && (!app.favorites || app.favorites.length === 0)) {
        app.favorites = data.favorites;
        localStorage.setItem('music_favorites', JSON.stringify(data.favorites));
        app.updateFavoritesCount && app.updateFavoritesCount();
      }
      if (Array.isArray(data.history) && data.history.length > 0 && (!app.history || app.history.length === 0)) {
        app.history = data.history;
        localStorage.setItem('music_history', JSON.stringify(data.history));
      }
    } catch (e) {}
  }

  async function pushCloudLibrary() {
    const token = getSessionToken();
    if (!token || !window.musicApp) return;
    try {
      const app = window.musicApp;
      await fetch('/api/v2/user/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          favorites: app.favorites || [],
          playlists: app.playlists || [],
          history: app.history || []
        })
      });
    } catch (e) {}
  }

  window.v2SyncCloudLibrary = pushCloudLibrary;

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(pullCloudLibrary, 1200);
    setInterval(pushCloudLibrary, 90000);
  });
})();
