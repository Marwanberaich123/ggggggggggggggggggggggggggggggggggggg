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
  '.tiktokcdn-asia.com',
  '.muscdn.com',
  '.ibyteimg.com',
  '.byteimg.com',
  '.ibytedtos.com',
  '.byteoversea.com',
  '.ttwstatic.com',
  '.tiktokv.com',
  '.tiktok.com',
];

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 7000;
const PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;
const PROFILE_CACHE_MAX = 150;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface CachedProfilePayload {
  found: boolean;
  source: 'live' | 'not_found';
  profile?: {
    username: string;
    displayName: string;
    avatarUrl: string | null;
    followers: number | null;
    verified: boolean;
  };
  username?: string;
  expiresAt: number;
}

const profileCache = new Map<string, CachedProfilePayload>();

function getCachedProfile(username: string): CachedProfilePayload | null {
  const entry = profileCache.get(username);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    profileCache.delete(username);
    return null;
  }
  return entry;
}

function setCachedProfile(username: string, payload: Omit<CachedProfilePayload, 'expiresAt'>): void {
  if (profileCache.size >= PROFILE_CACHE_MAX) {
    const oldestKey = profileCache.keys().next().value;
    if (oldestKey) profileCache.delete(oldestKey);
  }
  profileCache.set(username, {...payload, expiresAt: Date.now() + PROFILE_CACHE_TTL_MS});
}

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

function isAllowedTikTokPageUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'www.tiktok.com' && host !== 'tiktok.com') return null;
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

type ParseResult =
  | {status: 'found'; profile: ParsedProfile}
  | {status: 'not_found'}
  | {status: 'unknown'};

function pickSafeAvatar(candidates: unknown[]): string | null {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const safe = isAllowedTikTokImageUrl(candidate.trim());
      if (safe) return safe.toString();
    }
  }
  return null;
}

function parseProfileFromHtml(html: string, fallbackUsername: string): ParseResult {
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
        const safeAvatar = pickSafeAvatar([
          user.avatarMedium,
          user.avatarLarger,
          user.avatarThumb,
        ]);
        const followerCount =
          typeof stats?.followerCount === 'number' && Number.isFinite(stats.followerCount)
            ? stats.followerCount
            : null;
        return {
          status: 'found',
          profile: {
            username: user.uniqueId,
            displayName:
              typeof user.nickname === 'string' && user.nickname.trim()
                ? user.nickname.trim()
                : user.uniqueId,
            avatarUrl: safeAvatar,
            followers: followerCount,
            verified: Boolean(user.verified),
          },
        };
      }
      const statusCode = Number(userDetail?.statusCode);
      if (statusCode === 10202 || statusCode === 10221 || statusCode === 10222) {
        return {status: 'not_found'};
      }
    } catch {
      // Continue to fallback parsers
    }
  }

  // 2. Try OpenGraph meta tags
  const ogTitle = extractMetaContent(html, 'og:title');
  const ogImage = extractMetaContent(html, 'og:image');
  if (ogTitle || ogImage) {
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
      const safeAvatar = pickSafeAvatar([ogImage]);
      return {
        status: 'found',
        profile: {
          username: fallbackUsername,
          displayName: cleanName,
          avatarUrl: safeAvatar,
          followers: null,
          verified: false,
        },
      };
    }
  }

  return {status: 'unknown'};
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTikTokPage(initialUrl: string): Promise<globalThis.Response | null> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop < 3; hop += 1) {
    const safePage = isAllowedTikTokPageUrl(currentUrl);
    if (!safePage) return null;
    const res = await fetchWithTimeout(
      safePage.toString(),
      {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8',
        },
      },
      FETCH_TIMEOUT_MS,
    );
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      currentUrl = new URL(loc, safePage).toString();
      continue;
    }
    return res;
  }
  return null;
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

    const cached = getCachedProfile(username);
    if (cached) {
      res.json({
        found: cached.found,
        source: cached.source,
        profile: cached.profile,
        username: cached.username,
      });
      return;
    }

    try {
      const targetUrl = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
      const upstream = await fetchTikTokPage(targetUrl);

      if (upstream && upstream.ok) {
        const html = await upstream.text();
        const parsed = parseProfileFromHtml(html, username);
        if (parsed.status === 'found') {
          const payload = {
            found: true,
            source: 'live' as const,
            profile: {
              username: parsed.profile.username,
              displayName: parsed.profile.displayName,
              avatarUrl: parsed.profile.avatarUrl
                ? `/api/avatar-proxy?url=${encodeURIComponent(parsed.profile.avatarUrl)}`
                : null,
              followers: parsed.profile.followers,
              verified: parsed.profile.verified,
            },
          };
          setCachedProfile(username, payload);
          res.json(payload);
          return;
        }
        if (parsed.status === 'not_found') {
          const payload = {
            found: false,
            source: 'not_found' as const,
            username,
          };
          setCachedProfile(username, payload);
          res.json(payload);
          return;
        }
      }
    } catch {
      // Fall through cleanly to fallback response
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
            'User-Agent': BROWSER_UA,
            Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.8',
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
