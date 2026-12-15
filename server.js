import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// package.json ist die einzige Versionsquelle, auch für Audiobookshelf und das Frontend.
const APP_VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const PORT = Number(process.env.PORT || 3080);
const BASE = (process.env.ABS_URL || '').replace(/\/$/, '');
const KEY = process.env.ABS_API_KEY || '';
const LIBRARY = process.env.LIBRARY_ID || '';
const DATA_DIR = process.env.DATA_DIR || '/data';
const starNumber = (name, fallback, min, max) => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    console.warn(`${name}: Ungueltiger Wert, verwende ${fallback}`);
    return fallback;
  }
  return value;
};
const starDecimal = (name, fallback, min, max) => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) {
    console.warn(`${name}: Ungueltiger Wert, verwende ${fallback}`);
    return fallback;
  }
  return value;
};
const starBoolean = (name, fallback) => {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (['true', '1', 'yes', 'on'].includes(raw)) return true;
  if (['false', '0', 'no', 'off'].includes(raw)) return false;
  console.warn(`${name}: Ungueltiger Wert, verwende ${fallback}`);
  return fallback;
};
const DEBUG = starBoolean('DEBUG', false);
const CHILD_NAME = process.env.CHILD_NAME?.trim();
const escapeHtmlText = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const pageText = {
  __BOX_TITLE__: escapeHtmlText(CHILD_NAME ? `${CHILD_NAME}'s Hörspielbox!` : '(M)eine Hörspielbox!'),
  __SLEEP_TITLE__: escapeHtmlText(CHILD_NAME ? `Gute Nacht, ${CHILD_NAME}!` : 'Gute Nacht!'),
  __APP_VERSION__: APP_VERSION,
  __DEBUG__: String(DEBUG)
};
const debug = (event, fields = {}) => { if (DEBUG) console.log(JSON.stringify({time: new Date().toISOString(), level: 'DEBUG', event, ...fields})); };
const clientEvents = new Set('startup online offline load-start load-ok load-error play-request play-response play-error audio-error audio-play audio-waiting audio-stalled audio-metadata audio-ended resume-error track-change sync-error sleep-start sleep-stop sleep-end stars-show stars-hide'.split(' '));
let debugWindow = 0, debugCount = 0;
const fixedStarCount = starNumber('STAR_COUNT', 0, 0, 200);
const configuredStarMin = starNumber('STAR_COUNT_MIN', 30, 0, 200);
const configuredStarMax = starNumber('STAR_COUNT_MAX', 60, 0, 200);
const shootingMin = starNumber('STAR_SHOOTING_MIN', 30, 5, 3600);
const shootingMax = starNumber('STAR_SHOOTING_MAX', 90, 5, 3600);
const starConfig = {
  min: fixedStarCount > 0 ? fixedStarCount : Math.min(configuredStarMin, configuredStarMax),
  max: fixedStarCount > 0 ? fixedStarCount : Math.max(configuredStarMin, configuredStarMax),
  brightness: starNumber('STAR_BRIGHTNESS', 7, 0, 10),
  size: starDecimal('STAR_SIZE', 1, 0, 4) || 1,
  shooting: starBoolean('STAR_SHOOTING', true),
  shootingMin: Math.min(shootingMin, shootingMax),
  shootingMax: Math.max(shootingMin, shootingMax)
};

const sleepScreenEnd = ['keep', 'off'].includes((process.env.SLEEP_SCREEN_END || '').trim().toLowerCase())
  ? process.env.SLEEP_SCREEN_END.trim().toLowerCase() : 'off';

const favoritesFile = path.join(DATA_DIR, 'favorites.json');
// Die Vorschaubilder werden im bestehenden /data Volume dauerhaft gespeichert.
const COVER_DIR = path.join(DATA_DIR, 'covers-v1');
const coverJobs = new Map();
// Alte Cachegenerationen begrenzen, ohne aktuelle Schreibvorgänge anzutasten.
let lastCoverCleanup = 0;
async function cleanOldCovers() {
  const now = Date.now();
  if (now - lastCoverCleanup < 86400000) return;
  lastCoverCleanup = now;
  try {
    for (const name of await fs.readdir(COVER_DIR)) {
      if (!/^[a-zA-Z0-9_-]{1,120}\.[a-f0-9]{24}\.webp$/.test(name)) continue;
      const file = path.join(COVER_DIR, name);
      const stat = await fs.stat(file).catch(() => null);
      if (stat && now - stat.mtimeMs > 7*86400000) await fs.rm(file,{force:true});
    }
  } catch (_) { /* Cachebereinigung ist optional. */ }
}
// Versionskennung aus ABS-Metadaten plus Tagesfenster als Fallback,
// falls ABS eine Coveränderung nicht in updatedAt abbildet.
const coverVersion = item => crypto.createHash('sha256').update(JSON.stringify([
  item.updatedAt ?? null, item.media?.coverPath ?? null, Math.floor(Date.now() / 86400000)
])).digest('hex').slice(0, 24);
const coverCacheHeader = 'public, max-age=86400, stale-while-revalidate=604800';

async function getOptimizedCover(id, version) {
  const key = `${id}.${version}`;
  const destination = path.join(COVER_DIR, `${key}.webp`);
  try { const bytes = await fs.readFile(destination); debug("cover-hit", {id}); return bytes; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }

  // Gleichzeitige Anfragen für dasselbe Cover nur einmal verarbeiten.
  if (coverJobs.has(key)) return coverJobs.get(key);
  const job = (async () => {
    debug("cover-refresh", {id});
    const response = await upstream(`/api/items/${encodeURIComponent(id)}/cover`);
    if (!response.ok) throw new Error(`Cover nicht verfügbar: HTTP ${response.status}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > 12 * 1024 * 1024) throw new Error('Coverdatei zu groß');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 12 * 1024 * 1024) throw new Error('Coverdatei zu groß');
    const output = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(240, 240, { fit: 'cover', position: 'centre', withoutEnlargement: false })
      .webp({ quality: 72, effort: 3 })
      .toBuffer();
    await fs.mkdir(COVER_DIR, { recursive: true });
    const temp = `${destination}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try { await fs.writeFile(temp, output); await fs.rename(temp, destination); }
    finally { await fs.rm(temp, { force: true }).catch(() => {}); }
    void cleanOldCovers();
    return output;
  })();
  coverJobs.set(key, job);
  try { return await job; }
  finally { coverJobs.delete(key); }
}

let favorites = [];
try {
  favorites = JSON.parse(await fs.readFile(favoritesFile, 'utf8'));
  if (!Array.isArray(favorites)) favorites = [];
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Favoriten konnten nicht geladen werden:', error);
}
const saveFavorites = async () => {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temp = `${favoritesFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(favorites));
    await fs.rename(temp, favoritesFile);
  } finally { await fs.rm(temp, { force: true }).catch(() => {}); }
};
let favoritesQueue = Promise.resolve();
const sameOrigin = req => { const origin=req.headers.origin; if(!origin)return true; try { return new URL(origin).host===req.headers.host; }catch{return false;} };

if (!BASE || !KEY) { console.error('ABS_URL und ABS_API_KEY fehlen'); process.exit(1); }
const root = path.resolve('public');
const sessions = new Map();
const idOk = s => /^[a-zA-Z0-9_-]{1,120}$/.test(s);
const json = (res, status, data) => { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}); res.end(JSON.stringify(data)); };
const upstream = async (url, opts={}) => {
  const u = new URL(url, BASE);
  if (u.origin !== new URL(BASE).origin) throw Error('Ungültiger Upstream');
  const started = Date.now();
  const kind = u.pathname.includes('/cover') ? 'cover' : u.pathname.endsWith('/play') ? 'play' : u.pathname.includes('/sync') || u.pathname.includes('/progress') ? 'sync' : u.pathname.includes('/libraries') ? 'library' : 'media';
  const signal = opts.signal ?? AbortSignal.timeout(30000);
  try {
    const response = await fetch(u, { ...opts, headers: { Authorization: `Bearer ${KEY}`, ...(opts.headers || {}) }, signal });
    if (kind !== 'sync' || !response.ok) debug('abs-response', {kind, status: response.status, ms: Date.now()-started});
    return response;
  } catch (error) {
    const reason = signal.aborted ? signal.reason : error;
    const event = reason?.name === 'TimeoutError' ? 'abs-timeout' :
      reason?.name === 'ClientAbortError' ? 'media-client-abort' : 'abs-error';
    debug(event, {kind, ms: Date.now()-started});
    throw error;
  }
};
const api = async (url, opts) => {
  const r = await upstream(url, opts);
  if (!r.ok) throw Error(`Audiobookshelf HTTP ${r.status}: ${(await r.text()).slice(0,180)}`);
  return r.json();
};
const body = async req => {
  let data=''; for await (const c of req) { data+=c; if(data.length>10000) throw Error('Anfrage zu groß'); }
  return JSON.parse(data || '{}');
};
const serveStream = async (res, url, range) => {
  // Bei Streams nur den Empfang der HTTP-Header begrenzen, nicht die Wiedergabedauer.
  const controller = new AbortController();
  const headerTimer = setTimeout(() => controller.abort(new DOMException('Header timeout', 'TimeoutError')), 30000);
  // Beim Titelwechsel oder Schließen des Players den Upstream ebenfalls beenden.
  const onClientClose = () => {
    if (!res.writableFinished && !controller.signal.aborted) {
      controller.abort(new DOMException('Client closed', 'ClientAbortError'));
      debug('media-client-close');
    }
  };
  res.once('close', onClientClose);
  try {
    const r = await upstream(url, {
      headers: range ? { Range: range } : {},
      signal: controller.signal
    });
    clearTimeout(headerTimer);
    if (!r.ok && r.status !== 206) {
      await r.body?.cancel();
      if (!res.destroyed) json(res, r.status, { error: 'Audiodatei nicht verfügbar' });
      return;
    }
    if (res.destroyed) {
      await r.body?.cancel();
      return;
    }
    const headers = {};
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
      const v = r.headers.get(h);
      if (v) headers[h] = v;
    }
    headers['cache-control'] = 'private, no-store';
    res.writeHead(r.status, headers);
    if (r.body) {
      try {
        await pipeline(Readable.fromWeb(r.body), res);
      } catch (error) {
        // Ein bewusst geschlossener Player ist kein Serverfehler.
        if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE' &&
            error.code !== 'ECONNRESET' &&
            !res.destroyed && !controller.signal.aborted) {
          throw error;
        }
      }
    } else {
      res.end();
    }
  } catch (error) {
    if (!controller.signal.aborted || !res.destroyed) throw error;
  } finally {
    clearTimeout(headerTimer);
    res.off('close', onClientClose);
  }
};
const handler = async (req,res) => {
 try {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  if(req.method==='POST' && p==='/api/debug') {
    if (!DEBUG) return json(res,404,{error:'Nicht gefunden'});
    if (!sameOrigin(req) || req.headers['content-type'] !== 'application/json') return json(res,403,{error:'Ungültige Anfrage'});
    const now = Date.now();
    if (now-debugWindow >= 60000) { debugWindow=now; debugCount=0; }
    if (++debugCount > 120) return json(res,429,{error:'Limit'});
    const data = await body(req);
    if (!Array.isArray(data.events) || data.events.length > 20) return json(res,400,{error:'Ungültige Ereignisse'});
    for (const e of data.events) {
      if (!e || !clientEvents.has(e.event)) continue;
      const fields = {};
      for (const k of ['at','ms','status','code','ready','network','track','webview']) if (Number.isSafeInteger(e[k]) && e[k]>=0) fields[k]=e[k];
      debug('client-'+e.event, fields);
    }
    return json(res,200,{ok:true});
  }
  if(req.method==='GET' && p==='/api/favorites') return json(res,200,{favorites});
  // Favoriten direkt per langem Druck ändern, ohne Adminoberfläche.
  if (req.method === 'POST' && p === '/api/favorites/toggle') {
    if (!sameOrigin(req)) return json(res, 403, {error: 'Ungültige Herkunft'});
    const data = await body(req);
    if (!idOk(data.id)) return json(res, 400, {error: 'Ungültige Hörspiel-ID'});
    const result = favoritesQueue.then(async () => {
      const previous = [...favorites];
      const exists = favorites.includes(data.id);
      favorites = exists ? favorites.filter(id => id !== data.id) : [...favorites, data.id];
      try { await saveFavorites(); }
      catch (error) {
        favorites = previous;
        console.error('Favoriten konnten nicht gespeichert werden. Bitte Schreibrechte auf /data prüfen:', error);
        throw error;
      }
      return {favorites: [...favorites], favorite: !exists};
    });
    favoritesQueue = result.catch(() => {});
    return json(res, 200, await result);
  }
  if(req.method==='GET' && p==='/api/books') {
    const libraries = await api('/api/libraries');
    const libs = (libraries.libraries || []).filter(x => x.mediaType === 'book' && (!LIBRARY || x.id === LIBRARY));
    const books=[];
    for(const lib of libs) {
      let page=0,total=0;
      do {
        const data=await api(`/api/libraries/${encodeURIComponent(lib.id)}/items?limit=100&page=${page}&sort=media.metadata.title`);
        const results=data.results || [];
        books.push(...results.filter(x=>x.mediaType==='book').map(x=>({id:x.id,title:x.media?.metadata?.title || x.media?.title || 'Hörspiel',cover:`/api/cover/${x.id}?v=${coverVersion(x)}`})));
        total=Number(data.total || 0);page++;
        if(!results.length) break;
      } while(page*100<total && page<100);
    }
    return json(res,200,{books});
  }
  const cover=p.match(/^\/api\/cover\/([^/]+)$/);
  if(req.method==='GET' && cover && idOk(cover[1])) {
    // Versionierte URLs invalidieren Browser- und Servercache gemeinsam.
    const id = cover[1];
    try {
      const version = u.searchParams.get('v') || 'legacy';
      if (!/^(?:[a-f0-9]{24}|legacy)$/.test(version)) return json(res,400,{error:'Ungültige Coverversion'});
      const data = await getOptimizedCover(id, version);
      res.writeHead(200, {
        'content-type': 'image/webp',
        'content-length': data.length,
        'cache-control': coverCacheHeader,
        'x-content-type-options': 'nosniff'
      });
      res.end(data);
    } catch (error) {
      // Bei defekten oder nicht unterstützten Bildern bleibt die alte Route nutzbar.
      console.warn(`Cover ${id}: Optimierung fehlgeschlagen:`, error.message);
      return await serveStream(res, `/api/items/${id}/cover`, null);
    }
    return;
  }
  const play=p.match(/^\/api\/play\/([^/]+)$/);
  if(req.method==='POST' && play && idOk(play[1])) {
    const session=await api(`/api/items/${play[1]}/play`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deviceInfo:{deviceId:'hoerspielbox-echo8',clientName:'Hoerspielbox',clientVersion:APP_VERSION,manufacturer:'Amazon',model:'Echo Show 8'},supportedMimeTypes:['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm'],mediaPlayer:'html5'})});
    sessions.set(session.id,{tracks:session.audioTracks||[],libraryItemId:session.libraryItemId||play[1],created:Date.now()});
    for(const [k,v] of sessions) if(Date.now()-v.created>86400000) sessions.delete(k);
    const tracks=(session.audioTracks||[]).map((t,i)=>({index:i,startOffset:Number(t.startOffset||0),duration:Number(t.duration||0),url:`/api/audio/${encodeURIComponent(session.id)}/${i}`}));
    return json(res,200,{id:session.id,libraryItemId:session.libraryItemId,currentTime:Number(session.currentTime||0),duration:Number(session.duration||0),tracks});
  }
  const audio=p.match(/^\/api\/audio\/([^/]+)\/(\d+)$/);
  if(req.method==='GET' && audio && idOk(audio[1])) {
    const s=sessions.get(audio[1]);
    const t=s?.tracks?.[Number(audio[2])];
    if(!t || !t.contentUrl || !t.contentUrl.startsWith('/')) { debug('audio-track-missing'); return json(res,404,{error:'Track nicht gefunden'}); }
    return await serveStream(res,t.contentUrl,req.headers.range);
  }
  const sync=p.match(/^\/api\/sync\/([^/]+)$/);
  if(req.method==='POST' && sync && idOk(sync[1])) {
    const b=await body(req);
    const currentTime=Math.max(0,Number(b.currentTime)||0);
    const timeListened=Math.max(0,Math.min(120,Number(b.timeListened)||0));
    // Manche Audiobookshelf-Versionen kennen die Session-Sync-Route nicht
    // oder haben die Session bereits verworfen. In diesem Fall den Fortschritt
    // direkt am Bibliothekseintrag speichern.
    const session = sessions.get(sync[1]);
    if (!session?.progressFallback) {
      const response = await upstream(`/api/session/${encodeURIComponent(sync[1])}/sync`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentTime, timeListened })
      });
      if (response.ok) {
        await response.body?.cancel();
        return json(res,200,{ok:true});
      }
      if (response.status !== 404) {
        const detail = (await response.text()).slice(0, 180);
        throw new Error(`Audiobookshelf Sync HTTP ${response.status}: ${detail}`);
      }
      await response.body?.cancel();
    }
    const itemId = session?.libraryItemId;
    if (!itemId || !idOk(itemId)) {
      return json(res,404,{error:'Hörsession nicht mehr verfügbar'});
    }
    const fallback = await upstream(`/api/me/progress/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentTime })
    });
    if (!fallback.ok) {
      const detail = (await fallback.text()).slice(0, 180);
      throw new Error(`Audiobookshelf Fortschritt HTTP ${fallback.status}: ${detail}`);
    }
    await fallback.body?.cancel();
    if (!session.progressFallback) {
      session.progressFallback = true;
      debug('sync-fallback-active', {status:fallback.status});
    }
    return json(res,200,{ok:true,method:'progress'});
  }
  if(req.method==='GET' && p==='/api/night-stars/config') return json(res,200,{...starConfig, sleepScreenEnd});
  if(req.method==='GET' && p==='/VERSION.txt') {
    res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});
    res.end(APP_VERSION + '\n');return;
  }
  if(req.method==='GET' && p==='/app.js') {
    const file=await fs.readFile(path.join(root,'app.js'));
    res.writeHead(200,{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(file);return;
  }
  if(req.method==='GET' && (p==='/' || p==='/index.html')) {
    const template=await fs.readFile(path.join(root,'index.html'),'utf8');
    const file=template.replace(/__(?:BOX_TITLE|SLEEP_TITLE|APP_VERSION|DEBUG)__/g, placeholder => pageText[placeholder]);
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(file);return;
  }
  json(res,404,{error:'Nicht gefunden'});
 } catch(e) {console.error(e);if(!res.headersSent)json(res,502,{error:e.message});else res.destroy();}
};
// Fehlende Schreibrechte sind eine häufige Ursache für defekte Favoriten.
// Bereits beim Start auf einen falsch eingebundenen Datenordner hinweisen.
fs.mkdir(DATA_DIR, { recursive: true })
  .then(() => fs.access(DATA_DIR, 2))
  .then(() => console.log(`Datenverzeichnis ${DATA_DIR}: beschreibbar`))
  .catch(error => {
    console.error(`Datenverzeichnis ${DATA_DIR}: KEINE Schreibrechte (${error.message}). ` +
      'Bitte Eigentümer und UID/GID des Docker-Benutzers prüfen.');
  });
debug("startup", {version: APP_VERSION});
http.createServer(handler).listen(PORT,'0.0.0.0',()=>console.log(`Hörspielbox auf Port ${PORT}`));
