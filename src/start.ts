// `?duel` opens the small test of one hunter against one monster. Everything else is the hunt.
if (new URLSearchParams(location.search).has("duel")) void import("./duel");
else void import("./main");
