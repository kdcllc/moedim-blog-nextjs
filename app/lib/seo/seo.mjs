export const SITE_URL = (process.env.SITE_URL || "https://moedim.dev").replace(/\/+$/, "");
export const SITE_NAME = "Moedim.dev";
export const DEFAULT_IMAGE = Object.freeze({
  url: "/images/icon-512.png",
  width: 512,
  height: 512,
  alt: "Moedim.dev shofar logo",
});

export function absoluteUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return SITE_URL + (path.startsWith("/") ? path : "/" + path);
}

export function isoDate(value) {
  if (typeof value !== "string") return undefined;
  const m = /^(\d{4})([/-])(\d{1,2})\2(\d{1,2})$/.exec(value);
  if (!m) return undefined;
  const month = Number(m[3]);
  const day = Number(m[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${m[1]}-${m[3].padStart(2, "0")}-${m[4].padStart(2, "0")}`;
}

export function pageMetadata({ path, title, description, image, imageAlt, imageWidth, imageHeight, imageType, type = "website", publishedTime, tags } = {}) {
  let ogImage;
  if (image) {
    ogImage = { url: /^https?:\/\//i.test(image) ? image : image.startsWith("/") ? image : "/" + image };
    const alt = imageAlt ?? title;
    if (alt !== undefined) ogImage.alt = alt;
    if (imageWidth !== undefined) ogImage.width = imageWidth;
    if (imageHeight !== undefined) ogImage.height = imageHeight;
    if (imageType !== undefined) ogImage.type = imageType;
  } else {
    ogImage = { ...DEFAULT_IMAGE };
  }
  const openGraph = {
    siteName: SITE_NAME,
    locale: "en_US",
    type,
    url: path,
    images: [ogImage],
  };
  if (type === "article") {
    if (publishedTime) openGraph.publishedTime = publishedTime;
    if (tags && tags.length > 0) openGraph.tags = [...tags];
  }
  const metadata = {};
  if (title !== undefined) metadata.title = title;
  if (description !== undefined) metadata.description = description;
  metadata.alternates = { canonical: path };
  metadata.openGraph = openGraph;
  metadata.twitter = { card: image ? "summary_large_image" : "summary" };
  return metadata;
}

function organization() {
  return {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: absoluteUrl(DEFAULT_IMAGE.url) },
  };
}

export function articleJsonLd({ slug, title, description, date, image, tags = [] }) {
  const url = absoluteUrl(`/posts/${slug}`);
  const datePublished = isoDate(date);
  const data = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
  };
  if (datePublished !== undefined) data.datePublished = datePublished;
  const images = (Array.isArray(image) ? image : [image]).filter(Boolean);
  data.image = (images.length > 0 ? images : [DEFAULT_IMAGE.url]).map(absoluteUrl);
  if (tags.length > 0) data.keywords = tags.join(", ");
  data.url = url;
  data.mainEntityOfPage = { "@type": "WebPage", "@id": url };
  data.author = organization();
  data.publisher = organization();
  return data;
}

export function breadcrumbJsonLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function websiteJsonLd() {
  return { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: SITE_URL };
}

export function jsonLdString(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
