import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const BASE = '/sleep/';

// Vite's built-in base middleware only redirects `/` and `/index.html` to BASE;
// a request for `/sleep` (no trailing slash) doesn't start with `/sleep/`, so it
// falls through to Vite's "did you mean to visit /sleep/ ?" 404 page. People drop
// trailing slashes from typed/bookmarked URLs, and that path is also outside the
// service worker's `/sleep/` scope, so the SW can't catch it either — hence the
// intermittent error page. This installs a redirect ahead of Vite's middlewares
// so bare-base and root visits 302 to BASE and just load the app.
function redirectToBase() {
  const bareBase = BASE.replace(/\/$/, ''); // '/sleep'
  // req/res are Node's http objects, typed `any` because @types/node isn't a
  // dependency of this web package (the config only needs url + a 302 reply).
  const handle = (req: any, res: any, next: () => void): void => {
    const url: string = req.url ?? '/';
    const pathname = url.split(/[?#]/, 1)[0];
    if (pathname.startsWith(BASE)) return next();
    if (pathname === bareBase || pathname === '/' || pathname === '/index.html') {
      res.writeHead(302, { Location: BASE + url.slice(pathname.length) });
      res.end();
      return;
    }
    next();
  };
  return {
    name: 'babysleep:redirect-to-base',
    // Call .use() directly (not via a returned hook) so this runs *before*
    // Vite's internal baseMiddleware, on both the dev and preview servers.
    configureServer(server: ViteDevServer) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use(handle);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  base: BASE,
  server: {
    host: '0.0.0.0',
    allowedHosts: ['eu-east.go.ro'],
    hmr: {
      host: 'eu-east.go.ro',
      protocol: 'wss',
      clientPort: 443,
    },
    proxy: {
      // The app calls /sleep/api/... (same origin); vite forwards it to the
      // local API. So :4000 never needs to be exposed — nginx only sees /sleep/.
      '/sleep/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/sleep/, ''),
      },
    },
  },
  // Production-style static server (serves the built dist with correct JS MIME
  // types, the /sleep/ base, and SPA fallback). Run with `npm run preview`.
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['eu-east.go.ro'],
    proxy: {
      '/sleep/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/sleep/, ''),
      },
    },
  },
  plugins: [
    redirectToBase(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Register the service worker on `npm run dev` too (push needs an active SW).
      // Classic worker (default) so workbox importScripts works.
      devOptions: { enabled: true },
      workbox: {
        // Relative so it resolves under the /sleep/ base (→ /sleep/push-sw.js).
        importScripts: ['push-sw.js'],
      },
      manifest: {
        name: 'BabySleep',
        short_name: 'BabySleep',
        theme_color: '#0c1a2b',
        background_color: '#0c1a2b',
        display: 'standalone',
        scope: '/sleep/',
        start_url: '/sleep/',
        icons: [
          {
            src: `${BASE}icon.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: `${BASE}icon.svg`,
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
});
