(function () {
  try {
    var root = document.documentElement;
    var path = window.location.pathname || "";
    var isPublic =
      path.indexOf("/submit-story/") === 0 ||
      path.indexOf("/interview/") === 0 ||
      path.indexOf("/public-dashboard/") === 0;

    if (isPublic) {
      root.classList.remove("dark");
      root.classList.add("light");
      return;
    }

    var stored = window.localStorage.getItem("vite-ui-theme");
    var resolved =
      stored === "light" || stored === "dark"
        ? stored
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";

    root.classList.remove("light", "dark");
    root.classList.add(resolved);
  } catch (_e) {
    // Ignore storage or matchMedia errors before React mounts.
  }
})();
