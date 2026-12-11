/*
 * 谱师工具后端处理器
 * - 图片剪裁、音频转换、ZIP 合并、NCM 转换、MC/MCZ 转 TXT
 * - 所有上传先落到 data/toolbox-tmp，处理完成或失败后在 finally 中删除
 * - 统一上传大小、文件数量、并发、频率与超时限制
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import Busboy from 'busboy';
import JSZip from 'jszip';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import bmp from 'bmp-js';
import { GifReader } from 'omggif';
import decodeWav from '@audio/decode-wav';
import decodeMp3 from '@audio/decode-mp3';
import decodeVorbis from '@audio/decode-vorbis';
import decodeOpus from '@audio/decode-opus';
import decodeFlac from '@audio/decode-flac';
import decodeMp4 from '@audio/decode-mp4';
import decodeAac from '@audio/decode-aac';
import encodeMp3 from '@audio/encode-mp3';
import encodeWav from '@audio/encode-wav';
import encodeOgg from '@audio/encode-ogg';
import encodeFlac from '@audio/encode-flac';

const MB = 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const MAX_AUDIO_SECONDS = 10 * 60;
const MAX_OUTPUT_BYTES = 120 * MB;
const MAX_ZIP_UNCOMPRESSED = 300 * MB;
const MAX_ZIP_ENTRIES = 5000;
const MAX_MC_NOTES = 200_000;
const RATE_WINDOW_MS = 60_000;
const STALE_MS = 60 * 60 * 1000;

export const TOOL_LIMITS = {
  image: { maxBytes: 12 * MB, totalBytes: 13 * MB, files: 1, fields: 4, timeoutMs: 45_000, maxPixels: MAX_PIXELS },
  audio: { maxBytes: 30 * MB, totalBytes: 31 * MB, files: 1, fields: 8, timeoutMs: 150_000, maxSeconds: MAX_AUDIO_SECONDS },
  zip: { maxBytes: 20 * MB, totalBytes: 60 * MB, files: 20, fields: 4, timeoutMs: 150_000, maxEntries: MAX_ZIP_ENTRIES, maxUncompressed: MAX_ZIP_UNCOMPRESSED },
  ncm: { maxBytes: 30 * MB, totalBytes: 31 * MB, files: 1, fields: 4, timeoutMs: 90_000 },
  mc: { maxBytes: 20 * MB, totalBytes: 42 * MB, files: 3, fields: 10, timeoutMs: 90_000, maxNotes: MAX_MC_NOTES },
};

const AUDIO_OUTPUT = {
  mp3: { mime: 'audio/mpeg', ext: 'mp3' },
  wav: { mime: 'audio/wav', ext: 'wav' },
  ogg: { mime: 'audio/ogg', ext: 'ogg' },
  flac: { mime: 'audio/flac', ext: 'flac' },
};

class ToolError extends Error {
  constructor(status, message, code = 'TOOL_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function fail(status, message, code) {
  throw new ToolError(status, message, code);
}

function userFailure(error, message) {
  if (error instanceof ToolError) throw error;
  console.warn('[toolbox]', error?.message || error);
  fail(400, message, 'PROCESS_FAILED');
}

function humanBytes(value) {
  const n = Number(value) || 0;
  if (n >= MB) return `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function safeFilename(input, fallback = 'file') {
  let name = path.basename(String(input || '')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  name = name.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').slice(0, 120);
  if (!name || name === '.' || name === '..') name = fallback;
  return name;
}

function extOf(name) {
  const m = String(name || '').match(/\.([a-z0-9]{1,8})$/i);
  return m ? m[1].toLowerCase() : '';
}

function baseOf(name) {
  return String(name || '').replace(/\.[a-z0-9]{1,8}$/i, '').slice(0, 80) || 'output';
}

function readU32LE(buf, off) {
  if (off + 4 > buf.length) fail(400, '文件结构不完整', 'BAD_FILE');
  return buf.readUInt32LE(off);
}

function encodeSummary(value) {
  return Buffer.from(JSON.stringify(value || {}), 'utf8').toString('base64url');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendError(res, status, message, code = 'TOOL_ERROR', extra = {}) {
  if (res.headersSent) {
    try { res.destroy(); } catch { /* ignore */ }
    return;
  }
  sendJson(res, status, { ok: false, error: message, code, ...extra });
}

function sendBinary(res, data, filename, mime, summary = null) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const safeName = safeFilename(filename, 'result.bin');
  const fallback = safeName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'result.bin';
  const headers = {
    'Content-Type': mime || 'application/octet-stream',
    'Content-Length': buffer.length,
    'Content-Disposition': `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (summary) {
    const encoded = encodeSummary(summary);
    if (encoded.length < 7000) headers['X-Tool-Summary'] = encoded;
  }
  res.writeHead(200, headers);
  res.end(buffer);
}

/* ---------------- multipart ---------------- */

function parseMultipart(req, limits, tmpDir) {
  return new Promise((resolve, reject) => {
    let busboy;
    try {
      busboy = Busboy({
        headers: req.headers,
        limits: {
          files: limits.files,
          fileSize: limits.maxBytes,
          fields: limits.fields,
          parts: limits.files + limits.fields + 4,
          fieldSize: 16 * 1024,
        },
      });
    } catch {
      reject(new ToolError(400, '上传格式不正确', 'BAD_MULTIPART'));
      return;
    }

    const fields = {};
    const files = [];
    const writes = [];
    let total = 0;
    let settled = false;

    const abort = (err) => {
      if (settled) return;
      settled = true;
      try { req.unpipe(busboy); } catch { /* ignore */ }
      for (const file of files) {
        try { file.stream?.destroy(); } catch { /* ignore */ }
        try { file.output?.destroy(); } catch { /* ignore */ }
      }
      try { req.resume(); } catch { /* ignore */ }
      reject(err);
    };

    busboy.on('file', (field, stream, info) => {
      const filename = safeFilename(info.filename, field || 'upload');
      const ext = extOf(filename).slice(0, 10);
      const temp = path.join(tmpDir, `${crypto.randomUUID()}${ext ? `.${ext}` : ''}`);
      const output = fs.createWriteStream(temp, { flags: 'wx' });
      const file = { field, filename, mime: String(info.mimeType || ''), path: temp, size: 0, stream, output };
      files.push(file);
      const done = new Promise((resolveWrite, rejectWrite) => {
        output.on('close', () => { file.size = output.bytesWritten || 0; resolveWrite(); });
        output.on('error', rejectWrite);
      });
      writes.push(done);
      done.catch(() => { /* 由主流程统一处理，避免未处理的 Promise 拒绝 */ });

      stream.on('data', (chunk) => {
        total += chunk.length;
        if (total > limits.totalBytes) {
          stream.destroy();
          output.destroy();
          abort(new ToolError(413, `上传文件总大小不能超过 ${humanBytes(limits.totalBytes)}`, 'TOO_LARGE'));
        }
      });
      stream.on('limit', () => {
        stream.destroy();
        output.destroy();
        abort(new ToolError(413, `单个文件不能超过 ${humanBytes(limits.maxBytes)}`, 'TOO_LARGE'));
      });
      stream.on('error', () => abort(new ToolError(400, '上传数据读取失败', 'BAD_UPLOAD')));
      stream.pipe(output);
    });

    busboy.on('field', (name, value) => {
      if (Object.keys(fields).length < 20) fields[name] = String(value || '').slice(0, 2000);
    });
    busboy.on('filesLimit', () => abort(new ToolError(413, `最多上传 ${limits.files} 个文件`, 'TOO_MANY_FILES')));
    busboy.on('fieldsLimit', () => abort(new ToolError(413, '上传字段过多', 'TOO_MANY_FIELDS')));
    busboy.on('partsLimit', () => abort(new ToolError(413, '上传内容过多', 'TOO_MANY_PARTS')));
    busboy.on('error', () => abort(new ToolError(400, '上传数据损坏', 'BAD_MULTIPART')));
    busboy.on('close', async () => {
      if (settled) return;
      try {
        await Promise.all(writes);
        settled = true;
        resolve({ fields, files });
      } catch {
        abort(new ToolError(400, '上传文件写入失败', 'UPLOAD_FAILED'));
      }
    });
    req.on('aborted', () => abort(new ToolError(400, '上传已中断', 'UPLOAD_ABORTED')));
    req.pipe(busboy);
  });
}

/* ---------------- image ---------------- */

function probeImageSize(buffer) {
  if (buffer.length < 24) fail(400, '图片文件不完整', 'BAD_IMAGE');
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { type: 'png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let off = 2;
    while (off + 9 < buffer.length) {
      if (buffer[off] !== 0xff) { off += 1; continue; }
      const marker = buffer[off + 1];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { off += 2; continue; }
      const length = buffer.readUInt16BE(off + 2);
      if (length < 2) break;
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7)
        || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        return { type: 'jpeg', height: buffer.readUInt16BE(off + 5), width: buffer.readUInt16BE(off + 7) };
      }
      off += 2 + length;
    }
    fail(400, '无法读取 JPEG 尺寸', 'BAD_IMAGE');
  }
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { type: 'bmp', width: Math.abs(buffer.readInt32LE(18)), height: Math.abs(buffer.readInt32LE(22)) };
  }
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    return { type: 'gif', width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  }
  fail(400, '仅支持 JPG / PNG / BMP / GIF 图片', 'UNSUPPORTED_IMAGE');
}

function decodeImage(buffer, info) {
  if (info.type === 'jpeg') {
    const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true, tolerantDecoding: true });
    return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  if (info.type === 'png') {
    const decoded = PNG.sync.read(buffer);
    return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  if (info.type === 'bmp') {
    const decoded = bmp.decode(buffer);
    const data = new Uint8Array(decoded.width * decoded.height * 4);
    // bmp-js 输出 ABGR
    for (let i = 0; i < decoded.width * decoded.height; i += 1) {
      const s = i * 4;
      data[s] = decoded.data[s + 3];
      data[s + 1] = decoded.data[s + 2];
      data[s + 2] = decoded.data[s + 1];
      data[s + 3] = decoded.data[s] || 255;
    }
    return { width: decoded.width, height: decoded.height, data };
  }
  const reader = new GifReader(buffer);
  const data = new Uint8Array(reader.width * reader.height * 4);
  reader.decodeAndBlitFrameRGBA(0, data);
  return { width: reader.width, height: reader.height, data };
}

function cropToJpeg(buffer, targetWidth = 700, targetHeight = 808) {
  const info = probeImageSize(buffer);
  if (!info.width || !info.height) fail(400, '图片尺寸无效', 'BAD_IMAGE');
  if (info.width * info.height > MAX_PIXELS) fail(413, '图片分辨率过大，最多支持 2000 万像素', 'IMAGE_TOO_LARGE');
  const image = decodeImage(buffer, info);
  if (image.width * image.height > MAX_PIXELS) fail(413, '图片分辨率过大，最多支持 2000 万像素', 'IMAGE_TOO_LARGE');

  const scale = Math.max(targetWidth / image.width, targetHeight / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  const offsetX = (targetWidth - drawWidth) / 2;
  const offsetY = (targetHeight - drawHeight) / 2;
  const out = Buffer.alloc(targetWidth * targetHeight * 4);
  const sw = image.width;
  const sh = image.height;
  const src = image.data;

  const sample = (x, y) => {
    const x0 = Math.max(0, Math.min(sw - 1, Math.floor(x)));
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(y)));
    const x1 = Math.min(sw - 1, x0 + 1);
    const y1 = Math.min(sh - 1, y0 + 1);
    const fx = Math.max(0, Math.min(1, x - x0));
    const fy = Math.max(0, Math.min(1, y - y0));
    const p00 = (y0 * sw + x0) * 4;
    const p10 = (y0 * sw + x1) * 4;
    const p01 = (y1 * sw + x0) * 4;
    const p11 = (y1 * sw + x1) * 4;
    const mix = (a, b, c, d) => (a * (1 - fx) * (1 - fy)) + (b * fx * (1 - fy)) + (c * (1 - fx) * fy) + (d * fx * fy);
    return [
      mix(src[p00], src[p10], src[p01], src[p11]),
      mix(src[p00 + 1], src[p10 + 1], src[p01 + 1], src[p11 + 1]),
      mix(src[p00 + 2], src[p10 + 2], src[p01 + 2], src[p11 + 2]),
      mix(src[p00 + 3], src[p10 + 3], src[p01 + 3], src[p11 + 3]),
    ];
  };

  for (let y = 0; y < targetHeight; y += 1) {
    for (let x = 0; x < targetWidth; x += 1) {
      const sx = (x - offsetX) / scale;
      const sy = (y - offsetY) / scale;
      const outIndex = (y * targetWidth + x) * 4;
      if (sx < -1 || sy < -1 || sx > sw || sy > sh) {
        out[outIndex] = 255; out[outIndex + 1] = 255; out[outIndex + 2] = 255; out[outIndex + 3] = 255;
        continue;
      }
      const px = sample(sx, sy);
      const alpha = Math.max(0, Math.min(1, px[3] / 255));
      out[outIndex] = Math.round(px[0] * alpha + 255 * (1 - alpha));
      out[outIndex + 1] = Math.round(px[1] * alpha + 255 * (1 - alpha));
      out[outIndex + 2] = Math.round(px[2] * alpha + 255 * (1 - alpha));
      out[outIndex + 3] = 255;
    }
  }

  const encoded = jpeg.encode({ data: out, width: targetWidth, height: targetHeight }, 95).data;
  if (!encoded?.length) fail(500, '图片编码失败', 'IMAGE_ENCODE_FAILED');
  return { buffer: Buffer.from(encoded), width: targetWidth, height: targetHeight };
}

/* ---------------- audio ---------------- */

function audioType(buffer, filename) {
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  if (buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS') {
    const head = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('ascii');
    return head.includes('OpusHead') ? 'opus' : 'ogg';
  }
  if (buffer.length >= 3 && buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return 'mp3';
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'mp3';
  if (buffer.length >= 8 && buffer.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] === 0xf1 || buffer[1] === 0xf9)) return 'aac';
  const ext = extOf(filename);
  if (['wav', 'mp3', 'ogg', 'flac', 'm4a', 'mp4', 'aac', 'opus'].includes(ext)) return ext === 'm4a' ? 'mp4' : ext;
  fail(400, '无法识别音频格式，请使用 WAV / MP3 / OGG / FLAC / M4A / AAC', 'UNSUPPORTED_AUDIO');
}

async function decodeAudio(buffer, filename) {
  const type = audioType(buffer, filename);
  let decoded;
  if (type === 'wav') decoded = decodeWav(buffer);
  else if (type === 'mp3') decoded = await decodeMp3(buffer);
  else if (type === 'flac') decoded = await decodeFlac(buffer);
  else if (type === 'ogg') decoded = await decodeVorbis(buffer);
  else if (type === 'opus') decoded = await decodeOpus(buffer);
  else if (type === 'mp4') decoded = await decodeMp4(buffer);
  else if (type === 'aac') decoded = await decodeAac(buffer);
  else fail(415, '不支持的音频输入格式', 'UNSUPPORTED_AUDIO');

  const channelData = Array.isArray(decoded?.channelData) ? decoded.channelData : null;
  const sampleRate = Number(decoded?.sampleRate);
  if (!channelData?.length || !Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
    fail(400, '音频解码失败或采样率异常', 'AUDIO_DECODE_FAILED');
  }
  const length = channelData[0]?.length || 0;
  if (!length) fail(400, '音频没有有效采样数据', 'AUDIO_EMPTY');
  if (length / sampleRate > MAX_AUDIO_SECONDS) fail(413, '音频时长不能超过 10 分钟', 'AUDIO_TOO_LONG');
  return { channelData, sampleRate, length, sourceType: type };
}

function concatChunks(chunks) {
  const valid = chunks.filter((chunk) => chunk && chunk.length);
  const total = valid.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of valid) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function encodeAudio(decoded, target, bitrate) {
  const channels = Math.min(2, decoded.channelData.length);
  const channelData = decoded.channelData.slice(0, channels);
  const options = { sampleRate: decoded.sampleRate, channels };
  let encoder;
  let head = null;
  if (target === 'mp3') {
    const kbps = Math.max(64, Math.min(320, Number(bitrate) || 192));
    encoder = await encodeMp3({ ...options, bitrate: kbps });
  } else if (target === 'wav') {
    encoder = await encodeWav({ sampleRate: decoded.sampleRate, bitDepth: 16 });
  } else if (target === 'ogg') {
    encoder = await encodeOgg({ ...options, quality: 5 });
  } else if (target === 'flac') {
    encoder = await encodeFlac({ ...options, bitDepth: 16, compression: 5 });
  } else {
    fail(400, '不支持的目标格式', 'BAD_TARGET');
  }

  const chunks = [];
  chunks.push(encoder.encode(channelData));
  chunks.push(encoder.flush());
  const merged = concatChunks(chunks);
  if (typeof encoder.head === 'function') {
    head = encoder.head();
    if (head?.length) merged.set(head.subarray(0, Math.min(head.length, merged.length)), 0);
  }
  if (typeof encoder.free === 'function') encoder.free();
  if (!merged.length) fail(500, '音频编码失败', 'AUDIO_ENCODE_FAILED');
  if (merged.length > MAX_OUTPUT_BYTES) fail(413, '转换后的文件过大', 'OUTPUT_TOO_LARGE');
  return { buffer: Buffer.from(merged), channels };
}

/* ---------------- zip ---------------- */

function sanitizeZipPath(name) {
  const raw = String(name || '').replace(/\\/g, '/');
  if (!raw || raw.includes('\u0000')) return null;
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return null;
  const parts = raw.split('/').filter(Boolean);
  if (!parts.length || parts.some((part) => part === '..' || part === '.')) return null;
  return parts.join('/').slice(0, 240);
}

async function mergeZips(inputs, limits) {
  const zip = new JSZip();
  let entries = 0;
  let uncompressed = 0;
  for (const input of inputs) {
    let sub;
    try {
      sub = await JSZip.loadAsync(input);
    } catch {
      fail(400, '有文件不是有效的 ZIP 压缩包', 'BAD_ZIP');
    }
    const names = Object.keys(sub.files);
    for (const name of names) {
      const entry = sub.files[name];
      if (!entry || entry.dir) continue;
      entries += 1;
      if (entries > limits.maxEntries) fail(413, `ZIP 条目不能超过 ${limits.maxEntries} 个`, 'ZIP_TOO_MANY_ENTRIES');
      const safe = sanitizeZipPath(name);
      if (!safe) continue;
      const declared = Number(entry._data?.uncompressedSize) || 0;
      if (declared > 100 * MB) fail(413, 'ZIP 中存在过大的单个文件', 'ZIP_ENTRY_TOO_LARGE');
      let data;
      try {
        data = await entry.async('nodebuffer');
      } catch {
        fail(400, 'ZIP 解压失败，文件可能已加密或损坏', 'BAD_ZIP');
      }
      uncompressed += data.length;
      if (uncompressed > limits.maxUncompressed) fail(413, 'ZIP 解压后总大小超出限制', 'ZIP_TOO_LARGE');
      zip.file(safe, data, { binary: true, date: new Date() });
    }
  }
  const output = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    streamFiles: false,
  });
  if (output.length > MAX_OUTPUT_BYTES) fail(413, '合并后的 ZIP 过大', 'OUTPUT_TOO_LARGE');
  return { buffer: output, entries, uncompressed };
}

/* ---------------- NCM ---------------- */

const NCM_CORE_KEY = Buffer.from('687A4852416D736F356B496E62617857', 'hex');
const NCM_META_KEY = Buffer.from('2331346C6A6B5F215C5D2630553C2728', 'hex');

function unpad(data) {
  if (!data?.length) return data;
  const size = data[data.length - 1];
  if (!size || size > 16 || size > data.length) return data;
  return data.subarray(0, data.length - size);
}

function aesDecrypt(key, data) {
  const decipher = crypto.createDecipheriv('aes-128-ecb', key, null);
  decipher.setAutoPadding(false);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

function ncmKeyStream(keyData) {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) box[i] = i;
  let c = 0;
  let last = 0;
  let offset = 0;
  for (let i = 0; i < 256; i += 1) {
    const swap = box[i];
    c = (swap + last + keyData[offset]) & 0xff;
    offset += 1;
    if (offset >= keyData.length) offset = 0;
    box[i] = box[c];
    box[c] = swap;
    last = c;
  }
  return box;
}

function convertNcm(buffer, filename) {
  if (buffer.length < 20 || buffer.toString('ascii', 0, 8) !== 'CTENFDAM') fail(400, '不是有效的 NCM 文件', 'BAD_NCM');
  let offset = 10;
  const keyLength = readU32LE(buffer, offset);
  offset += 4;
  if (keyLength < 16 || keyLength > 2 * MB || offset + keyLength > buffer.length) fail(400, 'NCM 密钥段无效', 'BAD_NCM');
  const encryptedKey = Buffer.from(buffer.subarray(offset, offset + keyLength));
  offset += keyLength;

  for (let i = 0; i < encryptedKey.length; i += 1) encryptedKey[i] ^= 0x64;
  const keyData = unpad(aesDecrypt(NCM_CORE_KEY, encryptedKey)).subarray(17);
  if (!keyData.length) fail(400, 'NCM 密钥解析失败', 'BAD_NCM');
  const keyBox = ncmKeyStream(keyData);

  const metaLength = readU32LE(buffer, offset);
  offset += 4;
  if (metaLength > 4 * MB || offset + metaLength > buffer.length) fail(400, 'NCM 元数据段无效', 'BAD_NCM');
  const encryptedMeta = Buffer.from(buffer.subarray(offset, offset + metaLength));
  offset += metaLength;
  for (let i = 0; i < encryptedMeta.length; i += 1) encryptedMeta[i] ^= 0x63;

  let metadata = {};
  try {
    const base64Text = encryptedMeta.subarray(22).toString('utf8');
    const binary = Buffer.from(base64Text, 'base64');
    const decrypted = unpad(aesDecrypt(NCM_META_KEY, binary));
    metadata = JSON.parse(decrypted.subarray(6).toString('utf8').replace(/\u0000+$/g, '')) || {};
  } catch {
    metadata = {};
  }

  offset += 4; // CRC32
  offset += 5; // 保留字段
  const imageSize = readU32LE(buffer, offset);
  offset += 4;
  if (imageSize > 30 * MB || offset + imageSize > buffer.length) fail(400, 'NCM 封面段无效', 'BAD_NCM');
  offset += imageSize;
  if (offset >= buffer.length) fail(400, 'NCM 中没有音频数据', 'BAD_NCM');

  const audio = Buffer.from(buffer.subarray(offset));
  for (let i = 0; i < audio.length; i += 1) {
    const j = (i + 1) & 0xff;
    audio[i] ^= keyBox[(keyBox[j] + keyBox[(keyBox[j] + j) & 0xff]) & 0xff];
  }
  if (!audio.length) fail(400, 'NCM 音频数据为空', 'BAD_NCM');
  if (audio.length > MAX_OUTPUT_BYTES) fail(413, '音频文件过大', 'OUTPUT_TOO_LARGE');

  let format = String(metadata.format || '').toLowerCase();
  if (!['mp3', 'flac'].includes(format)) {
    format = audio.toString('ascii', 0, 4) === 'fLaC' ? 'flac' : 'mp3';
  }
  const base = baseOf(filename.replace(/\.ncm$/i, ''));
  return {
    buffer: audio,
    filename: `${base}.${format}`,
    mime: format === 'flac' ? 'audio/flac' : 'audio/mpeg',
    summary: {
      title: String(metadata.musicName || metadata.title || base).slice(0, 120),
      artist: String(metadata.artist || metadata.albumArtist || '未知').slice(0, 120),
      format,
      size: audio.length,
    },
  };
}

/* ---------------- MC / MCZ ---------------- */

function beatFloat(arr) {
  if (!Array.isArray(arr) || arr.length < 3) fail(400, 'MC 谱面 beat 格式不正确', 'BAD_MC');
  const value = Number(arr[0]) + Number(arr[1]) / Number(arr[2]);
  if (!Number.isFinite(value)) fail(400, 'MC 谱面 beat 数值异常', 'BAD_MC');
  return value;
}

function convertBeat(beat, timeList, baseBpm) {
  let converted = 0;
  for (let i = 0; i < timeList.length; i += 1) {
    const segStart = beatFloat(timeList[i].beat);
    const segBpm = Number(timeList[i].bpm);
    if (!Number.isFinite(segBpm) || segBpm <= 0) continue;
    const segEnd = i < timeList.length - 1 ? beatFloat(timeList[i + 1].beat) : Infinity;
    if (beat >= segEnd) converted += (segEnd - segStart) * (baseBpm / segBpm);
    else {
      converted += (beat - segStart) * (baseBpm / segBpm);
      break;
    }
  }
  return converted;
}

function mergeMcLines(lines) {
  const groups = new Map();
  for (const line of lines) {
    const parts = line.split('-');
    if (parts.length < 2) continue;
    const key = parts.length === 2 ? parts[1] : `${parts[1]}-${parts[2]}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(parseInt(parts[0], 10));
  }
  const merged = [];
  for (const [key, cols] of groups) {
    cols.sort((a, b) => b - a);
    merged.push(`${cols.join('')}-${key}`);
  }
  return merged;
}

function findOffset(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 12) return null;
  for (const key of Object.keys(value)) {
    if (key === 'offset' && typeof value[key] === 'number' && Number.isFinite(value[key])) return value[key];
    const found = findOffset(value[key], depth + 1);
    if (found !== null) return found;
  }
  return null;
}

function localeNow() {
  try {
    return new Date().toLocaleString('zh-CN', { hour12: false });
  } catch {
    return new Date().toISOString();
  }
}

async function convertMc(buffer, filename, fields, extraAudio, extraImage, limits) {
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (!isZip && extOf(filename) !== 'mc') fail(400, '仅支持 .mc 或 .mcz 文件', 'BAD_MC');
  let mcBuffer = buffer;
  let audioBuffer = extraAudio || null;
  let imageBuffer = extraImage || null;
  let embeddedAudioName = '';
  let embeddedImageName = '';

  if (isZip) {
    let zip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch {
      fail(400, 'MCZ 压缩包损坏', 'BAD_MCZ');
    }
    const entries = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
    const mcNames = entries.filter((name) => /\.mc$/i.test(name));
    if (!mcNames.length) fail(400, 'MCZ 中没有找到 .mc 文件', 'BAD_MCZ');
    const requested = String(fields.mcName || '');
    const chosen = requested && mcNames.includes(requested) ? requested : mcNames.sort()[0];
    mcBuffer = await zip.files[chosen].async('nodebuffer');
    if (!audioBuffer) {
      const audioName = entries.find((name) => /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(name));
      if (audioName) {
        audioBuffer = await zip.files[audioName].async('nodebuffer');
        embeddedAudioName = audioName;
      }
    }
    if (!imageBuffer) {
      const imageName = entries.find((name) => /\.(jpg|jpeg|png|gif|bmp|webp)$/i.test(name));
      if (imageName) {
        imageBuffer = await zip.files[imageName].async('nodebuffer');
        embeddedImageName = imageName;
      }
    }
  }

  let json;
  try {
    json = JSON.parse(mcBuffer.toString('utf8').replace(/^\uFEFF/, ''));
  } catch {
    fail(400, 'MC 文件不是有效的 JSON', 'BAD_MC');
  }
  const timeList = Array.isArray(json.time) ? json.time : null;
  const noteList = Array.isArray(json.note) ? json.note : null;
  if (!timeList?.length) fail(400, 'MC 中未找到 time 列表', 'BAD_MC');
  if (!noteList?.length) fail(400, 'MC 中未找到 note 列表', 'BAD_MC');
  if (noteList.length > limits.maxNotes) fail(413, 'MC 音符数量过多', 'MC_TOO_MANY_NOTES');

  const offset = findOffset(json);
  if (offset === null) fail(400, 'MC 中未找到 offset', 'BAD_MC');
  const baseBpm = Number(timeList[0].bpm);
  if (!Number.isFinite(baseBpm) || baseBpm <= 0) fail(400, 'MC 的 BPM 无效', 'BAD_MC');

  const filtered = noteList.filter((note) => note && !('sound' in note));
  if (!filtered.length) fail(400, 'MC 中没有可转换的音符', 'BAD_MC');
  const firstBeat = beatFloat(filtered[0].beat);
  const firstConverted = convertBeat(firstBeat, timeList, baseBpm);
  const startTime = (60 / baseBpm) * firstBeat - offset / 1000;

  const lines = [];
  for (const note of filtered) {
    const column = Number(note.column) + 1;
    if (!Number.isFinite(column) || column < 1) continue;
    const start = convertBeat(beatFloat(note.beat), timeList, baseBpm) - firstConverted;
    if ('endbeat' in note) {
      const end = convertBeat(beatFloat(note.endbeat), timeList, baseBpm) - firstConverted;
      lines.push(`${column}-${start.toFixed(2)}-${end.toFixed(2)}`);
    } else {
      lines.push(`${column}-${start.toFixed(2)}`);
    }
  }
  const effectLines = [];
  if (Array.isArray(json.effect)) {
    for (const effect of json.effect) {
      if (effect && 'scroll' in effect) {
        const at = convertBeat(beatFloat(effect.beat), timeList, baseBpm) - firstConverted;
        effectLines.push(`${at.toFixed(2)},${Number(effect.scroll)}`);
      }
    }
  }

  const level = /^[A-E]$/.test(String(fields.level || '').toUpperCase()) ? String(fields.level).toUpperCase() : 'A';
  const number = Math.max(1, Math.min(999, parseInt(fields.levelNumber, 10) || 1));
  const padded = String(number).padStart(3, '0');
  const prefix = `${level}${padded}`;
  const title = String(json.title || json.metadata?.title || baseOf(filename)).slice(0, 120);
  const artist = String(json.artist || json.metadata?.artist || '未知作者').slice(0, 120);
  const bpm = baseBpm;
  const now = localeNow();
  const uploadInfo = `歌曲名：${title}\n曲师：${artist}\nBPM：${bpm.toFixed(1)}\n起始时间：${startTime.toFixed(4)}\n等级：${number}`;
  const musicInfo = {
    uuid: '',
    name: title,
    autor: artist,
    bpm,
    firstTime: startTime,
    bpmList: {},
    c_time: now,
    e_time: now,
  };

  const out = new JSZip();
  const body = String(fields.merge || '') === '1' ? mergeMcLines(lines) : lines;
  out.file(`${prefix}.txt`, body.join('\n'));
  if (effectLines.length) out.file(`${prefix}_SV.txt`, effectLines.join('\n'));
  out.file('上传信息.txt', uploadInfo);
  out.file('musicInfo.json', JSON.stringify(musicInfo, null, 2));
  if (audioBuffer) {
    const ext = extOf(fields.audioName || '') || extOf(embeddedAudioName) || 'mp3';
    out.file(`audio.${ext}`, audioBuffer);
  }
  if (imageBuffer) {
    const ext = extOf(fields.imageName || '') || extOf(embeddedImageName) || 'jpg';
    out.file(`bg.${ext}`, imageBuffer);
  }

  const output = await out.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  if (output.length > MAX_OUTPUT_BYTES) fail(413, '生成的 ZIP 过大', 'OUTPUT_TOO_LARGE');

  return {
    buffer: output,
    filename: `${prefix}_package.zip`,
    mime: 'application/zip',
    summary: {
      title,
      artist,
      bpm: Number(bpm.toFixed(2)),
      offset,
      startTime: Number(startTime.toFixed(4)),
      notes: lines.length,
      effects: effectLines.length,
      level: `${level}${padded}`,
    },
  };
}

/* ---------------- toolbox ---------------- */

export function createToolbox({ dataDir }) {
  const root = path.join(dataDir, 'toolbox-tmp');
  fs.mkdirSync(root, { recursive: true });
  const rate = new Map();
  let globalActive = 0;

  const cleanup = async (all = false) => {
    let entries = [];
    try { entries = await fsp.readdir(root, { withFileTypes: true }); } catch { return; }
    const now = Date.now();
    await Promise.all(entries.map(async (entry) => {
      const full = path.join(root, entry.name);
      try {
        const stat = await fsp.stat(full);
        if (all || now - stat.mtimeMs > STALE_MS) await fsp.rm(full, { recursive: true, force: true });
      } catch { /* ignore */ }
    }));
  };
  cleanup(true).catch(() => {});
  const timer = setInterval(() => { cleanup().catch(() => {}); }, 30 * 60 * 1000);
  timer.unref?.();

  function clientIp(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return forwarded || req.socket?.remoteAddress || 'unknown';
  }

  function acquire(req) {
    const ip = clientIp(req);
    const now = Date.now();
    let state = rate.get(ip);
    if (!state) {
      state = { times: [], active: 0 };
      rate.set(ip, state);
    }
    state.times = state.times.filter((time) => now - time < RATE_WINDOW_MS);
    if (state.times.length >= 8) return { error: '请求过于频繁，请等待一分钟后重试', retry: 60 };
    if (state.active >= 1) return { error: '你还有文件正在处理，请等待完成', retry: 5 };
    if (globalActive >= 2) return { error: '服务器正在处理其他文件，请稍后重试', retry: 5 };
    state.times.push(now);
    state.active += 1;
    globalActive += 1;
    return {
      release: () => {
        state.active = Math.max(0, state.active - 1);
        globalActive = Math.max(0, globalActive - 1);
        if (!state.active && !state.times.length) rate.delete(ip);
      },
    };
  }

  function findFile(files, names) {
    for (const name of names) {
      const found = files.find((file) => file.field === name);
      if (found) return found;
    }
    return null;
  }

  async function runImage(files) {
    const file = findFile(files, ['file', 'image']) || files[0];
    if (!file) fail(400, '请选择要剪裁的图片', 'NO_FILE');
    try {
      const buffer = await fsp.readFile(file.path);
      const result = cropToJpeg(buffer);
      return {
        data: result.buffer,
        filename: `cropped-${result.width}x${result.height}.jpg`,
        mime: 'image/jpeg',
        summary: { width: result.width, height: result.height, size: result.buffer.length },
      };
    } catch (error) {
      userFailure(error, '图片处理失败，请确认文件是完整的 JPG / PNG / BMP / GIF');
    }
  }

  async function runAudio(files, fields) {
    const file = findFile(files, ['file', 'audio']) || files[0];
    if (!file) fail(400, '请选择要转换的音频', 'NO_FILE');
    const target = String(fields.format || 'mp3').toLowerCase();
    if (!AUDIO_OUTPUT[target]) fail(400, '目标格式仅支持 MP3 / WAV / OGG / FLAC', 'BAD_TARGET');
    try {
      const buffer = await fsp.readFile(file.path);
      const decoded = await decodeAudio(buffer, file.filename);
      const encoded = await encodeAudio(decoded, target, fields.bitrate);
      return {
        data: encoded.buffer,
        filename: `${baseOf(file.filename)}.${AUDIO_OUTPUT[target].ext}`,
        mime: AUDIO_OUTPUT[target].mime,
        summary: {
          target,
          sampleRate: decoded.sampleRate,
          channels: encoded.channels,
          duration: Number((decoded.length / decoded.sampleRate).toFixed(2)),
          size: encoded.buffer.length,
        },
      };
    } catch (error) {
      userFailure(error, '音频转换失败，请确认文件格式完整且时长不超过限制');
    }
  }

  async function runZip(files, fields) {
    const list = files.filter((file) => file.field === 'files' || file.field === 'file');
    if (!list.length) fail(400, '请至少选择一个 ZIP 文件', 'NO_FILE');
    const inputs = await Promise.all(list.map((file) => fsp.readFile(file.path)));
    const result = await mergeZips(inputs, TOOL_LIMITS.zip);
    let outputName = safeFilename(fields.name || 'merged_archives.zip');
    if (!/\.zip$/i.test(outputName)) outputName += '.zip';
    return {
      data: result.buffer,
      filename: outputName,
      mime: 'application/zip',
      summary: { files: list.length, entries: result.entries, uncompressed: result.uncompressed, size: result.buffer.length },
    };
  }

  async function runNcm(files) {
    const file = findFile(files, ['file', 'ncm']) || files[0];
    if (!file) fail(400, '请选择 .ncm 文件', 'NO_FILE');
    try {
      const buffer = await fsp.readFile(file.path);
      const result = convertNcm(buffer, file.filename);
      return { data: result.buffer, filename: result.filename, mime: result.mime, summary: result.summary };
    } catch (error) {
      userFailure(error, 'NCM 解密失败，请确认文件完整且未损坏');
    }
  }

  async function runMc(files, fields) {
    const file = findFile(files, ['file', 'mc']) || files[0];
    if (!file) fail(400, '请选择 .mc 或 .mcz 文件', 'NO_FILE');
    try {
      const audioFile = findFile(files, ['audio']);
      const imageFile = findFile(files, ['image', 'bg']);
      const buffer = await fsp.readFile(file.path);
      const audioBuffer = audioFile ? await fsp.readFile(audioFile.path) : null;
      const imageBuffer = imageFile ? await fsp.readFile(imageFile.path) : null;
      const result = await convertMc(buffer, file.filename, {
        ...fields,
        audioName: audioFile?.filename,
        imageName: imageFile?.filename,
      }, audioBuffer, imageBuffer, TOOL_LIMITS.mc);
      return { data: result.buffer, filename: result.filename, mime: result.mime, summary: result.summary };
    } catch (error) {
      userFailure(error, 'MC / MCZ 解析失败，请确认谱面文件完整');
    }
  }

  const routes = {
    '/api/tools/image-cut': { limits: TOOL_LIMITS.image, run: (files) => runImage(files) },
    '/api/tools/audio-convert': { limits: TOOL_LIMITS.audio, run: runAudio },
    '/api/tools/zip-merge': { limits: TOOL_LIMITS.zip, run: runZip },
    '/api/tools/ncm-convert': { limits: TOOL_LIMITS.ncm, run: (files) => runNcm(files) },
    '/api/tools/mc-txt': { limits: TOOL_LIMITS.mc, run: runMc },
  };

  async function handle(req, res, url) {
    const pathname = url.pathname;
    if (pathname === '/api/tools/limits' && req.method === 'GET') {
      const limits = {};
      for (const [key, value] of Object.entries(TOOL_LIMITS)) {
        limits[key] = {
          maxBytes: value.maxBytes,
          totalBytes: value.totalBytes,
          files: value.files,
          timeoutMs: value.timeoutMs,
          maxPixels: value.maxPixels || null,
          maxSeconds: value.maxSeconds || null,
          maxEntries: value.maxEntries || null,
          maxUncompressed: value.maxUncompressed || null,
          maxNotes: value.maxNotes || null,
        };
      }
      return sendJson(res, 200, { ok: true, limits, maxOutputBytes: MAX_OUTPUT_BYTES });
    }

    const route = routes[pathname];
    if (!route) return sendError(res, 404, '工具接口不存在', 'NOT_FOUND');
    if (req.method !== 'POST') return sendError(res, 405, '只支持 POST 请求', 'METHOD_NOT_ALLOWED');
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host) return sendError(res, 403, '请求来源不正确', 'BAD_ORIGIN');
      } catch {
        return sendError(res, 403, '请求来源不正确', 'BAD_ORIGIN');
      }
    }
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength && contentLength > route.limits.totalBytes + 2 * MB) {
      return sendError(res, 413, `请求体不能超过 ${humanBytes(route.limits.totalBytes)}`, 'TOO_LARGE');
    }

    const gate = acquire(req);
    if (gate.error) {
      res.setHeader('Retry-After', String(gate.retry || 5));
      return sendError(res, 429, gate.error, 'RATE_LIMITED');
    }

    const tmpDir = await fsp.mkdtemp(path.join(root, 'req-'));
    let timerHandle;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      gate.release();
    };
    try {
      req.setTimeout(route.limits.timeoutMs);
      timerHandle = setTimeout(() => {
        try { res.destroy(); } catch { /* ignore */ }
        try { req.destroy(); } catch { /* ignore */ }
      }, route.limits.timeoutMs + 5000);
      timerHandle.unref?.();

      const parsed = await parseMultipart(req, route.limits, tmpDir);
      const result = await route.run(parsed.files, parsed.fields);
      if (!result?.data?.length) fail(500, '处理结果为空', 'EMPTY_RESULT');
      release();
      sendBinary(res, result.data, result.filename, result.mime, result.summary);
    } catch (error) {
      if (error instanceof ToolError) sendError(res, error.status, error.message, error.code);
      else {
        console.error('[toolbox]', error);
        sendError(res, 500, '处理失败，请检查文件后重试', 'TOOL_FAILED');
      }
    } finally {
      if (timerHandle) clearTimeout(timerHandle);
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      release();
    }
  }

  return { handle, limits: TOOL_LIMITS, cleanup };
}
