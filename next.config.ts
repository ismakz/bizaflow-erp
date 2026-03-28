import type { NextConfig } from "next";
import nextPwa from "next-pwa";

const runtimeCaching = [
  // Firebase Auth / Firestore / Storage API calls → NetworkFirst (try network, fallback to cache)
  {
    urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
    handler: "NetworkFirst" as const,
    options: {
      cacheName: "firestore-cache",
      networkTimeoutSeconds: 5,
      expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
  {
    urlPattern: /^https:\/\/.*\.firebasestorage\.app\/.*/i,
    handler: "CacheFirst" as const,
    options: {
      cacheName: "firebase-storage-cache",
      expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 30 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
  // Google Fonts → CacheFirst (fonts don't change)
  {
    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
    handler: "CacheFirst" as const,
    options: {
      cacheName: "google-fonts-stylesheets",
      expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
    },
  },
  {
    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
    handler: "CacheFirst" as const,
    options: {
      cacheName: "google-fonts-webfonts",
      expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
  // Static assets (images, icons, JS, CSS) → StaleWhileRevalidate
  {
    urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp|ico|woff2?|ttf|eot)$/i,
    handler: "CacheFirst" as const,
    options: {
      cacheName: "static-assets",
      expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 30 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
  // Next.js pages / API routes → NetworkFirst so fresh data is preferred
  {
    urlPattern: /^https?.*/,
    handler: "NetworkFirst" as const,
    options: {
      cacheName: "pages-cache",
      networkTimeoutSeconds: 10,
      expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
];

const withPWA = nextPwa({
  dest: "public",
  // Dev: no SW (fast refresh). Prod: SW unless DISABLE_PWA=1 (e.g. Vercel troubleshooting).
  disable:
    process.env.NODE_ENV === "development" ||
    process.env.DISABLE_PWA === "1",
  register: true,
  skipWaiting: true,
  runtimeCaching,
  buildExcludes: [/middleware-manifest\.json$/],
  fallbacks: {
    // Serve the cached home page when a navigation request fails
    document: "/",
  },
});

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  // next-pwa still expects webpack hooks on some Next 16 builds
  turbopack: {},
};

export default withPWA(nextConfig);
