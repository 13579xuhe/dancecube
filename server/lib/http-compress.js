import zlib from 'node:zlib';

const MIN_BYTES = 1024;

export function negotiateEncoding(req) {
  const header = String(req?.headers?.['accept-encoding'] || '');
  if (/(^|,)\s*br(;|,|$)/i.test(header)) return 'br';
  if (/(^|,)\s*gzip(;|,|$)/i.test(header)) return 'gzip';
  return '';
}

export function compressBuffer(buffer, encoding) {
  if (!buffer?.length || buffer.length < MIN_BYTES || !encoding) return null;
  try {
    if (encoding === 'br') {
      return zlib.brotliCompressSync(buffer, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buffer.length,
        },
      });
    }
    return zlib.gzipSync(buffer, { level: 6 });
  } catch {
    return null;
  }
}
