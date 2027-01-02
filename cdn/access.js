// Runs at cdn.goliathfalls.com before and after each file (CloudFront Function, runtime 2.0).
// Code on other websites may not read our files. Plain pictures and videos send no origin.
const OURS =
  /^(https:\/\/(play\.)?goliathfalls\.com|https?:\/\/(([a-z0-9-]+\.)*localhost|127\.0\.0\.1)(:\d+)?)$/;

// biome-ignore lint/correctness/noUnusedVariables: CloudFront calls it.
function handler(event) {
  const origin = event.request.headers.origin;
  const isOurs = origin !== undefined && OURS.test(origin.value);
  if (event.context.eventType === "viewer-request") {
    if (origin === undefined || isOurs) return event.request;
    return {
      statusCode: 403,
      statusDescription: "Forbidden",
      headers: { "cache-control": { value: "no-store" } },
    };
  }
  const response = event.response;
  const vary = response.headers.vary;
  response.headers.vary = { value: vary ? `${vary.value}, origin` : "origin" };
  response.headers["x-content-type-options"] = { value: "nosniff" };
  if (isOurs) {
    response.headers["access-control-allow-origin"] = { value: origin.value };
    // Lets the speed report of the game see how large a file was and how long it took.
    response.headers["timing-allow-origin"] = { value: origin.value };
  }
  return response;
}
