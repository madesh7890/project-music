/**
 * V2.0 Advanced Homepage Renderer (Phases 2, 4 & 9)
 * Renders Recently Played, Made For You, Latest Tamil Movies (Auto-Synced), and Popular Artists.
 */

(function initV2Homepage() {
  async function loadV2HomeSections() {
    const container = document.getElementById('v2HomeSections');
    const app = window.musicApp;
    if (!container || !app) return;

    try {
      const [homeRes, recRes] = await Promise.all([
        fetch('/api/home').then(r => r.json()).catch(() => null),
        fetch('/api/home/personalized', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            history: (app.history || []).slice(0, 20),
            favorites: (app.favorites || []).slice(0, 20)
          })
        }).then(r => r.json()).catch(() => null)
      ]);

      container.innerHTML = '';

      // 1. Recently Played Shelf (from user listening history)
      if (Array.isArray(app.history) && app.history.length > 0) {
        const recentSection = buildSongShelfSection(
          '🕒 Recently Played',
          'Jump right back into what you were listening to',
          app.history.slice(0, 12),
          app
        );
        container.appendChild(recentSection);
      }

      // 2. Made For You (Personalised Recommendation Engine)
      if (recRes?.success && Array.isArray(recRes.recommendations) && recRes.recommendations.length > 0) {
        const subtitle = recRes.taste?.topGenres?.length
          ? `Tailored from your ${recRes.taste.topGenres.slice(0, 2).join(' & ')} taste`
          : 'Curated Tamil & trending mix crafted for your listening vibe';
        const recSection = buildSongShelfSection('✨ Made For You', subtitle, recRes.recommendations, app);
        container.appendChild(recSection);
      }

      // 3. Latest Tamil Movies (Auto-Synced Release Detector)
      if (homeRes?.success && Array.isArray(homeRes.latestTamilMovies) && homeRes.latestTamilMovies.length > 0) {
        const moviesSection = document.createElement('section');
        moviesSection.className = 'shelf-section';
        moviesSection.innerHTML = `
          <div class="section-header">
            <div>
              <h2 class="section-title">🎬 Latest Tamil Movies</h2>
              <p class="section-subtitle">Auto-detected new Tamil cinema releases &amp; official soundtracks</p>
            </div>
          </div>
          <div class="shelf-row v2-movies-row"></div>
        `;
        const row = moviesSection.querySelector('.v2-movies-row');
        homeRes.latestTamilMovies.forEach(movie => {
          const card = document.createElement('div');
          card.className = 'song-card v2-movie-card';
          const statusLabel = movie.songsAvailable
            ? `${movie.songCount || movie.songs?.length || ''} Songs Out`
            : movie.soundtrackReleased
              ? 'Soundtrack Out'
              : 'Announced';
          card.innerHTML = `
            <div class="card-cover-wrap">
              <img src="${movie.poster}" alt="${escapeHtml(movie.title)}" loading="lazy">
              <span class="quality-pill">${escapeHtml(statusLabel)}</span>
              <button class="card-play-btn" title="Open Movie Songs">▶</button>
            </div>
            <div class="card-info">
              <h4 class="card-title">${escapeHtml(movie.title)}</h4>
              <p class="card-artist">${escapeHtml(movie.musicDirector || 'Tamil Cinema')} • ${movie.year || '2026'}</p>
            </div>
          `;
          card.addEventListener('click', () => {
            if (Array.isArray(movie.songs) && movie.songs.length > 0) {
              app.playSong(movie.songs[0], movie.songs, 0);
            } else if (app.searchInput) {
              app.searchInput.value = `${movie.title} tamil`;
              app.performSearch(`${movie.title} tamil`);
            }
          });
          row.appendChild(card);
        });
        container.appendChild(moviesSection);
      }

      // 4. Popular Artists Row
      if (homeRes?.success && Array.isArray(homeRes.popularArtists) && homeRes.popularArtists.length > 0) {
        const artistSection = document.createElement('section');
        artistSection.className = 'shelf-section';
        artistSection.innerHTML = `
          <div class="section-header">
            <div>
              <h2 class="section-title">🎤 Popular Tamil Artists &amp; Composers</h2>
              <p class="section-subtitle">Tap any maestro or hitmaker to stream their full collection</p>
            </div>
          </div>
          <div class="shelf-row v2-artists-row"></div>
        `;
        const row = artistSection.querySelector('.v2-artists-row');
        homeRes.popularArtists.forEach(artist => {
          const card = document.createElement('div');
          card.className = 'v2-artist-circle-card';
          card.innerHTML = `
            <img src="${artist.image}" alt="${escapeHtml(artist.name)}" loading="lazy">
            <h4>${escapeHtml(artist.name)}</h4>
            <span>${escapeHtml(artist.role)}</span>
          `;
          card.addEventListener('click', () => {
            if (app.searchInput) app.searchInput.value = artist.query;
            app.performSearch(artist.query);
          });
          row.appendChild(card);
        });
        container.appendChild(artistSection);
      }
    } catch (e) {
      console.warn('V2 Homepage sections warning:', e);
    }
  }

  function buildSongShelfSection(title, subtitle, songs, app) {
    const sec = document.createElement('section');
    sec.className = 'shelf-section';
    sec.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">${title}</h2>
          <p class="section-subtitle">${subtitle}</p>
        </div>
      </div>
      <div class="shelf-row"></div>
    `;
    const row = sec.querySelector('.shelf-row');
    songs.forEach(song => {
      if (song && app.createSongCard) {
        row.appendChild(app.createSongCard(song, songs));
      }
    });
    return sec;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(loadV2HomeSections, 450);
  });
})();
