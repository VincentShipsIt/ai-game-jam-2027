/** From the full picture to the lightest one. `size` limits the drawn pixels per screen pixel. */
const LEVELS = [
  { size: 1.6, shadows: true },
  { size: 1, shadows: true },
  { size: 0.75, shadows: false },
  { size: 0.5, shadows: false },
];
const LIGHTEST = LEVELS.length - 1;
/** Slower than this, in seconds a frame, and the picture should get lighter. */
const SLOW = 1 / 28;
/** About a second and a half of slow frames before anything changes. */
const PATIENCE = 45;

/** True when the computer draws without a graphics card, which is many times slower. */
function drawsInSoftware() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(name);
}

/**
 * How rich the picture is. It starts full, or at its lightest without a graphics card, and only
 * ever gets lighter. `?picture=full` and `?picture=light` fix it.
 */
export class Quality {
  private readonly fixed: string | null;
  private level: number;
  private slow = 0;
  /** Smooth edges can only be chosen when the drawing surface is made. */
  readonly smooth: boolean;

  constructor() {
    const asked = new URLSearchParams(location.search).get("picture");
    this.fixed = asked === "full" || asked === "light" ? asked : null;
    const light = this.fixed ? this.fixed === "light" : drawsInSoftware();
    this.level = light ? LIGHTEST : 0;
    this.smooth = !light;
  }
  /** How often the picture was made lighter. One that began at its lightest never was. */
  get lowered() {
    return this.fixed || !this.smooth ? 0 : this.level;
  }
  get hdr() {
    return this.level < LIGHTEST;
  }
  get bloom() {
    return this.level < 2;
  }
  get contact() {
    return this.level === 0;
  }
  get shadows() {
    return LEVELS[this.level].shadows;
  }
  get pixelRatio() {
    return Math.min(devicePixelRatio, LEVELS[this.level].size);
  }

  /** Count a frame. Returns true when the picture just became lighter. */
  frame(seconds: number) {
    if (this.fixed || this.level === LIGHTEST) return false;
    // One long pause, such as a hidden tab, counts for little.
    this.slow = Math.max(0, this.slow + (seconds > SLOW ? Math.min(4, seconds / SLOW) : -2));
    if (this.slow < PATIENCE) return false;
    this.slow = 0;
    this.level++;
    return true;
  }
}
