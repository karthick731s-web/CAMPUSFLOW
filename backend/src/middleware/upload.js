const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { HttpError } = require('../utils/errors');

const dir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(dir, { recursive: true });

const ALLOWED = ['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx', '.xls', '.xlsx', '.txt'];

const upload = multer({
  storage: multer.diskStorage({
    destination: dir,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 0, parts: 6 },
  fileFilter: (req, file, cb) =>
    ALLOWED.includes(path.extname(file.originalname).toLowerCase())
      ? cb(null, true)
      : cb(new HttpError(422, `File type not allowed. Allowed: ${ALLOWED.join(', ')}`)),
});

async function verifyFile(file) {
  const data = await fs.promises.readFile(file.path);
  const ext = path.extname(file.originalname).toLowerCase();
  const starts = hex => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'));
  const office = starts('d0cf11e0a1b11ae1');
  const zipped = starts('504b0304') && data.includes('[Content_Types].xml');
  const valid = {
    '.pdf': starts('255044462d') && data.subarray(-1024).includes('%%EOF'),
    '.png': starts('89504e470d0a1a0a'),
    '.jpg': starts('ffd8ff'), '.jpeg': starts('ffd8ff'),
    '.doc': office && data.includes(Buffer.from('WordDocument', 'utf16le')),
    '.xls': office && data.includes(Buffer.from('Workbook', 'utf16le')),
    '.docx': zipped && data.includes('word/document.xml'),
    '.xlsx': zipped && data.includes('xl/workbook.xml'),
    '.txt': require('node:buffer').isUtf8(data) && !data.includes(0),
  };
  if (!data.length || !valid[ext] || file.originalname.length > 200 || /[\x00-\x1f\x7f]/.test(file.originalname))
    throw new HttpError(422, 'Invalid attachment content or name');
  file.mimetype = require('express').static.mime.lookup(ext.slice(1));
}

module.exports = { verifyFile, upload, uploadDir: dir };
