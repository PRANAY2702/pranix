(function (global) {
  'use strict';

  /**
   * Legacy-compatible Video Player + BingeAPI Embed + Timeline Sync (Strict ES5)
   * - Supports BingeAPI iframe embeds (https://bingeapi.com/docs/) with postMessage progress tracking
   * - Supports native HLS on Safari/Tizen/webOS and progressive hls.js
   * - Falls back to direct MP4 playback
   * - Syncs watch timeline every 10s, on pause/seek/end, and on page unload
   */
  var overlayEl = null;
  var videoEl = null;
  var embedEl = null;
  var bottomBarEl = null;
  var titleEl = null;
  var toastEl = null;
  var progressWrapEl = null;
  var progressFillEl = null;
  var timeLabelEl = null;
  var playPauseBtn = null;
  var osdEl = null;

  var activeMovie = null;
  var activeProfileId = 1;
  var activeProvider = 'hdplay4u';
  var activeSeason = 1;
  var activeEpisode = 1;
  var isEmbedMode = false;
  var embedElapsedSeconds = 0;
  var embedDurationSeconds = 0;
  var hlsInstance = null;
  var hlsScriptLoading = false;
  var syncTimer = null;
  var toastTimer = null;
  var osdTimer = null;
  var lastSyncedTime = -1;
  var onCloseCallback = null;

  function wakeOsd() {
    if (!osdEl) return;
    global.AppUtil.removeClass(osdEl, 'is-idle');
    if (osdTimer) clearTimeout(osdTimer);
    if (isEmbedMode) return;
    osdTimer = setTimeout(function () {
      if (videoEl && !videoEl.paused && isOpen()) {
        global.AppUtil.addClass(osdEl, 'is-idle');
      }
    }, 3000);
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.innerHTML = '';
    toastEl.appendChild(document.createTextNode(msg));
    global.AppUtil.removeClass(toastEl, 'is-hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      global.AppUtil.addClass(toastEl, 'is-hidden');
    }, 3500);
  }

  function updateProgressUI() {
    if (!videoEl || isEmbedMode) return;
    var current = videoEl.currentTime || 0;
    var duration = videoEl.duration || (activeMovie && activeMovie.duration) || 0;
    var pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

    if (progressFillEl) {
      progressFillEl.style.width = pct + '%';
    }
    if (timeLabelEl) {
      timeLabelEl.innerHTML = global.AppUtil.formatTime(current) + ' / ' + global.AppUtil.formatTime(duration);
    }
    if (playPauseBtn) {
      playPauseBtn.innerHTML = videoEl.paused ? 'Play' : 'Pause';
    }
  }

  function syncTimeline() {
    /* Client-side timeline caching disabled for low-RAM TVs */
  }

  function destroyHls() {
    if (hlsInstance) {
      try {
        hlsInstance.destroy();
      } catch (_e) {}
      hlsInstance = null;
    }
  }

  function attachStream(streamUrl, streamType, startAtSeconds) {
    destroyHls();

    function seekAndPlay() {
      if (startAtSeconds > 5 && videoEl.duration && startAtSeconds < videoEl.duration - 5) {
        try {
          videoEl.currentTime = startAtSeconds;
          showToast('Resuming from ' + global.AppUtil.formatTime(startAtSeconds));
        } catch (_e) {}
      }
      var playPromise = null;
      try {
        playPromise = videoEl.play();
      } catch (_err) {}
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(function () {});
      }
    }

    var isHls = streamType === 'hls' || (streamUrl && streamUrl.toLowerCase().indexOf('.m3u8') !== -1);
    var canNativeHls = videoEl.canPlayType && videoEl.canPlayType('application/vnd.apple.mpegurl');

    if (isHls && !canNativeHls && global.MediaSource) {
      if (global.Hls && global.Hls.isSupported()) {
        hlsInstance = new global.Hls({
          maxBufferLength: 10,
          maxMaxBufferLength: 16,
          maxBufferSize: 15 * 1000 * 1000,
          backBufferLength: 2,
          capLevelToPlayerSize: true
        });
        hlsInstance.loadSource(streamUrl);
        hlsInstance.attachMedia(videoEl);
        hlsInstance.on(global.Hls.Events.MANIFEST_PARSED, seekAndPlay);
        return;
      } else if (!hlsScriptLoading) {
        hlsScriptLoading = true;
        var script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/hls.js@0.14.17/dist/hls.min.js';
        script.onload = function () {
          hlsScriptLoading = false;
          if (activeMovie && global.Hls && global.Hls.isSupported()) {
            attachStream(streamUrl, streamType, startAtSeconds);
          }
        };
        script.onerror = function () {
          hlsScriptLoading = false;
          videoEl.src = streamUrl;
          videoEl.onloadedmetadata = seekAndPlay;
        };
        document.body.appendChild(script);
        return;
      }
    }

    videoEl.onloadedmetadata = function () {
      videoEl.onloadedmetadata = null;
      seekAndPlay();
      updateProgressUI();
    };
    videoEl.src = streamUrl;
  }

  function startWithStream(movie, startFromZero, streamUrl, streamType) {
    var resumeAt = 0;
    if (!startFromZero && movie.timeline && !movie.timeline.completed && movie.timeline.currentTime > 5) {
      resumeAt = movie.timeline.currentTime;
    }

    isEmbedMode = streamType === 'embed' ||
      (streamUrl && (streamUrl.indexOf('hdplay4u.') !== -1 || streamUrl.indexOf('bingeapi.') !== -1 || streamUrl.indexOf('vidsrc.') !== -1));

    if (isEmbedMode && embedEl) {
      embedElapsedSeconds = resumeAt;
      embedDurationSeconds = movie.duration || 0;
      global.AppUtil.addClass(overlayEl, 'is-embed-mode');
      global.AppUtil.addClass(videoEl, 'is-hidden');
      global.AppUtil.addClass(bottomBarEl, 'is-hidden');
      global.AppUtil.removeClass(embedEl, 'is-hidden');

      var openTabBtn = document.getElementById('player-open-tab-btn');
      if (openTabBtn) {
        openTabBtn.href = streamUrl;
        openTabBtn.onclick = function () {
          if (activeProvider === 'vidsrc' && embedElapsedSeconds >= 10) {
            openTabBtn.href = withStartAt(streamUrl, embedElapsedSeconds);
          }
        };
        global.AppUtil.removeClass(openTabBtn, 'is-hidden');
      }
      var reloadBtn = document.getElementById('player-reload-btn');
      if (reloadBtn) {
        global.AppUtil.removeClass(reloadBtn, 'is-hidden');
      }

      embedEl.src = streamUrl;

      var backBtn = document.getElementById('player-back-btn');
      if (backBtn) global.AppNav.setFocus(backBtn);
      wakeOsd();
      return;
    }

    global.AppUtil.removeClass(overlayEl, 'is-embed-mode');
    var openTabBtnHide = document.getElementById('player-open-tab-btn');
    if (openTabBtnHide) global.AppUtil.addClass(openTabBtnHide, 'is-hidden');
    var reloadBtnHide = document.getElementById('player-reload-btn');
    if (reloadBtnHide) global.AppUtil.addClass(reloadBtnHide, 'is-hidden');
    global.AppUtil.addClass(embedEl, 'is-hidden');
    global.AppUtil.removeClass(videoEl, 'is-hidden');
    global.AppUtil.removeClass(bottomBarEl, 'is-hidden');

    attachStream(streamUrl, streamType, resumeAt);

    if (playPauseBtn) {
      global.AppNav.setFocus(playPauseBtn);
    }
    wakeOsd();
  }

  function updateProviderButtons(provider) {
    var hdBtn = document.getElementById('player-prov-hdplay4u');
    var bbBtn = document.getElementById('player-prov-bingebang');
    var vsBtn = document.getElementById('player-prov-vidsrc');
    if (hdBtn) {
      if (provider === 'hdplay4u') global.AppUtil.addClass(hdBtn, 'is-active');
      else global.AppUtil.removeClass(hdBtn, 'is-active');
    }
    if (bbBtn) {
      if (provider === 'bingebang') global.AppUtil.addClass(bbBtn, 'is-active');
      else global.AppUtil.removeClass(bbBtn, 'is-active');
    }
    if (vsBtn) {
      if (provider === 'vidsrc') global.AppUtil.addClass(vsBtn, 'is-active');
      else global.AppUtil.removeClass(vsBtn, 'is-active');
    }
  }

  function updatePlayerTitle() {
    if (!titleEl || !activeMovie) return;
    titleEl.innerHTML = '';
    var text = activeMovie.title;
    if (activeMovie.type === 'tvshow') {
      text += ' — S' + activeSeason + ' E' + activeEpisode;
    }
    titleEl.appendChild(document.createTextNode(text));
  }

  function loadProviderStream(movie, startFromZero, provider) {
    activeProvider = provider || 'hdplay4u';
    updateProviderButtons(activeProvider);
    updatePlayerTitle();

    var url = '/api/play/' + encodeURIComponent(movie.id) + '?provider=' + encodeURIComponent(activeProvider);
    if (movie.type === 'tvshow') {
      url += '&season=' + encodeURIComponent(activeSeason) + '&episode=' + encodeURIComponent(activeEpisode);
    }
    global.AppHttp.request('GET', url, null, function (err, data) {
      if (!activeMovie || activeMovie.id !== movie.id) return;
      if (err || !data || !data.streamUrl) {
        showToast('Stream unavailable on ' + activeProvider);
        return;
      }
      startWithStream(movie, startFromZero, data.streamUrl, data.streamType || movie.streamType);
    });
  }

  function open(movie, profileId, startFromZero, onClose, provider, season, episode) {
    activeMovie = movie;
    activeProfileId = profileId || 1;
    activeSeason = parseInt(season, 10) || 1;
    activeEpisode = parseInt(episode, 10) || 1;
    onCloseCallback = onClose || null;
    lastSyncedTime = -1;

    var epControls = document.getElementById('player-episode-controls');
    if (epControls) {
      if (movie.type === 'tvshow') global.AppUtil.removeClass(epControls, 'is-hidden');
      else global.AppUtil.addClass(epControls, 'is-hidden');
    }

    updatePlayerTitle();
    global.AppUtil.removeClass(overlayEl, 'is-hidden');

    if (movie.streamUrl && !provider) {
      startWithStream(movie, startFromZero, movie.streamUrl, movie.streamType);
      return;
    }

    loadProviderStream(movie, startFromZero, provider || activeProvider);
  }

  function close() {
    if (!activeMovie) return;
    var wasEnded = !isEmbedMode && videoEl && videoEl.ended;
    syncTimeline(wasEnded ? 'complete' : 'pause', false);

    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    destroyHls();

    if (embedEl) {
      embedEl.src = 'about:blank';
      global.AppUtil.addClass(embedEl, 'is-hidden');
    }

    if (videoEl) {
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch (_e) {}
    }

    isEmbedMode = false;
    activeMovie = null;
    global.AppUtil.removeClass(overlayEl, 'is-embed-mode');
    global.AppUtil.addClass(overlayEl, 'is-hidden');

    if (onCloseCallback) {
      var cb = onCloseCallback;
      onCloseCallback = null;
      cb();
    }
  }

  function togglePlayPause() {
    if (!videoEl || isEmbedMode) return;
    if (videoEl.paused) {
      videoEl.play();
      syncTimeline('play', false);
    } else {
      videoEl.pause();
      syncTimeline('pause', false);
    }
    updateProgressUI();
  }

  function seekBy(deltaSeconds) {
    if (!videoEl || isEmbedMode) return;
    var target = Math.max(0, (videoEl.currentTime || 0) + deltaSeconds);
    if (videoEl.duration && target > videoEl.duration) {
      target = videoEl.duration;
    }
    videoEl.currentTime = target;
    updateProgressUI();
    syncTimeline('progress', false);
  }

  function isOpen() {
    return overlayEl && overlayEl.className.indexOf('is-hidden') === -1;
  }

  function handleMediaKey(keyCode) {
    if (!isOpen() || isEmbedMode) return;
    if (keyCode === 415) {
      if (videoEl.paused) togglePlayPause();
    } else if (keyCode === 19) {
      if (!videoEl.paused) togglePlayPause();
    } else if (keyCode === 179) {
      togglePlayPause();
    } else if (keyCode === 412) {
      seekBy(-15);
    } else if (keyCode === 417) {
      seekBy(15);
    }
  }

  function withStartAt(url, seconds) {
    if (!url || !seconds || seconds < 10) return url;
    var clean = url.replace(/([?&])startAt=[^&]*/g, '$1').replace(/[?&]$/, '');
    var sep = clean.indexOf('?') === -1 ? '?' : '&';
    return clean + sep + 'startAt=' + Math.floor(seconds);
  }

  function handleEmbedMessage(evt) {
    if (!isEmbedMode || !activeMovie) return;
    var origin = (evt && evt.origin) ? evt.origin : '';
    if (origin.indexOf('bingeapi') === -1 && origin.indexOf('vidsrc') === -1) return;

    var data = evt.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch (_e) {
        return;
      }
    }
    if (!data || typeof data !== 'object') return;

    // VidSrc PLAYER_EVENT format
    if (data.type === 'PLAYER_EVENT' && data.data) {
      var pData = data.data;
      if (typeof pData.player_progress === 'number') {
        embedElapsedSeconds = Math.floor(pData.player_progress);
      }
      if (typeof pData.player_duration === 'number' && pData.player_duration > 0) {
        embedDurationSeconds = Math.floor(pData.player_duration);
      }
      return;
    }

    // BingeAPI message format
    if (typeof data.currentTime === 'number') {
      embedElapsedSeconds = data.currentTime;
    } else if (typeof data.time === 'number') {
      embedElapsedSeconds = data.time;
    }
    if (typeof data.duration === 'number' && data.duration > 0) {
      embedDurationSeconds = data.duration;
    }
  }

  function init() {
    overlayEl = document.getElementById('player-overlay');
    videoEl = document.getElementById('video-element');
    embedEl = document.getElementById('embed-element');
    titleEl = document.getElementById('player-title');
    toastEl = document.getElementById('player-toast');
    progressWrapEl = document.getElementById('player-progress-wrap');
    progressFillEl = document.getElementById('player-progress-fill');
    timeLabelEl = document.getElementById('player-time-label');
    playPauseBtn = document.getElementById('player-playpause-btn');
    osdEl = document.getElementById('player-osd');
    bottomBarEl = overlayEl ? overlayEl.querySelector('.player-bottom-bar') : null;

    if (overlayEl) {
      overlayEl.onmousemove = wakeOsd;
      overlayEl.onclick = wakeOsd;
    }

    document.getElementById('player-back-btn').onclick = close;
    document.getElementById('player-prov-hdplay4u').onclick = function () {
      if (activeMovie) loadProviderStream(activeMovie, false, 'hdplay4u');
    };
    document.getElementById('player-prov-bingebang').onclick = function () {
      if (activeMovie) loadProviderStream(activeMovie, false, 'bingebang');
    };
    document.getElementById('player-prov-vidsrc').onclick = function () {
      if (activeMovie) loadProviderStream(activeMovie, false, 'vidsrc');
    };
    document.getElementById('player-reload-btn').onclick = function () {
      if (!activeMovie || !isEmbedMode || !embedEl) return;
      var nextSrc = embedEl.src;
      var resumeSec = Math.floor(embedElapsedSeconds || 0);
      if (activeProvider === 'vidsrc' && resumeSec >= 10) {
        nextSrc = withStartAt(nextSrc, resumeSec);
      }
      embedEl.src = 'about:blank';
      showToast(
        (activeProvider === 'vidsrc' && resumeSec >= 10)
          ? ('Freeing TV RAM & resuming at ' + global.AppUtil.formatTime(resumeSec) + '...')
          : 'Freeing TV RAM & reloading...'
      );
      setTimeout(function () {
        if (activeMovie && isEmbedMode && embedEl) {
          embedEl.src = nextSrc;
        }
      }, 250);
    };
    document.getElementById('player-prev-ep-btn').onclick = function () {
      if (activeMovie && activeMovie.type === 'tvshow' && activeEpisode > 1) {
        activeEpisode -= 1;
        loadProviderStream(activeMovie, false, activeProvider);
      }
    };
    document.getElementById('player-next-ep-btn').onclick = function () {
      if (activeMovie && activeMovie.type === 'tvshow') {
        activeEpisode += 1;
        loadProviderStream(activeMovie, false, activeProvider);
      }
    };
    playPauseBtn.onclick = togglePlayPause;
    document.getElementById('player-rew-btn').onclick = function () { seekBy(-15); };
    document.getElementById('player-fwd-btn').onclick = function () { seekBy(15); };

    if (progressWrapEl) {
      progressWrapEl.onclick = function (evt) {
        if (!videoEl || !videoEl.duration || isEmbedMode) return;
        var rect = progressWrapEl.getBoundingClientRect();
        var clientX = (evt || window.event).clientX;
        var pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        videoEl.currentTime = pct * videoEl.duration;
        updateProgressUI();
        syncTimeline('progress', false);
      };
    }

    if (videoEl) {
      videoEl.ontimeupdate = updateProgressUI;
      videoEl.onpause = function () {
        updateProgressUI();
        syncTimeline('pause', false);
      };
      videoEl.onplay = updateProgressUI;
      videoEl.onended = function () {
        updateProgressUI();
        syncTimeline('complete', false);
        showToast('Finished watching');
      };
    }

    var unloadHandler = function () {
      if (activeMovie) {
        syncTimeline('pause', true);
      }
    };
    if (window.addEventListener) {
      window.addEventListener('message', handleEmbedMessage, false);
      window.addEventListener('beforeunload', unloadHandler, false);
      window.addEventListener('pagehide', unloadHandler, false);
    }
  }

  global.AppPlayer = {
    init: init,
    open: open,
    close: close,
    isOpen: isOpen,
    handleMediaKey: handleMediaKey
  };
})(window);
