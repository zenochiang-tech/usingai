import * as THREE from 'three';

const DB_NAME = 'luminous-christmas-db';
const STORE_NAME = 'photos';
const DB_VERSION = 1;

const DEFAULT_MEMORIES = [
  {
    title: 'Winter Magic ❄️',
    palette: ['#0f2847', '#1d4e89', '#f7d070'],
    motif: 'snowglobe',
  },
  {
    title: 'Golden Christmas ✨',
    palette: ['#2b0f18', '#6b1d2f', '#fde68a'],
    motif: 'tree',
  },
  {
    title: 'Starry Eve 🌟',
    palette: ['#091326', '#1e293b', '#93c5fd'],
    motif: 'stars',
  },
  {
    title: 'Warm Wishes 🔥',
    palette: ['#26140c', '#7c2d12', '#fdba74'],
    motif: 'candle',
  },
  {
    title: 'Midnight Snowfall 🌨️',
    palette: ['#081c24', '#134e4a', '#99f6e4'],
    motif: 'aurora',
  },
  {
    title: 'Holiday Cheers 🎁',
    palette: ['#1e1035', '#4c1d95', '#f9a8d4'],
    motif: 'gift',
  },
  {
    title: 'Peace & Joy 🕊️',
    palette: ['#06241b', '#065f46', '#a7f3d0'],
    motif: 'wreath',
  },
  {
    title: 'Happy New Year 🎆',
    palette: ['#1b1124', '#581c87', '#fde047'],
    motif: 'fireworks',
  },
];

function openPhotoDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePhotoRecords(records) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const rec of records) {
      store.put(rec);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function clearSavedPhotos() {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function getAllSavedRecords() {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const list = req.result || [];
      // Newest first
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(list);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}

/**
 * Draw a Polaroid-framed canvas texture from either a procedural motif or a loaded ImageBitmap.
 */
function renderPolaroidCanvas(drawPhotoFn, caption) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 610;
  const ctx = canvas.getContext('2d');

  // Polaroid outer paper (soft warm cream to avoid glare)
  ctx.fillStyle = '#ebe4d5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle gold inner border
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  // Photo viewport
  const px = 28;
  const py = 28;
  const pw = canvas.width - 56;
  const ph = 460;

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  drawPhotoFn(ctx, px, py, pw, ph);
  ctx.restore();

  // Caption
  ctx.fillStyle = '#33291e';
  ctx.font = '600 24px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, canvas.width / 2, 548, canvas.width - 60);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function drawBitmapCover(ctx, bitmap, x, y, w, h) {
  const imgAspect = bitmap.width / bitmap.height;
  const boxAspect = w / h;
  let sx = 0,
    sy = 0,
    sw = bitmap.width,
    sh = bitmap.height;
  if (imgAspect > boxAspect) {
    sw = bitmap.height * boxAspect;
    sx = (bitmap.width - sw) / 2;
  } else {
    sh = bitmap.width / boxAspect;
    sy = (bitmap.height - sh) / 2;
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, x, y, w, h);
}

function drawProceduralScene(ctx, x, y, w, h, memory) {
  const [c1, c2, accent] = memory.palette;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Soft ambient glow
  const radial = ctx.createRadialGradient(
    x + w * 0.5,
    y + h * 0.45,
    10,
    x + w * 0.5,
    y + h * 0.45,
    w * 0.6
  );
  radial.addColorStop(0, `${accent}55`);
  radial.addColorStop(1, 'transparent');
  ctx.fillStyle = radial;
  ctx.fillRect(x, y, w, h);

  // Twinkling bokeh stars
  for (let i = 0; i < 48; i++) {
    const sx = x + (((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1) * w;
    const sy = y + (((Math.sin(i * 78.233) * 19341.123) % 1 + 1) % 1) * h;
    const r = (i % 4) + 1.2;
    ctx.fillStyle = i % 3 === 0 ? accent : 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central festive silhouette
  const cx = x + w / 2;
  const cy = y + h * 0.52;
  ctx.save();
  ctx.translate(cx, cy);

  if (memory.motif === 'tree' || memory.motif === 'snowglobe') {
    for (let layer = 0; layer < 4; layer++) {
      const lw = 150 - layer * 28;
      const ly = 70 - layer * 45;
      ctx.fillStyle = layer % 2 === 0 ? 'rgba(52, 211, 153, 0.85)' : 'rgba(16, 185, 129, 0.9)';
      ctx.beginPath();
      ctx.moveTo(0, ly - 70);
      ctx.lineTo(-lw / 2, ly);
      ctx.lineTo(lw / 2, ly);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, -142, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (memory.motif === 'gift') {
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(-58, -42, 116, 100);
    ctx.fillStyle = accent;
    ctx.fillRect(-10, -42, 20, 100);
    ctx.fillRect(-58, -4, 116, 20);
  } else {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    for (let a = 0; a < 12; a++) {
      const angle = (a * Math.PI) / 6;
      const len = a % 2 === 0 ? 95 : 52;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
      ctx.stroke();
    }
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createDefaultPhotoItems() {
  return DEFAULT_MEMORIES.map((mem, idx) => {
    const texture = renderPolaroidCanvas(
      (ctx, x, y, w, h) => drawProceduralScene(ctx, x, y, w, h, mem),
      mem.title
    );
    return {
      id: `default-${idx}`,
      caption: mem.title,
      texture,
    };
  });
}

async function compressImageToBlob(bitmap) {
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.88);
  });
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;

/**
 * Scan ./img/list.json (or fallback to directory listing) and load all images in parallel batches.
 */
export async function loadFolderPhotoItems(onBatch) {
  try {
    const imgBaseUrl = new URL('../img/', import.meta.url).href;
    const listUrl = new URL(`../img/list.json?t=${Date.now()}`, import.meta.url).href;
    let imageHrefs = [];
    const listRes = await fetch(listUrl);
    if (listRes.ok) {
      const list = await listRes.json();
      if (Array.isArray(list)) {
        imageHrefs = list
          .filter((name) => typeof name === 'string' && IMAGE_EXT_RE.test(name))
          .map((name) => encodeURIComponent(name));
      }
    }

    if (imageHrefs.length === 0) {
      const res = await fetch(`${imgBaseUrl}?t=${Date.now()}`);
      if (!res.ok) return [];
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const links = Array.from(doc.querySelectorAll('a[href]'));

      for (const a of links) {
        const rawHref = a.getAttribute('href') || '';
        const cleanHref = rawHref.split('?')[0].split('#')[0];
        if (!IMAGE_EXT_RE.test(cleanHref)) continue;
        imageHrefs.push(rawHref);
      }
    }

    if (imageHrefs.length === 0) return [];

    const items = [];
    const CONCURRENCY = 6;
    let nextIdx = 0;
    let firstEmitted = false;

    async function worker() {
      while (nextIdx < imageHrefs.length) {
        const idx = nextIdx++;
        const href = imageHrefs[idx];
        try {
          const url = new URL(href, imgBaseUrl).href;
          const imgRes = await fetch(url);
          if (!imgRes.ok) continue;
          const blob = await imgRes.blob();
          const bitmap = await createImageBitmap(blob);

          const decodedName = decodeURIComponent(href.split('/').pop() || '');
          const caption = decodedName.replace(/\.[^.]+$/, '').slice(0, 24) || 'Holiday Memory';

          const texture = renderPolaroidCanvas(
            (ctx, x, y, w, h) => drawBitmapCover(ctx, bitmap, x, y, w, h),
            caption
          );
          bitmap.close();

          items[idx] = {
            id: `folder-${decodedName}`,
            caption,
            texture,
            isUser: true,
          };

          const loadedCount = items.filter(Boolean).length;
          if (!firstEmitted && loadedCount >= Math.min(8, imageHrefs.length)) {
            firstEmitted = true;
            if (typeof onBatch === 'function') {
              onBatch(items.filter(Boolean));
            }
          }
        } catch (err) {
          console.warn('Failed to load image from img folder:', href, err);
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, imageHrefs.length) }, () => worker())
    );

    const finalItems = items.filter(Boolean);
    if (typeof onBatch === 'function' && finalItems.length > 0) {
      onBatch(finalItems);
    }
    return finalItems;
  } catch (err) {
    console.warn('Failed to scan ./img/ folder:', err);
    return [];
  }
}

export async function loadSavedUserPhotoItems() {
  try {
    const records = await getAllSavedRecords();
    const items = [];
    for (const rec of records) {
      if (!rec.blob) continue;
      const bitmap = await createImageBitmap(rec.blob);
      const texture = renderPolaroidCanvas(
        (ctx, x, y, w, h) => drawBitmapCover(ctx, bitmap, x, y, w, h),
        rec.caption
      );
      bitmap.close();
      items.push({
        id: rec.id,
        caption: rec.caption,
        texture,
        isUser: true,
      });
    }
    return items;
  } catch (err) {
    console.warn('Failed to load saved photos from IndexedDB:', err);
    return [];
  }
}

export async function loadUserPhotoItems(fileList) {
  const items = [];
  const recordsToSave = [];
  const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));

  for (const file of files) {
    const bitmap = await createImageBitmap(file);
    const caption = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Holiday Memory';
    const id = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const texture = renderPolaroidCanvas(
      (ctx, x, y, w, h) => drawBitmapCover(ctx, bitmap, x, y, w, h),
      caption
    );

    const blob = await compressImageToBlob(bitmap);
    bitmap.close();

    recordsToSave.push({
      id,
      caption,
      blob,
      createdAt: Date.now(),
    });

    items.push({
      id,
      caption,
      texture,
      isUser: true,
    });
  }

  if (recordsToSave.length > 0) {
    try {
      await savePhotoRecords(recordsToSave);
    } catch (err) {
      console.warn('Failed to save photos to IndexedDB:', err);
    }
  }

  return items;
}
