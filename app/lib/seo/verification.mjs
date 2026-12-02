// Search-console site verification meta tags, driven by build env vars.

export const VERIFICATION_ENV = Object.freeze({
  google: "GOOGLE_SITE_VERIFICATION",
  bing: "BING_SITE_VERIFICATION",
  yandex: "YANDEX_SITE_VERIFICATION",
  baidu: "BAIDU_SITE_VERIFICATION",
});

function read(env, name) {
  const value = env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function verificationMetadata(env = process.env) {
  const source = env !== null && typeof env === "object" ? env : {};
  const google = read(source, VERIFICATION_ENV.google);
  const bing = read(source, VERIFICATION_ENV.bing);
  const yandex = read(source, VERIFICATION_ENV.yandex);
  const baidu = read(source, VERIFICATION_ENV.baidu);

  const other = {};
  if (bing) other["msvalidate.01"] = bing;
  if (baidu) other["baidu-site-verification"] = baidu;

  const result = {};
  if (google) result.google = google;
  if (yandex) result.yandex = yandex;
  if (Object.keys(other).length > 0) result.other = other;
  return Object.keys(result).length > 0 ? result : undefined;
}
