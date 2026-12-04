'use strict';
const { HttpError, readBody } = require('./http');

/**
 * Minimal multipart/form-data parser (text fields + files).
 * Used for product forms that upload photos. Body size is capped before parsing.
 */
function parseMultipart(buf, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const closing = Buffer.from(`\r\n--${boundary}`);
  const fields = {};
  const files = [];

  let pos = buf.indexOf(delimiter);
  if (pos === -1) throw new HttpError(400, 'Malformed form data.');

  let parts = 0;
  for (;;) {
    pos += delimiter.length;
    if (buf[pos] === 45 && buf[pos + 1] === 45) break; // "--" => end
    if (buf[pos] !== 13 || buf[pos + 1] !== 10) throw new HttpError(400, 'Malformed form data.');
    pos += 2;

    if (++parts > 60) throw new HttpError(400, 'Too many form fields.');

    const headerEnd = buf.indexOf('\r\n\r\n', pos);
    if (headerEnd === -1) throw new HttpError(400, 'Malformed form data.');
    const headerText = buf.slice(pos, headerEnd).toString('utf8');
    const dataStart = headerEnd + 4;
    const next = buf.indexOf(closing, dataStart);
    if (next === -1) throw new HttpError(400, 'Malformed form data.');
    const data = buf.slice(dataStart, next);

    let disposition = '';
    let contentType = 'text/plain';
    for (const line of headerText.split('\r\n')) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const name = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      if (name === 'content-disposition') disposition = value;
      if (name === 'content-type') contentType = value;
    }
    const nameMatch = /\bname="([^"]*)"/.exec(disposition);
    const fileMatch = /\bfilename="([^"]*)"/.exec(disposition);
    if (nameMatch) {
      if (fileMatch !== null) {
        if (fileMatch[1] !== '' && data.length > 0) {
          files.push({ field: nameMatch[1], filename: fileMatch[1], contentType, data });
        }
      } else {
        fields[nameMatch[1]] = data.toString('utf8');
      }
    }
    pos = next + 2; // now at the next delimiter
  }
  return { fields, files };
}

async function readMultipart(req, limit) {
  const type = String(req.headers['content-type'] || '');
  const match = /multipart\/form-data;.*boundary=(?:"([^"]+)"|([^;]+))/i.exec(type);
  if (!match) throw new HttpError(415, 'Content-Type must be multipart/form-data.');
  const body = await readBody(req, limit);
  return parseMultipart(body, match[1] || match[2]);
}

module.exports = { readMultipart, parseMultipart };
