const motion = document.querySelector("#motion");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const saving = matchMedia("(prefers-reduced-data: reduce)");
const phone = matchMedia("(max-width: 700px), (max-height: 500px)");
const portrait = matchMedia("(max-width: 700px) and (orientation: portrait)");
function filmSuffix() {
  if (portrait.matches) return "-portrait";
  return phone.matches ? "-side" : "";
}
const scenes = [...document.querySelectorAll("main section")].map((section) => ({
  section,
  frame: section.querySelector(".frame"),
  view: section.querySelector(".view"),
  image: section.querySelector("img"),
  video: section.querySelector("video"),
  caption: section.querySelector(".caption"),
}));
const links = [...document.querySelectorAll("nav a")];
const approach = scenes[1].video;
const step = scenes[2];
const clamp = (n) => Math.min(1, Math.max(0, n));
let queued = false;
let paused = false;
let active = -1;
let previous = 0;
let approachTime = 0;
let tearSeen = false;

// Keep the first plate visible even when the scroll jumps straight to another country.
const replay = document.createElement("aside");
replay.id = "replay";
replay.setAttribute("aria-label", "The plate tears free");
const close = document.createElement("button");
close.type = "button";
close.ariaLabel = "Close the step";
close.textContent = "×";
close.onclick = finishStep;
function finishStep() {
  tearSeen = true;
  if (replay.isConnected) {
    step.view.append(step.video);
    replay.remove();
    step.video.pause();
  }
}
function carryStep() {
  if (tearSeen || replay.isConnected || paused) return;
  const poster = step.image.cloneNode();
  poster.loading = "eager";
  poster.src = step.image.currentSrc || step.image.src;
  replay.classList.remove("loaded");
  poster.onload = poster.onerror = () => replay.classList.add("loaded");
  replay.replaceChildren(poster, step.video, close);
  document.body.append(replay);
  showVideo(step, true);
}
function seek() {
  if (approach.seeking || !Number.isFinite(approach.duration) || paused) return;
  const time = approachTime * (approach.duration - 0.05);
  if (Math.abs(approach.currentTime - time) > 0.025) approach.currentTime = time;
}
approach.addEventListener("seeked", seek);
step.video.addEventListener("timeupdate", () => {
  if (step.video.currentTime >= 4.38) finishStep();
});
step.video.addEventListener("ended", finishStep);
function load(scene, suffix) {
  const { video } = scene;
  scene.suffix = suffix;
  video.muted = true;
  const url = `/art/${video.dataset.clip}${suffix}.mp4`;
  if (video === approach || video === step.video) {
    // A local blob supports precise seeking even on hosts without Range requests.
    fetch(url, { priority: video === step.video ? "high" : "auto" })
      .then((response) => response.blob())
      .then((file) => {
        if (scene.suffix !== suffix) return;
        video.src = URL.createObjectURL(file);
        video.load();
        if (video === step.video && step.playing) play(video);
      })
      .catch(() => {
        if (scene.suffix === suffix && video === step.video) finishStep();
      });
  } else {
    video.src = url;
    video.loop = true;
  }
}
function play(video) {
  video.play().catch((error) => {
    if (error.name !== "AbortError" && video === step.video && replay.isConnected) finishStep();
  });
}
function showVideo(scene, visible) {
  const video = scene.video;
  if (!video) return;
  const run = visible && !paused && !document.hidden;
  const suffix = filmSuffix();
  const changed = run && scene.suffix !== suffix;
  if (scene.playing === run && !changed) return;
  scene.playing = run;
  if (!run) {
    video.pause();
    return;
  }
  if (!scene.started) {
    scene.started = true;
    video.addEventListener("error", () => {
      video.classList.remove("ready");
      if (video === step.video) finishStep();
    });
    video.addEventListener("loadeddata", () => {
      if (video === approach) seek();
      if (video === step.video) video.currentTime = 2.54;
      video.classList.add("ready");
    });
  }
  if (changed) {
    // When the phone turns, replace only the film currently in view.
    if (video.src) {
      video.classList.remove("ready");
      if (video.src.startsWith("blob:")) URL.revokeObjectURL(video.src);
      video.removeAttribute("src");
      video.load();
    }
    load(scene, suffix);
  }
  if (video !== approach && video.src) {
    if (video === step.video && video.ended) video.currentTime = 2.54;
    play(video);
  }
}
function schedule() {
  if (!queued) {
    queued = true;
    requestAnimationFrame(paint);
  }
}
function size() {
  for (const scene of scenes) scene.top = scene.section.offsetTop;
  schedule();
}
function prepare(scene) {
  if (scene.image.loading === "lazy") scene.image.loading = "eager";
}
function paint() {
  queued = false;
  if (paused) return;
  const y = Math.max(0, scrollY);
  let index = 0;
  while (index < scenes.length - 1 && y >= scenes[index + 1].top) index++;
  const current = scenes[index],
    next = scenes[index + 1];
  const distance = next ? next.top - current.top : innerHeight;
  const progress = clamp((y - current.top) / distance);
  const ratio = clamp((progress - 0.22) / 0.56);
  const blend = ratio * ratio * (3 - 2 * ratio);
  const front = blend >= 0.5 ? index + 1 : index;
  if (y < step.top && replay.isConnected) finishStep();
  if (front > 2 && previous <= 2 && y > step.top) carryStep();
  previous = front;
  if (progress > 0.04 && next) prepare(next);
  if (index > 0) prepare(scenes[index - 1]);
  prepare(current);
  if (front !== active) {
    active = front;
    const place = [0, 1, 1, 1, 2, 2, 3, 3, 4][active];
    for (const [i, link] of links.entries()) {
      if (i === place) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    }
  }
  // The shore stays below the film until a newly requested poster has decoded.
  const baseReady = current.image.complete && current.image.naturalWidth;
  for (const [i, s] of scenes.entries()) {
    const entering = i === index + 1;
    const visible = i === index || (entering && blend > 0);
    const on = visible || (!baseReady && i === 0);
    if (s.on !== on) {
      s.frame.classList.toggle("active", on);
      s.on = on;
    }
    if (s.frame.inert !== (i !== active)) s.frame.inert = i !== active;
    if (s !== step || !replay.isConnected) showVideo(s, visible);
    if (!on) continue;
    const mix = entering ? blend : 1;
    const local = entering ? progress - 1 : progress;
    const amount = clamp((local + 0.75) / 1.5);
    const wipe = s.section.id === "street";
    s.frame.style.opacity = wipe ? 1 : mix;
    if (wipe) s.frame.style.clipPath = `inset(0 0 0 ${100 - 100 * mix}%)`;
    s.caption.style.opacity = visible ? clamp((0.51 - Math.abs(local)) / 0.26) : 0;
    s.caption.style.transform = `translateY(${-local * 8}svh)`;
    const scale = i === 0 ? 1 + progress * 0.18 : 1 + amount * (s.video ? 0.07 : 0.14);
    const tilt = s.section.id === "keelpicker" ? ` rotate(${amount * 3}deg)` : "";
    s.view.style.transform = `scale(${scale})${tilt}`;
    if (s.video === approach) {
      approachTime = clamp((local + 0.56) * 1.1);
      seek();
    }
  }
}
function preference() {
  const minimal = reduced.matches || saving.matches || navigator.connection?.saveData;
  motion.hidden = !!minimal;
  const stop = !!minimal || motion.classList.contains("off");
  // The step has extra scroll distance only while the film is playing.
  // Keep the same subject in view when switching to and from stills.
  let anchor;
  if (stop !== paused && (paused || active >= 0)) {
    anchor = paused
      ? scenes.findLast((scene) => scene.top <= scrollY + innerHeight / 2)
      : scenes[active];
  }
  paused = stop;
  document.body.classList.toggle("film", !paused);
  if (paused) {
    if (replay.isConnected) finishStep();
    for (const link of links) link.removeAttribute("aria-current");
    for (const s of scenes) {
      showVideo(s, false);
      s.frame.inert = false;
      for (const node of [s.frame, s.caption, s.view]) node.removeAttribute("style");
    }
  }
  size();
  if (anchor) {
    active = -1;
    scrollTo(0, anchor.top);
  }
}
motion.onclick = () => {
  const stop = motion.classList.toggle("off");
  motion.ariaLabel = stop ? "Resume motion" : "Pause motion";
  preference();
};
for (const s of scenes) s.image.addEventListener("load", schedule);
for (const query of [reduced, saving]) query.addEventListener("change", preference);
navigator.connection?.addEventListener("change", preference);
window.addEventListener("resize", size);
window.addEventListener("scroll", schedule, { passive: true });
document.addEventListener("visibilitychange", schedule);
preference();
paint();
