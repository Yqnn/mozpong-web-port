// Runtime game data extracted from the original MozPong 1.0.5 resource fork.
//
// The original resource fork is not redistributed.  `assets/gamedata.json`
// contains only the level tables (`DfTy`, `EgPS`), the two string lists used by
// the high-score screen, and the sound-name -> resource-id map.  Images and
// audio are pre-decoded PNG/WAV assets.

import { Face } from './engine.js';

const ROMAN = (() => {
  // MacRoman high half.  Only the printable characters used by the game.
  const high = [
    'Ä', 'Å', 'Ç', 'É', 'Ñ', 'Ö', 'Ü', 'á', 'à', 'â', 'ä', 'ã', 'å', 'ç', 'é', 'è',
    'ê', 'ë', 'í', 'ì', 'î', 'ï', 'ñ', 'ó', 'ò', 'ô', 'ö', 'õ', 'ú', 'ù', 'û', 'ü',
    '†', '°', '¢', '£', '§', '•', '¶', 'ß', '®', '©', '™', '´', '¨', '≠', 'Æ', 'Ø',
    '∞', '±', '≤', '≥', '¥', 'µ', '∂', 'Σ', 'Π', 'π', '∫', 'ª', 'º', 'Ω', 'æ', 'ø',
    '¿', '¡', '¬', '√', 'ƒ', '≈', '∆', '«', '»', '…', ' ', 'À', 'Ã', 'Õ', 'Œ', 'œ',
    '–', '—', '“', '”', '‘', '’', '÷', '◊', 'ÿ', 'Ÿ', '⁄', '€', '‹', '›', 'ﬁ', 'ﬂ',
    '‡', '·', '‚', '„', '‰', 'Â', 'Ê', 'Á', 'Ë', 'È', 'Í', 'Î', 'Ï', 'Ì', 'Ó', 'Ô',
    '', 'Ò', 'Ú', 'Û', 'Ù', 'ı', 'ˆ', '˜', '¯', '˘', '˙', '˚', '¸', '˝', '˛', 'ˇ',
  ];
  return high;
})();

function decodeRoman(bytes) {
  let s = '';
  for (const b of bytes) {
    if (b < 0x80) s += String.fromCharCode(b);
    else s += ROMAN[b - 0x80] ?? '?';
  }
  return s;
}

function decodeJapanese(bytes) {
  try {
    return new TextDecoder('shift_jis').decode(bytes);
  } catch {
    return decodeRoman(bytes);
  }
}

export class GameData {
  constructor(raw) {
    this.dfTy = (raw.dfTy ?? []).map(decodeBase64);
    this.egps = (raw.egps ?? []).map(decodeBase64);
    this.egpsGameOver = decodeBase64(raw.egpsGameOver ?? '');
    this.strings = new Map();
    for (const [id, encoded] of Object.entries(raw.strings ?? {})) {
      this.strings.set(+id, decodeBase64(encoded));
    }
    this.sounds = raw.sounds ?? {};
  }

  get(type, id) {
    if (type === 'DfTy') return this.dfTy[id - 128] ?? null;
    if (type === 'EgPS') {
      return id === 228 ? this.egpsGameOver : this.egps[id - 128] ?? null;
    }
    return null;
  }

  // STR# resource: short count followed by Pascal strings.
  getStringList(id, japanese = false) {
    const data = this.strings.get(id | 0);
    if (!data) return [];
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const count = dv.getUint16(0);
    const out = [];
    let p = 2;
    for (let i = 0; i < count; i++) {
      const len = data[p++];
      const bytes = data.subarray(p, p + len);
      p += len;
      out.push(japanese ? decodeJapanese(bytes) : decodeRoman(bytes));
    }
    return out;
  }

  getIndString(listId, index, japanese = false) {
    return this.getStringList(listId, japanese)[index - 1] ?? '';
  }

  idByName(type, name) {
    return type === 'snd ' ? (this.sounds[name] ?? null) : null;
  }
}

function decodeBase64(text) {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------------------
// Image asset loader.  PNGs were produced from the original PICT/cicn bytes;
// they are decoded to RGBA ImageData once and kept as plain byte arrays so the
// renderer never depends on browser compositing.
// ---------------------------------------------------------------------------
// The original runs on a Mac 8-bit display.  The emulator/reference capture
// shows the palette through the classic Mac display gamma, which makes the
// PICT colours noticeably softer than the raw palette values.  Apply the
// recovered display curve to pictures/icons only; game text colours are
// already specified in the softened display space.
const DISPLAY_GAMMA = 0.6776;
const GAMMA_LUT = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) t[i] = Math.round(255 * Math.pow(i / 255, DISPLAY_GAMMA));
  return t;
})();

async function loadImageData(url) {
  const img = new Image();
  img.src = url;
  await new Promise((resolve, reject) => {
    if (img.complete && img.naturalWidth) return resolve();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`failed to load ${url}`));
  });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = GAMMA_LUT[d[i]];
    d[i + 1] = GAMMA_LUT[d[i + 1]];
    d[i + 2] = GAMMA_LUT[d[i + 2]];
  }
  return { width: c.width, height: c.height, data: d };
}

export async function loadPictureUrl(url) {
  return loadImageData(url);
}

export class Assets {
  constructor() {
    this.manifest = null;
    this.gameData = null;
    this.pictures = new Map(); // PICT id -> ImageData-like
    this.icons = new Map();    // cicn id -> ImageData-like
    this.facesPP = new Map();  // "color:mask" -> Face
    this.facesCicn = new Map();
    this.sounds = new Map();   // id -> AudioBuffer (filled by audio.js)
    this.audioUrls = new Map();
    this.japanese = false;
  }

  async load() {
    const [manifest, gameData] = await Promise.all([
      fetch('assets/manifest.json').then(r => r.json()),
      fetch('assets/gamedata.json').then(r => r.json()),
    ]);
    this.manifest = manifest;
    this.gameData = new GameData(gameData);
    for (const [id, url] of Object.entries(manifest.snd)) this.audioUrls.set(+id, url);
    return this;
  }

  async getPicture(id) {
    id = id | 0;
    if (this.pictures.has(id)) return this.pictures.get(id);
    const url = this.manifest.pict[String(id)];
    if (!url) throw new Error(`missing PICT ${id}`);
    const img = await loadImageData(url);
    this.pictures.set(id, img);
    return img;
  }

  async getIcon(id) {
    id = id | 0;
    if (this.icons.has(id)) return this.icons.get(id);
    const url = this.manifest.cicn[String(id)];
    if (!url) throw new Error(`missing cicn ${id}`);
    const img = await loadImageData(url);
    this.icons.set(id, img);
    return img;
  }

  // SATGetFacePP(colourPict, maskPict, bwPict)
  async getFacePP(colorId, _bwColorId = 0, bwId = 0) {
    const key = `${colorId}:${bwId}`;
    if (this.facesPP.has(key)) return this.facesPP.get(key);
    const [color, mask] = await Promise.all([
      this.getPicture(colorId),
      bwId ? this.getPicture(bwId) : null,
    ]);
    let face;
    if (mask && mask.width === color.width && mask.height === color.height) {
      face = Face.fromPICT(color, mask);
    } else {
      // No mask / mismatched mask: treat as fully opaque colour picture.
      face = new Face(color.width, color.height);
      face.rgba.set(color.data);
    }
    face.resourceId = colorId;
    this.facesPP.set(key, face);
    return face;
  }

  // SATGetFace(cicnID)
  async getFaceCicn(id) {
    id = id | 0;
    if (this.facesCicn.has(id)) return this.facesCicn.get(id);
    const icon = await this.getIcon(id);
    const face = Face.fromIcon(icon);
    face.id = id;
    this.facesCicn.set(id, face);
    return face;
  }

  async preloadAll(onProgress = null) {
    const ids = [
      ...Object.keys(this.manifest.pict).map(id => ['pict', +id]),
      ...Object.keys(this.manifest.cicn).map(id => ['cicn', +id]),
    ];
    let done = 0;
    const total = ids.length || 1;
    const jobs = ids.map(([kind, id]) => {
      const job = kind === 'pict' ? this.getPicture(id) : this.getIcon(id);
      return job.then(() => {
        done++;
        if (onProgress) onProgress(done, total);
      });
    });
    await Promise.all(jobs);
  }

  getPictureSync(id) {
    return this.pictures.get(id | 0) ?? null;
  }

  getFacePPSync(colorId, _bwColorId = 0, bwId = 0) {
    const key = `${colorId}:${bwId}`;
    if (this.facesPP.has(key)) return this.facesPP.get(key);
    const color = this.getPictureSync(colorId);
    const mask = bwId ? this.getPictureSync(bwId) : null;
    if (!color) return null;
    let face;
    if (mask && mask.width === color.width && mask.height === color.height) {
      face = Face.fromPICT(color, mask);
    } else {
      face = new Face(color.width, color.height);
      face.rgba.set(color.data);
    }
    face.resourceId = colorId;
    this.facesPP.set(key, face);
    return face;
  }

  getFaceCicnSync(id) {
    id |= 0;
    if (this.facesCicn.has(id)) return this.facesCicn.get(id);
    const icon = this.icons.get(id);
    if (!icon) return null;
    const face = Face.fromIcon(icon);
    face.id = id;
    this.facesCicn.set(id, face);
    return face;
  }

  // Preload a list of faces in parallel.
  async preloadFacesPP(list) {
    await Promise.all(list.map(([c, m, b]) => this.getFacePP(c, m, b)));
  }
}
