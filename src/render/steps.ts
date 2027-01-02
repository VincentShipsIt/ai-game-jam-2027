/** Long work in small steps. Between two steps the page may draw a picture. */
export type Steps<T> = Generator<void, T, void>;
/** What such work gives in the end. */
export type Made<F> = F extends (...args: never[]) => Steps<infer T> ? T : never;

/** Does all of it in one go. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
