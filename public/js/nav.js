(function (global) {
  'use strict';

  /**
   * Spatial / D-Pad Navigation for Smart TVs & Keyboards (Strict ES5)
   * Supports Arrow keys, Enter, Backspace/Escape, and TV remote media keys.
   */
  var currentFocusEl = null;
  var onBackHandler = null;
  var onMediaKeyHandler = null;

  function isVisible(el) {
    if (!el) return false;
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
    var node = el;
    while (node && node !== document.body) {
      if (node.className && String(node.className).indexOf('is-hidden') !== -1) {
        return false;
      }
      node = node.parentNode;
    }
    return true;
  }

  function getScopeRoot() {
    var player = document.getElementById('player-overlay');
    if (player && player.className.indexOf('is-hidden') === -1) {
      return player;
    }
    var modal = document.getElementById('detail-modal');
    if (modal && modal.className.indexOf('is-hidden') === -1) {
      return modal;
    }
    return document.body;
  }

  function getFocusableElements() {
    var root = getScopeRoot();
    var all = root.querySelectorAll('[data-nav], button, input, select, [tabindex]');
    var list = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!el.disabled && isVisible(el)) {
        list.push(el);
      }
    }
    return list;
  }

  function setFocus(el) {
    if (!el) return;
    if (currentFocusEl && currentFocusEl !== el) {
      global.AppUtil.removeClass(currentFocusEl, 'is-focused');
    }
    currentFocusEl = el;
    global.AppUtil.addClass(el, 'is-focused');
    try {
      el.focus();
    } catch (_e) {}

    // Scroll horizontally inside carousel track if focused element is a card
    var parent = el.parentNode;
    if (parent && parent.className &&
      (parent.className.indexOf('row-track') !== -1 || parent.className.indexOf('modal-similar-list') !== -1)) {
      var cardLeft = el.offsetLeft;
      var cardRight = cardLeft + el.offsetWidth;
      if (cardLeft < parent.scrollLeft) {
        parent.scrollLeft = Math.max(0, cardLeft - 48);
      } else if (cardRight > parent.scrollLeft + parent.clientWidth) {
        parent.scrollLeft = cardRight - parent.clientWidth + 48;
      }
      if (typeof parent._updateArrows === 'function') {
        parent._updateArrows();
      }
    }

    // Scroll into view safely without modern options object
    if (typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView(false);
      } catch (_e2) {}
    }
  }

  function getCenter(el) {
    var rect = el.getBoundingClientRect();
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      rect: rect
    };
  }

  function findNextElement(direction) {
    var items = getFocusableElements();
    if (items.length === 0) return null;
    if (!currentFocusEl || !isVisible(currentFocusEl)) {
      return items[0];
    }

    var origin = getCenter(currentFocusEl);
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < items.length; i++) {
      var candidate = items[i];
      if (candidate === currentFocusEl) continue;

      var c = getCenter(candidate);
      var dx = c.x - origin.x;
      var dy = c.y - origin.y;
      var primary = 0;
      var secondary = 0;

      if (direction === 'left') {
        if (dx >= -4) continue;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (direction === 'right') {
        if (dx <= 4) continue;
        primary = dx;
        secondary = Math.abs(dy);
      } else if (direction === 'up') {
        if (dy >= -4) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      } else if (direction === 'down') {
        if (dy <= 4) continue;
        primary = dy;
        secondary = Math.abs(dx);
      }

      var score = primary + secondary * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    return best;
  }

  function handleKeyDown(evt) {
    var e = evt || window.event;
    var keyCode = e.keyCode || e.which;
    var activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    var isTyping = activeTag === 'input' && keyCode !== 27 && keyCode !== 38 && keyCode !== 40;

    // Back / Escape / Tizen Return (10009) / webOS Back (461)
    if (keyCode === 27 || keyCode === 10009 || keyCode === 461 || (keyCode === 8 && activeTag !== 'input')) {
      if (onBackHandler) {
        if (e.preventDefault) e.preventDefault();
        onBackHandler();
      }
      return;
    }

    // TV Media keys: Play(415), Pause(19), PlayPause(179), Rewind(412), FastForward(417)
    if (keyCode === 415 || keyCode === 19 || keyCode === 179 || keyCode === 412 || keyCode === 417) {
      if (onMediaKeyHandler) {
        if (e.preventDefault) e.preventDefault();
        onMediaKeyHandler(keyCode);
      }
      return;
    }

    if (isTyping) return;

    var dir = null;
    if (keyCode === 37) dir = 'left';
    else if (keyCode === 38) dir = 'up';
    else if (keyCode === 39) dir = 'right';
    else if (keyCode === 40) dir = 'down';

    if (dir) {
      if (e.preventDefault) e.preventDefault();
      var next = findNextElement(dir);
      if (next) setFocus(next);
      return;
    }

    if (keyCode === 13) {
      if (currentFocusEl && currentFocusEl.tagName.toLowerCase() !== 'select') {
        if (e.preventDefault) e.preventDefault();
        currentFocusEl.click();
      }
    }
  }

  function init(options) {
    var opts = options || {};
    onBackHandler = opts.onBack || null;
    onMediaKeyHandler = opts.onMediaKey || null;

    if (document.addEventListener) {
      document.addEventListener('keydown', handleKeyDown, false);
    } else if (document.attachEvent) {
      document.attachEvent('onkeydown', handleKeyDown);
    }
  }

  global.AppNav = {
    init: init,
    setFocus: setFocus,
    focusFirst: function () {
      var items = getFocusableElements();
      if (items.length > 0) setFocus(items[0]);
    }
  };
})(window);

