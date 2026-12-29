(function (global) {
  'use strict';

  /**
   * Main Application Controller (Strict ES5)
   */
  var currentProfileId = 1;
  var currentFilterType = '';
  var currentProvider = 'hdplay4u';
  var currentSeason = 1;
  var currentEpisode = 1;
  var currentHeroMovie = null;
  var currentModalMovie = null;
  var lastScrollY = 0;
  var searchTimer = null;

  function loadSeasonEpisodes(tvId, seasonNumber, fallbackCount, movieObj) {
    var epList = document.getElementById('modal-episode-list');
    if (!epList) return;
    epList.innerHTML = '';

    var loadingMsg = document.createElement('div');
    loadingMsg.className = 'episode-overview';
    loadingMsg.appendChild(document.createTextNode('Loading episodes...'));
    epList.appendChild(loadingMsg);

    global.AppHttp.request(
      'GET',
      '/api/tv/' + encodeURIComponent(tvId) + '/season/' + encodeURIComponent(seasonNumber),
      null,
      function (err, data) {
        epList.innerHTML = '';
        var eps = (!err && data && data.episodes && data.episodes.length) ? data.episodes : [];
        if (eps.length === 0) {
          var count = fallbackCount || 10;
          for (var j = 1; j <= count; j++) {
            eps.push({ episodeNumber: j, name: 'Episode ' + j, overview: '', stillUrl: '' });
          }
        }

        var fallbackThumb = (movieObj && (movieObj.backdropUrl || movieObj.posterUrl)) || '/assets/posters/default.svg';
        currentEpisode = eps[0] ? eps[0].episodeNumber : 1;

        for (var i = 0; i < eps.length; i++) {
          (function (ep, idx) {
            var item = document.createElement('div');
            item.className = 'episode-item' + (idx === 0 ? ' is-active' : '');
            item.setAttribute('tabindex', '0');
            item.setAttribute('data-nav', 'episode-item');

            var thumb = document.createElement('img');
            thumb.className = 'episode-thumb';
            thumb.loading = 'lazy';
            thumb.decoding = 'async';
            thumb.src = ep.stillUrl || fallbackThumb;
            thumb.alt = ep.name;

            var info = document.createElement('div');
            info.className = 'episode-info';

            var title = document.createElement('h4');
            title.className = 'episode-title';
            var label = ep.episodeNumber + '. ' + ep.name + (ep.runtime ? ' (' + ep.runtime + 'm)' : '');
            title.appendChild(document.createTextNode(label));

            var desc = document.createElement('p');
            desc.className = 'episode-overview';
            desc.appendChild(document.createTextNode(ep.overview || ''));

            info.appendChild(title);
            info.appendChild(desc);
            item.appendChild(thumb);
            item.appendChild(info);

            item.onclick = function () {
              currentEpisode = ep.episodeNumber;
              var allItems = epList.querySelectorAll('.episode-item');
              for (var k = 0; k < allItems.length; k++) {
                global.AppUtil.removeClass(allItems[k], 'is-active');
              }
              global.AppUtil.addClass(item, 'is-active');
              if (currentModalMovie) {
                startPlayback(currentModalMovie, false);
              }
            };

            epList.appendChild(item);
          })(eps[i], i);
        }
      }
    );
  }

  function setupEpisodePicker(movie) {
    var picker = document.getElementById('modal-episode-picker');
    var seasonSelect = document.getElementById('modal-season-select');
    if (!picker || !seasonSelect) return;

    if (movie.type !== 'tvshow') {
      global.AppUtil.addClass(picker, 'is-hidden');
      currentSeason = 1;
      currentEpisode = 1;
      return;
    }

    var seasons = (movie.seasons && movie.seasons.length)
      ? movie.seasons
      : [{ seasonNumber: 1, name: 'Season 1', episodeCount: 10 }];

    seasonSelect.innerHTML = '';
    for (var i = 0; i < seasons.length; i++) {
      var opt = document.createElement('option');
      opt.value = String(seasons[i].seasonNumber);
      opt.setAttribute('data-count', String(seasons[i].episodeCount || 10));
      opt.appendChild(document.createTextNode('S' + seasons[i].seasonNumber + ' — ' + seasons[i].name));
      seasonSelect.appendChild(opt);
    }

    currentSeason = parseInt(seasonSelect.value, 10) || 1;
    currentEpisode = 1;
    global.AppUtil.removeClass(picker, 'is-hidden');
    loadSeasonEpisodes(movie.id, currentSeason, seasons[0].episodeCount, movie);
  }
  function setProvider(provider) {
    if (provider === 'vidrift') currentProvider = 'vidrift';
    else if (provider === 'bingebang') currentProvider = 'bingebang';
    else if (provider === 'vidsrc') currentProvider = 'vidsrc';
    else currentProvider = 'hdplay4u';

    var hdBtn = document.getElementById('modal-prov-hdplay4u');
    var vrBtn = document.getElementById('modal-prov-vidrift');
    var bbBtn = document.getElementById('modal-prov-bingebang');
    var vsBtn = document.getElementById('modal-prov-vidsrc');
    if (hdBtn) {
      if (currentProvider === 'hdplay4u') global.AppUtil.addClass(hdBtn, 'is-active');
      else global.AppUtil.removeClass(hdBtn, 'is-active');
    }
    if (vrBtn) {
      if (currentProvider === 'vidrift') global.AppUtil.addClass(vrBtn, 'is-active');
      else global.AppUtil.removeClass(vrBtn, 'is-active');
    }
    if (bbBtn) {
      if (currentProvider === 'bingebang') global.AppUtil.addClass(bbBtn, 'is-active');
      else global.AppUtil.removeClass(bbBtn, 'is-active');
    }
    if (vsBtn) {
      if (currentProvider === 'vidsrc') global.AppUtil.addClass(vsBtn, 'is-active');
      else global.AppUtil.removeClass(vsBtn, 'is-active');
    }
  }

  function setActiveNav(btnId) {
    var ids = ['btn-home', 'btn-movies', 'btn-tvshows'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (!el) continue;
      if (ids[i] === btnId) {
        global.AppUtil.addClass(el, 'is-active');
      } else {
        global.AppUtil.removeClass(el, 'is-active');
      }
    }
  }

  function renderHero(movie) {
    currentHeroMovie = movie;
    var banner = document.getElementById('hero-banner');
    var titleEl = document.getElementById('hero-title');
    var metaEl = document.getElementById('hero-meta');
    var descEl = document.getElementById('hero-desc');
    var playBtn = document.getElementById('hero-play-btn');

    if (!movie) {
      titleEl.innerHTML = 'No Movies Found';
      metaEl.innerHTML = '';
      descEl.innerHTML = '';
      return;
    }

    banner.style.backgroundImage = 'url("' + movie.backdropUrl + '")';
    titleEl.innerHTML = '';
    titleEl.appendChild(document.createTextNode(movie.title));

    var metaParts = [];
    if (movie.year) metaParts.push(movie.year);
    if (movie.genres && movie.genres.length) metaParts.push(movie.genres.join(' / '));
    if (movie.duration) metaParts.push(global.AppUtil.formatTime(movie.duration));
    metaEl.innerHTML = metaParts.join('  •  ');

    descEl.innerHTML = '';
    descEl.appendChild(document.createTextNode(movie.description || ''));

    if (movie.timeline && !movie.timeline.completed && movie.timeline.currentTime > 5) {
      playBtn.innerHTML = 'Resume (' + global.AppUtil.formatTime(movie.timeline.currentTime) + ')';
    } else {
      playBtn.innerHTML = 'Play';
    }
  }

  function createMovieCard(movie) {
    var card = document.createElement('div');
    card.className = 'movie-card';
    card.setAttribute('tabindex', '0');
    card.setAttribute('data-nav', 'card');

    var posterWrap = document.createElement('div');
    posterWrap.className = 'card-poster-wrap';

    var img = document.createElement('img');
    img.className = 'card-poster';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = movie.posterUrl;
    img.alt = movie.title;
    posterWrap.appendChild(img);

    if (movie.timeline && movie.timeline.currentTime > 5 && !movie.timeline.completed) {
      var dur = movie.timeline.duration || movie.duration || 0;
      var pct = dur > 0 ? Math.min(100, Math.round((movie.timeline.currentTime / dur) * 100)) : 25;
      var track = document.createElement('div');
      track.className = 'card-progress-track';
      var fill = document.createElement('div');
      fill.className = 'card-progress-fill';
      fill.style.width = pct + '%';
      track.appendChild(fill);
      posterWrap.appendChild(track);
    }

    var body = document.createElement('div');
    body.className = 'card-body';

    var title = document.createElement('h4');
    title.className = 'card-title';
    title.appendChild(document.createTextNode(movie.title));

    var meta = document.createElement('p');
    meta.className = 'card-meta';
    var metaText = (movie.year || '') + (movie.genres && movie.genres.length ? ' • ' + movie.genres[0] : '');
    meta.appendChild(document.createTextNode(metaText));

    body.appendChild(title);
    body.appendChild(meta);
    card.appendChild(posterWrap);
    card.appendChild(body);

    card.onclick = function () {
      openDetailModal(movie.id);
    };

    return card;
  }

  var rowArrowUpdaters = [];

  function smoothScrollLeft(trackEl, targetLeft, durationMs, onDone) {
    var startLeft = trackEl.scrollLeft;
    var delta = targetLeft - startLeft;
    if (Math.abs(delta) < 2) {
      trackEl.scrollLeft = targetLeft;
      if (onDone) onDone();
      return;
    }

    var startTime = new Date().getTime();
    var dur = durationMs || 320;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };

    function step() {
      var elapsed = new Date().getTime() - startTime;
      var t = Math.min(1, elapsed / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      trackEl.scrollLeft = startLeft + delta * eased;
      if (t < 1) {
        raf(step);
      } else {
        trackEl.scrollLeft = targetLeft;
        if (onDone) onDone();
      }
    }

    raf(step);
  }

  function attachCarouselArrows(carouselWrap, trackEl) {
    var existing = carouselWrap.querySelectorAll('.row-arrow');
    for (var k = 0; k < existing.length; k++) {
      carouselWrap.removeChild(existing[k]);
    }

    var leftBtn = document.createElement('button');
    leftBtn.type = 'button';
    leftBtn.className = 'row-arrow row-arrow-left is-hidden';
    leftBtn.setAttribute('data-nav', 'arrow-left');
    leftBtn.setAttribute('aria-label', 'Scroll left');
    leftBtn.innerHTML = '&lsaquo;';

    var rightBtn = document.createElement('button');
    rightBtn.type = 'button';
    rightBtn.className = 'row-arrow row-arrow-right is-hidden';
    rightBtn.setAttribute('data-nav', 'arrow-right');
    rightBtn.setAttribute('aria-label', 'Scroll right');
    rightBtn.innerHTML = '&rsaquo;';

    function updateArrows() {
      var maxScroll = trackEl.scrollWidth - trackEl.clientWidth;
      if (maxScroll <= 4) {
        global.AppUtil.addClass(leftBtn, 'is-hidden');
        global.AppUtil.addClass(rightBtn, 'is-hidden');
        return;
      }
      if (trackEl.scrollLeft > 4) {
        global.AppUtil.removeClass(leftBtn, 'is-hidden');
      } else {
        global.AppUtil.addClass(leftBtn, 'is-hidden');
      }
      if (trackEl.scrollLeft < maxScroll - 4) {
        global.AppUtil.removeClass(rightBtn, 'is-hidden');
      } else {
        global.AppUtil.addClass(rightBtn, 'is-hidden');
      }
    }

    leftBtn.onclick = function () {
      var step = Math.max(224, Math.floor(trackEl.clientWidth * 0.75));
      var target = Math.max(0, trackEl.scrollLeft - step);
      smoothScrollLeft(trackEl, target, 320, updateArrows);
    };

    rightBtn.onclick = function () {
      var step = Math.max(224, Math.floor(trackEl.clientWidth * 0.75));
      var maxScroll = Math.max(0, trackEl.scrollWidth - trackEl.clientWidth);
      var target = Math.min(maxScroll, trackEl.scrollLeft + step);
      smoothScrollLeft(trackEl, target, 320, updateArrows);
    };

    trackEl._updateArrows = updateArrows;
    rowArrowUpdaters.push(updateArrows);

    if (trackEl.addEventListener) {
      trackEl.addEventListener('scroll', updateArrows, false);

      // Basic touch swipe/slide helper for mobile & older touch WebViews
      var touchStartX = 0;
      var touchStartY = 0;
      var touchStartScroll = 0;
      var isHorizontalSwipe = false;

      trackEl.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartScroll = trackEl.scrollLeft;
        isHorizontalSwipe = false;
      }, false);

      trackEl.addEventListener('touchmove', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        var dx = touchStartX - e.touches[0].clientX;
        var dy = touchStartY - e.touches[0].clientY;
        if (!isHorizontalSwipe && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
          isHorizontalSwipe = true;
        }
        if (isHorizontalSwipe) {
          trackEl.scrollLeft = touchStartScroll + dx;
          updateArrows();
        }
      }, false);
    }

    carouselWrap.appendChild(leftBtn);
    carouselWrap.appendChild(rightBtn);
    setTimeout(updateArrows, 0);
  }

  function renderRows(rows) {
    var container = document.getElementById('rows-container');
    container.innerHTML = '';
    rowArrowUpdaters = [];

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row.items || row.items.length === 0) continue;

      var rowEl = document.createElement('div');
      rowEl.className = 'movie-row';

      var heading = document.createElement('h3');
      heading.className = 'row-title';
      heading.appendChild(document.createTextNode(row.title));

      var carousel = document.createElement('div');
      carousel.className = 'row-carousel';

      var track = document.createElement('div');
      track.className = 'row-track';

      for (var j = 0; j < row.items.length; j++) {
        track.appendChild(createMovieCard(row.items[j]));
      }

      carousel.appendChild(track);
      rowEl.appendChild(heading);
      rowEl.appendChild(carousel);
      container.appendChild(rowEl);

      attachCarouselArrows(carousel, track);
    }
  }

  function renderHomeData(data) {
    if (!data) return;
    var serverRows = data.rows || [];
    var rows = [];
    for (var r = 0; r < serverRows.length; r++) {
      if (serverRows[r].id === 'continue-watching' || serverRows[r].id === 'because-you-watched') {
        continue;
      }
      rows.push(serverRows[r]);
    }
    renderHero(data.hero);
    renderRows(rows);
  }

  function loadHome() {
    global.AppUtil.addClass(document.getElementById('search-status'), 'is-hidden');
    global.AppUtil.removeClass(document.getElementById('hero-banner'), 'is-hidden');

    var url = '/api/home?profileId=' + encodeURIComponent(currentProfileId);
    if (currentFilterType) {
      url += '&type=' + encodeURIComponent(currentFilterType);
    }

    global.AppHttp.request('GET', url, null, function (err, data) {
      if (err || !data) {
        document.getElementById('hero-title').innerHTML = 'Unable to load catalog';
        document.getElementById('hero-desc').innerHTML = '';
        document.getElementById('hero-desc').appendChild(
          document.createTextNode(err && err.message ? err.message : 'Unknown error')
        );
        return;
      }

      renderHomeData(data);
    });
  }

  function runSearch(query) {
    var q = String(query || '').trim();
    if (!q) {
      loadHome();
      return;
    }

    global.AppUtil.addClass(document.getElementById('hero-banner'), 'is-hidden');
    var statusEl = document.getElementById('search-status');
    statusEl.innerHTML = '';
    statusEl.appendChild(document.createTextNode('Searching for "' + q + '"...'));
    global.AppUtil.removeClass(statusEl, 'is-hidden');

    var searchUrl = '/api/search?profileId=' + encodeURIComponent(currentProfileId) + '&q=' + encodeURIComponent(q);
    if (currentFilterType) {
      searchUrl += '&type=' + encodeURIComponent(currentFilterType);
    }

    global.AppHttp.request(
      'GET',
      searchUrl,
      null,
      function (err, data) {
        if (err || !data) return;
        statusEl.innerHTML = '';
        statusEl.appendChild(document.createTextNode('Search results for "' + q + '" (' + data.results.length + ')'));
        renderRows([{ id: 'search-results', title: 'Matches', items: data.results }]);
      }
    );
  }

  function openDetailModal(movieId) {
    global.AppHttp.request(
      'GET',
      '/api/movies/' + encodeURIComponent(movieId) + '?profileId=' + encodeURIComponent(currentProfileId),
      null,
      function (err, data) {
        if (err || !data || !data.movie) return;
        var m = data.movie;
        currentModalMovie = m;

        document.getElementById('modal-poster').src = m.posterUrl;
        document.getElementById('modal-title').innerHTML = '';
        document.getElementById('modal-title').appendChild(document.createTextNode(m.title));

        var metaParts = [];
        if (m.year) metaParts.push(m.year);
        if (m.genres && m.genres.length) metaParts.push(m.genres.join(', '));
        if (m.duration) metaParts.push(global.AppUtil.formatTime(m.duration));
        document.getElementById('modal-meta').innerHTML = metaParts.join('  •  ');

        document.getElementById('modal-desc').innerHTML = '';
        document.getElementById('modal-desc').appendChild(document.createTextNode(m.description || ''));

        var credits = [];
        if (m.director) credits.push('Director: ' + m.director);
        if (m.cast && m.cast.length) credits.push('Cast: ' + m.cast.join(', '));
        document.getElementById('modal-credits').innerHTML = credits.join('  |  ');

        setupEpisodePicker(m);

        var resumeBox = document.getElementById('modal-resume-info');
        var playBtn = document.getElementById('modal-play-btn');
        var restartBtn = document.getElementById('modal-restart-btn');

        if (m.timeline && !m.timeline.completed && m.timeline.currentTime > 5) {
          resumeBox.innerHTML = 'Saved timeline: ' + global.AppUtil.formatTime(m.timeline.currentTime) +
            ' / ' + global.AppUtil.formatTime(m.timeline.duration || m.duration);
          global.AppUtil.removeClass(resumeBox, 'is-hidden');
          global.AppUtil.removeClass(restartBtn, 'is-hidden');
          playBtn.innerHTML = 'Resume';
        } else {
          global.AppUtil.addClass(resumeBox, 'is-hidden');
          global.AppUtil.addClass(restartBtn, 'is-hidden');
          playBtn.innerHTML = 'Play';
        }

        var simList = document.getElementById('modal-similar-list');
        var simCarousel = document.getElementById('modal-similar-carousel');
        simList.innerHTML = '';
        simList.scrollLeft = 0;
        var similar = data.similar || [];
        for (var i = 0; i < similar.length; i++) {
          simList.appendChild(createMovieCard(similar[i]));
        }

        global.AppUtil.removeClass(document.getElementById('detail-modal'), 'is-hidden');
        attachCarouselArrows(simCarousel, simList);
        global.AppNav.setFocus(playBtn);

        // Pre-resolve stream URL while user views modal so clicking Play starts immediately
        if (m.type === 'movie') {
          global.AppHttp.request(
            'GET',
            '/api/play/' + encodeURIComponent(m.id) + '?provider=' + encodeURIComponent(currentProvider),
            null,
            function (pErr, pData) {
              if (!pErr && pData && pData.streamUrl && currentModalMovie && currentModalMovie.id === m.id) {
                currentModalMovie.streamUrl = pData.streamUrl;
                currentModalMovie.streamType = pData.streamType || 'embed';
                currentModalMovie._resolvedProvider = currentProvider;
              }
            }
          );
        }
      }
    );
  }

  function closeDetailModal() {
    global.AppUtil.addClass(document.getElementById('detail-modal'), 'is-hidden');
    currentModalMovie = null;
  }

  function clearHomeAndModalDom() {
    var rowsEl = document.getElementById('rows-container');
    if (rowsEl) rowsEl.innerHTML = '';
    var banner = document.getElementById('hero-banner');
    if (banner) banner.style.backgroundImage = 'none';
    var heroTitle = document.getElementById('hero-title');
    if (heroTitle) heroTitle.innerHTML = '';
    var heroMeta = document.getElementById('hero-meta');
    if (heroMeta) heroMeta.innerHTML = '';
    var heroDesc = document.getElementById('hero-desc');
    if (heroDesc) heroDesc.innerHTML = '';
    var simList = document.getElementById('modal-similar-list');
    if (simList) simList.innerHTML = '';
    var epList = document.getElementById('modal-episode-list');
    if (epList) epList.innerHTML = '';
    var modalPoster = document.getElementById('modal-poster');
    if (modalPoster) modalPoster.removeAttribute('src');
    currentHeroMovie = null;
    currentModalMovie = null;
    rowArrowUpdaters = [];
  }

  function startPlayback(movie, fromZero) {
    var mainView = document.getElementById('main-view');
    var topbar = document.getElementById('topbar');
    var searchVal = document.getElementById('search-input').value.trim();

    lastScrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
    closeDetailModal();
    clearHomeAndModalDom();

    if (mainView) global.AppUtil.addClass(mainView, 'is-hidden');
    if (topbar) global.AppUtil.addClass(topbar, 'is-hidden');

    global.AppPlayer.open(movie, currentProfileId, fromZero, function () {
      if (mainView) global.AppUtil.removeClass(mainView, 'is-hidden');
      if (topbar) global.AppUtil.removeClass(topbar, 'is-hidden');
      if (searchVal) {
        runSearch(searchVal);
      } else {
        loadHome();
      }
      setTimeout(function () {
        window.scrollTo(0, lastScrollY);
      }, 200);
    }, currentProvider, currentSeason, currentEpisode);
  }

  function init() {
    if (document.addEventListener) {
      document.addEventListener('contextmenu', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        return false;
      }, false);

      document.addEventListener('keydown', function (evt) {
        var e = evt || window.event;
        var key = e.keyCode || e.which;
        var ctrlOrMeta = Boolean(e.ctrlKey || e.metaKey);

        if (
          key === 123 ||
          (ctrlOrMeta && e.shiftKey && (key === 73 || key === 74 || key === 67)) ||
          (e.metaKey && e.altKey && (key === 73 || key === 74 || key === 67 || key === 85)) ||
          (ctrlOrMeta && (key === 85 || key === 83))
        ) {
          if (e.preventDefault) e.preventDefault();
          return false;
        }
      }, false);
    } else {
      document.oncontextmenu = function () { return false; };
    }

    global.AppPlayer.init();

    global.AppNav.init({
      onBack: function () {
        if (global.AppPlayer.isOpen()) {
          global.AppPlayer.close();
          return;
        }
        var modal = document.getElementById('detail-modal');
        if (modal.className.indexOf('is-hidden') === -1) {
          closeDetailModal();
          return;
        }
        var searchInput = document.getElementById('search-input');
        if (searchInput.value) {
          searchInput.value = '';
          loadHome();
        }
      },
      onMediaKey: function (keyCode) {
        global.AppPlayer.handleMediaKey(keyCode);
      }
    });

    document.getElementById('btn-home').onclick = function () {
      currentFilterType = '';
      setActiveNav('btn-home');
      document.getElementById('search-input').value = '';
      loadHome();
    };

    document.getElementById('btn-movies').onclick = function () {
      currentFilterType = 'movie';
      setActiveNav('btn-movies');
      document.getElementById('search-input').value = '';
      loadHome();
    };

    document.getElementById('btn-tvshows').onclick = function () {
      currentFilterType = 'tvshow';
      setActiveNav('btn-tvshows');
      document.getElementById('search-input').value = '';
      loadHome();
    };

    document.getElementById('hero-play-btn').onclick = function () {
      if (currentHeroMovie) startPlayback(currentHeroMovie, false);
    };

    document.getElementById('hero-info-btn').onclick = function () {
      if (currentHeroMovie) openDetailModal(currentHeroMovie.id);
    };

    document.getElementById('modal-close-btn').onclick = closeDetailModal;
    document.getElementById('modal-backdrop').onclick = closeDetailModal;

    document.getElementById('modal-prov-hdplay4u').onclick = function () {
      setProvider('hdplay4u');
    };

    document.getElementById('modal-prov-vidrift').onclick = function () {
      setProvider('vidrift');
    };

    document.getElementById('modal-prov-bingebang').onclick = function () {
      setProvider('bingebang');
    };

    document.getElementById('modal-prov-vidsrc').onclick = function () {
      setProvider('vidsrc');
    };

    document.getElementById('modal-season-select').onchange = function () {
      currentSeason = parseInt(this.value, 10) || 1;
      var selectedOpt = this.options[this.selectedIndex];
      var count = selectedOpt ? parseInt(selectedOpt.getAttribute('data-count'), 10) : 10;
      if (currentModalMovie) {
        loadSeasonEpisodes(currentModalMovie.id, currentSeason, count, currentModalMovie);
      }
    };

    document.getElementById('modal-play-btn').onclick = function () {
      if (currentModalMovie) startPlayback(currentModalMovie, false);
    };

    document.getElementById('modal-restart-btn').onclick = function () {
      if (currentModalMovie) startPlayback(currentModalMovie, true);
    };

    var searchInput = document.getElementById('search-input');
    searchInput.onkeyup = function () {
      var val = searchInput.value;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        runSearch(val);
      }, 300);
    };

    if (window.addEventListener) {
      window.addEventListener('resize', function () {
        for (var r = 0; r < rowArrowUpdaters.length; r++) {
          rowArrowUpdaters[r]();
        }
      }, false);

      window.addEventListener('scroll', function () {
        var topbar = document.getElementById('topbar');
        var y = window.pageYOffset || document.documentElement.scrollTop || 0;
        if (y > 20) {
          global.AppUtil.addClass(topbar, 'is-scrolled');
        } else {
          global.AppUtil.removeClass(topbar, 'is-scrolled');
        }
      }, false);
    }

    loadHome();
  }

  if (document.addEventListener) {
    document.addEventListener('DOMContentLoaded', init, false);
  } else {
    window.onload = init;
  }
})(window);

