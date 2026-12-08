/**
 * V2.0 Dedicated YouTube Official Music Video Discovery Module (Phase 7)
 * Strictly separated from audio catalogue results & plays via official YouTube embed.
 */

(function initV2YouTube() {
  async function searchYouTube(query) {
    const grid = document.getElementById('ytResultsGrid');
    const status = document.getElementById('ytStatusText');
    if (!grid || !status) return;

    const cleanQ = (query || 'Tamil new movie video songs 2026').trim();
    status.textContent = `Searching YouTube for "${cleanQ}"...`;
    grid.innerHTML = '';

    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(cleanQ)}&limit=16`);
      const data = await res.json();

      if (!data.configured) {
        status.innerHTML = `⚠️ ${data.message || 'YouTube API key not configured yet.'}`;
        return;
      }

      const items = data.results || [];
      if (items.length === 0) {
        status.textContent = `No YouTube music videos found for "${cleanQ}".`;
        return;
      }

      status.textContent = `Showing ${items.length} official music videos for "${cleanQ}"`;
      items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'yt-video-card';
        card.innerHTML = `
          <div class="yt-thumb-wrap">
            <img src="${item.thumbnail}" alt="${escapeHtml(item.title)}" loading="lazy">
            ${item.isOfficialLabel ? '<span class="yt-official-badge">OFFICIAL LABEL</span>' : ''}
            <button class="yt-play-overlay" title="Play Video">▶</button>
          </div>
          <div class="yt-card-meta">
            <h4 class="yt-video-title">${escapeHtml(item.title)}</h4>
            <p class="yt-channel-name">${escapeHtml(item.channelTitle)}</p>
          </div>
        `;
        card.addEventListener('click', () => openEmbeddedPlayer(item));
        grid.appendChild(card);
      });
    } catch (e) {
      status.textContent = 'Failed to fetch YouTube results.';
    }
  }

  function openEmbeddedPlayer(item) {
    const container = document.getElementById('ytPlayerContainer');
    const iframe = document.getElementById('ytEmbedIframe');
    const titleEl = document.getElementById('ytNowPlayingTitle');
    if (!container || !iframe) return;

    if (window.musicApp?.audio && !window.musicApp.audio.paused) {
      window.musicApp.audio.pause();
    }
    iframe.src = item.embedUrl;
    if (titleEl) titleEl.textContent = `${item.title} • ${item.channelTitle}`;
    container.style.display = 'block';
    container.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeEmbeddedPlayer() {
    const container = document.getElementById('ytPlayerContainer');
    const iframe = document.getElementById('ytEmbedIframe');
    if (iframe) iframe.src = '';
    if (container) container.style.display = 'none';
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openYouTubeView() {
    window.openV2FeatureView('youtubeViewSection', 'sidebarYouTubeBtn');
    const grid = document.getElementById('ytResultsGrid');
    if (grid && grid.children.length === 0) {
      searchYouTube('Tamil new movie video songs 2026');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['sidebarYouTubeBtn', 'toolYouTubeBtn'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener('click', openYouTubeView);
    });
    const closeView = document.getElementById('closeYouTubeBtn');
    if (closeView) {
      closeView.addEventListener('click', () => {
        closeEmbeddedPlayer();
        window.musicApp?.switchView('home');
      });
    }
    const closePlayer = document.getElementById('ytClosePlayerBtn');
    if (closePlayer) closePlayer.addEventListener('click', closeEmbeddedPlayer);

    const searchBtn = document.getElementById('ytSearchBtn');
    const searchInput = document.getElementById('ytSearchInput');
    if (searchBtn && searchInput) {
      searchBtn.addEventListener('click', () => searchYouTube(searchInput.value));
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchYouTube(searchInput.value);
      });
    }
  });
})();
