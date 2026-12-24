(function (global) {
  'use strict';

  /* Minimal ES5 polyfills for very old browsers / Smart TV WebViews */
  if (!Array.prototype.indexOf) {
    Array.prototype.indexOf = function (searchElement, fromIndex) {
      var k;
      if (this == null) throw new TypeError('"this" is null or not defined');
      var o = Object(this);
      var len = o.length >>> 0;
      if (len === 0) return -1;
      var n = fromIndex | 0;
      if (n >= len) return -1;
      k = Math.max(n >= 0 ? n : len - Math.abs(n), 0);
      while (k < len) {
        if (k in o && o[k] === searchElement) return k;
        k++;
      }
      return -1;
    };
  }

  if (!Array.prototype.forEach) {
    Array.prototype.forEach = function (callback, thisArg) {
      var i, len;
      if (this == null) throw new TypeError('this is null or not defined');
      var O = Object(this);
      len = O.length >>> 0;
      for (i = 0; i < len; i++) {
        if (i in O) {
          callback.call(thisArg, O[i], i, O);
        }
      }
    };
  }

  if (!String.prototype.trim) {
    String.prototype.trim = function () {
      return this.replace(/^[\s\uFEFF\xA0]+|[\s\uFEFF\xA0]+$/g, '');
    };
  }

  /* XHR-based HTTP client (no fetch / Promise required) */
  function request(method, url, body, callback) {
    var xhr = new XMLHttpRequest();
    var done = false;

    xhr.open(method, url, true);
    xhr.timeout = 12000;

    if (body !== null && body !== undefined) {
      xhr.setRequestHeader('Content-Type', 'application/json;charset=UTF-8');
    }

    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;

      if (xhr.status >= 200 && xhr.status < 300) {
        var parsed = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch (err) {
          return callback(new Error('Invalid JSON response'), null);
        }
        callback(null, parsed);
      } else {
        var errMsg = 'HTTP ' + xhr.status;
        try {
          var errObj = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          if (errObj && errObj.error) {
            errMsg += ': ' + errObj.error;
          }
        } catch (_parseErr) {}
        callback(new Error(errMsg), null);
      }
    };

    xhr.ontimeout = function () {
      if (done) return;
      done = true;
      callback(new Error('Request timed out'), null);
    };

    xhr.onerror = function () {
      if (done) return;
      done = true;
      callback(new Error('Network error'), null);
    };

    try {
      xhr.send(body ? JSON.stringify(body) : null);
    } catch (e) {
      if (!done) {
        done = true;
        callback(e, null);
      }
    }
  }

  /* Storage wrapper with in-memory fallback for restricted TV WebViews */
  var memoryStore = {};
  var storage = {
    get: function (key) {
      try {
        if (global.localStorage) {
          return global.localStorage.getItem(key);
        }
      } catch (_e) {}
      return memoryStore.hasOwnProperty(key) ? memoryStore[key] : null;
    },
    set: function (key, val) {
      memoryStore[key] = String(val);
      try {
        if (global.localStorage) {
          global.localStorage.setItem(key, String(val));
        }
      } catch (_e) {}
    }
  };

  /* Time formatting helper (MM:SS or HH:MM:SS) */
  function formatTime(seconds) {
    var total = Math.floor(Number(seconds) || 0);
    if (total < 0) total = 0;
    var hrs = Math.floor(total / 3600);
    var mins = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var secStr = secs < 10 ? '0' + secs : String(secs);
    if (hrs > 0) {
      var minStr = mins < 10 ? '0' + mins : String(mins);
      return hrs + ':' + minStr + ':' + secStr;
    }
    return mins + ':' + secStr;
  }

  function addClass(el, cls) {
    if (!el) return;
    if (el.className.indexOf(cls) === -1) {
      el.className = (el.className + ' ' + cls).trim();
    }
  }

  function removeClass(el, cls) {
    if (!el) return;
    var parts = el.className.split(/\s+/);
    var next = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && parts[i] !== cls) {
        next.push(parts[i]);
      }
    }
    el.className = next.join(' ');
  }

  global.AppHttp = { request: request };
  global.AppStorage = storage;
  global.AppUtil = {
    formatTime: formatTime,
    addClass: addClass,
    removeClass: removeClass
  };
})(window);

