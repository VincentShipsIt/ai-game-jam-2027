// `?duel` opens the small test of one hunter against one monster. Everything else is the hunt.
if (new URLSearchParams(location.search).has("duel")) {
  // Until the duel is ready only the title shows.
  document.body.classList.add("duel", "waits");
  void import("./duel");
} else void import("./main");
