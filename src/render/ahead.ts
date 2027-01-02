import type { WebGLRenderer } from "three";
import type { Inside } from "../sim/inside";
import { type Forged, type Name, placeOf, type Result, Shapes } from "./forge";
import { InsideView } from "./inside";
import { picture } from "./picture";
import type { Quality } from "./quality";
import { finish, type Steps } from "./steps";

/** Milliseconds of work in one picture. A single step can take longer, but none follows it. */
const SHARE = 0.5;

/**
 * Makes the next hall ready while the hunt goes on. A worker makes the shapes, and each picture
 * does a little of the rest: building the scene, then its shaders, then one small draw of each
 * thing. So nothing is left to do at the moment you walk in.
 */
export class Ahead {
  private hall: Inside | null = null;
  private view: InsideView | null = null;
  private building: Steps<InsideView> | null = null;
  private drawing: Generator<"work" | "wait", void> | null = null;
  private worker: Worker | null = null;
  private ready = new Map<Name, Result>();
  /** The picture this hall is made for. */
  private kind = "";

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: Quality,
    private readonly hire: () => Worker,
  ) {}

  private get picture() {
    return picture(this.renderer, this.quality);
  }
  /** Nothing is left to do. */
  get isReady() {
    return !!this.view && !this.drawing;
  }

  start(hall: Inside) {
    this.drop();
    this.hall = hall;
    this.kind = this.picture.kind;
    const place = placeOf(hall);
    // A browser can refuse the worker. Then the steps below make the shapes as well.
    try {
      const worker = this.hire();
      this.worker = worker;
      worker.onmessage = ({ data }: MessageEvent<Forged>) => {
        if ("done" in data) this.dismiss();
        else this.ready.set(data.name, data.result);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        this.dismiss();
      };
      worker.postMessage(place);
    } catch {
      this.dismiss();
    }
  }

  /** A little of the work, once in each picture. */
  step() {
    if (!this.hall) return;
    // A slow computer got a lighter picture meanwhile. That one needs other shapes and shaders.
    if (this.kind !== this.picture.kind) this.start(this.hall);
    if (this.worker || this.isReady) return;
    const end = performance.now() + SHARE;
    do {
      if (!this.view) {
        this.building ??= this.build(this.hall);
        const { done, value } = this.building.next();
        if (done) this.show(value);
      } else {
        const { done, value } = this.drawing!.next();
        if (done) this.drawing = null;
        // The driver is still building shaders. Asking again at once would not help.
        if (value === "wait") return;
      }
    } while (!this.isReady && performance.now() < end);
  }

  /** The view of a hall, finished now if the hunt was too short to make it ready. */
  take(hall: Inside): InsideView {
    if (hall !== this.hall) this.start(hall);
    this.dismiss();
    // What is not drawn yet, its first picture draws.
    this.drawing?.return();
    this.drawing = null;
    const view = this.view ?? finish(this.building ?? this.build(hall));
    this.forget();
    return view;
  }

  private build(hall: Inside) {
    return InsideView.build(
      this.renderer,
      this.quality,
      hall,
      new Shapes(placeOf(hall), this.ready),
    );
  }

  private show(view: InsideView) {
    this.view = view;
    this.building = null;
    this.drawing = this.picture.ahead(view.scene, view.camera);
  }

  private dismiss() {
    this.worker?.terminate();
    this.worker = null;
  }

  private drop() {
    this.dismiss();
    this.drawing?.return();
    this.view?.leave();
    this.forget();
  }

  private forget() {
    this.hall = this.view = this.building = this.drawing = null;
    this.ready = new Map();
  }
}
