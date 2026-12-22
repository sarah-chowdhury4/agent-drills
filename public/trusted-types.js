// The Trusted Types "default" policy. In production the Content-Security-Policy sets
// require-trusted-types-for 'script' (next.config.ts), so the browser refuses every string
// written into a script sink (innerHTML, eval, script.src...) unless this policy passes it.
// It passes only one thing: this site's own script files under /_next/static/, which Next.js
// loads when you follow a link. Every HTML or script string is refused, so injected markup
// can't run code even if it reaches the page.
(function () {
  if (!window.trustedTypes || window.trustedTypes.defaultPolicy) return;
  window.trustedTypes.createPolicy("default", {
    createScriptURL: function (input) {
      var url = new URL(input, location.href);
      if (url.origin === location.origin && url.pathname.indexOf("/_next/static/") === 0) return input;
      throw new TypeError("Blocked a script URL outside /_next/static/: " + input);
    },
    createHTML: function () {
      throw new TypeError("Blocked an HTML string: this site writes no raw HTML.");
    },
    createScript: function () {
      throw new TypeError("Blocked a script string.");
    },
  });
})();
