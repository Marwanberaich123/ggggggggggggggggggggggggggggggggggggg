import dotenv from 'dotenv';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USERNAME_RE = /^[a-zA-Z0-9._]{2,24}$/;
const ALLOWED_IMAGE_SUFFIXES = [
  '.tiktokcdn.com',
  '.tiktokcdn-us.com',
  '.tiktokcdn-eu.com',
  '.muscdn.com',
  '.ibyteimg.com',
  '.byteimg.com',
  '.tiktokv.com',
  '.tiktok.com',
];

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 4500;

function isAllowedTikTokImageUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const allowed = ALLOWED_IMAGE_SUFFIXES.some(
      (suffix) => host === suffix.slice(1) || host.endsWith(suffix),
    );
    if (!allowed) return null;
    return parsed;
  } catch {
    return null;
  }
}

function decodeHtmlEntity(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractMetaContent(html: string, property: string): string | null {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i',
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i',
  );
  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntity(match[1].trim()) : null;
}

interface ParsedProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  followers: number | null;
  verified: boolean;
}

function parseProfileFromHtml(html: string, fallbackUsername: string): ParsedProfile | null {
  // 1. Try __UNIVERSAL_DATA_FOR_REHYDRATION__
  const universalMatch = html.match(
    /<script[^>]+id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (universalMatch?.[1]) {
    try {
      const data = JSON.parse(universalMatch[1]);
      const userDetail = data?.['__DEFAULT_SCOPE__']?.['webapp.user-detail'];
      const user = userDetail?.userInfo?.user;
      const stats = userDetail?.userInfo?.stats;
      if (user && typeof user.uniqueId === 'string') {
        const rawAvatar =
          typeof user.avatarLarger === 'string'
            ? user.avatarLarger
            : typeof user.avatarMedium === 'string'
              ? user.avatarMedium
              : typeof user.avatarThumb === 'string'
                ? user.avatarThumb
                : null;
        const safeAvatar = rawAvatar && isAllowedTikTokImageUrl(rawAvatar) ? rawAvatar : null;
        const followerCount =
          typeof stats?.followerCount === 'number' && Number.isFinite(stats.followerCount)
            ? stats.followerCount
            : null;
        return {
          username: user.uniqueId,
          displayName:
            typeof user.nickname === 'string' && user.nickname.trim()
              ? user.nickname.trim()
              : user.uniqueId,
          avatarUrl: safeAvatar,
          followers: followerCount,
          verified: Boolean(user.verified),
        };
      }
    } catch {
      // Continue to fallback parsers
    }
  }

  // 2. Try OpenGraph meta tags
  const ogTitle = extractMetaContent(html, 'og:title');
  const ogImage = extractMetaContent(html, 'og:image');
  if (ogTitle || ogImage) {
    // Typical TikTok og:title format: "Name (@username) | TikTok"
    let cleanName = ogTitle || fallbackUsername;
    const parenIdx = cleanName.indexOf('(@');
    if (parenIdx > 0) {
      cleanName = cleanName.slice(0, parenIdx).trim();
    } else {
      cleanName = cleanName.replace(/\s*\|\s*TikTok$/i, '').trim();
    }
    const lowerName = cleanName.toLowerCase();
    const isGenericTikTok =
      !cleanName ||
      lowerName === 'tiktok' ||
      lowerName === 'tiktok - make your day' ||
      lowerName === 'log in';
    if (!isGenericTikTok) {
      const safeAvatar = ogImage && isAllowedTikTokImageUrl(ogImage) ? ogImage : null;
      return {
        username: fallbackUsername,
        displayName: cleanName,
        avatarUrl: safeAvatar,
        followers: null,
        verified: false,
      };
    }
  }

  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/tiktok-profile', async (req: Request, res: Response) => {
    const rawUsername = typeof req.query.username === 'string' ? req.query.username : '';
    const username = rawUsername.trim().replace(/^@+/, '').toLowerCase();

    if (!USERNAME_RE.test(username)) {
      res.status(400).json({
        found: false,
        source: 'invalid',
        message: 'اسم المستخدم غير صالح. استخدم حروفاً إنجليزية وأرقاماً أو نقطة وشرطة سفلية فقط.',
      });
      return;
    }

    try {
      const targetUrl = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
      const upstream = await fetchWithTimeout(
        targetUrl,
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
          },
        },
        FETCH_TIMEOUT_MS,
      );

      if (upstream.ok) {
        const html = await upstream.text();
        const parsed = parseProfileFromHtml(html, username);
        if (parsed) {
          res.json({
            found: true,
            source: 'live',
            profile: {
              username: parsed.username,
              displayName: parsed.displayName,
              avatarUrl: parsed.avatarUrl
                ? `/api/avatar-proxy?url=${encodeURIComponent(parsed.avatarUrl)}`
                : null,
              followers: parsed.followers,
              verified: parsed.verified,
            },
          });
          return;
        }
      }
    } catch {
      // Fall through cleanly to demo preview response
    }

    res.json({
      found: false,
      source: 'demo',
      username,
    });
  });

  app.get('/api/avatar-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const safeUrl = isAllowedTikTokImageUrl(rawUrl);

    if (!safeUrl) {
      res.status(400).end();
      return;
    }

    try {
      const upstream = await fetchWithTimeout(
        safeUrl.toString(),
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            Referer: 'https://www.tiktok.com/',
          },
        },
        FETCH_TIMEOUT_MS,
      );

      if (!upstream.ok) {
        res.status(404).end();
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        res.status(415).end();
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_AVATAR_BYTES) {
        res.status(413).end();
        return;
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
        res.status(413).end();
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.status(200).send(buffer);
    } catch {
      res.status(502).end();
    }
  });

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Not Found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
