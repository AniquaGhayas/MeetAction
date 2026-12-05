import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';

// Ensure uploads/audio directory exists
if (!fs.existsSync(config.audioUploadDir)) {
  fs.mkdirSync(config.audioUploadDir, { recursive: true });
}

// Multer disk storage engine
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.audioUploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.webm';
    const uniqueName = `${Date.now()}-${uuidv4()}${ext}`;
    cb(null, uniqueName);
  },
});

// File filter accepting audio formats and documents
const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedAudio = [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/m4a',
    'audio/x-m4a',
    'audio/webm',
    'audio/ogg',
    'audio/aac',
    'audio/flac',
    'video/webm', // MediaRecorder in Chrome often emits video/webm with audio only
  ];
  const allowedDoc = [
    'text/plain',
    'text/vtt',
    'text/srt',
    'text/markdown',
    'application/json',
    'application/octet-stream',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ];

  const allowedExtRegex = /\.(mp3|wav|m4a|webm|ogg|flac|aac|txt|vtt|srt|md|json|docx|doc|pdf)$/i;

  if (
    allowedAudio.includes(file.mimetype) ||
    allowedDoc.includes(file.mimetype) ||
    allowedExtRegex.test(file.originalname)
  ) {
    cb(null, true);
  } else {
    cb(new Error(`Unsupported file type: ${file.originalname} (${file.mimetype})`));
  }
};

export const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit
  },
  fileFilter,
});

export function getAudioFileUrl(filename: string): string {
  return `/uploads/audio/${filename}`;
}

export function getAudioFilePath(filename: string): string {
  return path.join(config.audioUploadDir, filename);
}

function getSigV4SigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Buffer {
  const kDate = crypto.createHmac('sha256', `AWS4${secretAccessKey}`).update(dateStamp).digest();
  const kRegion = crypto.createHmac('sha256', kDate).update(region).digest();
  const kService = crypto.createHmac('sha256', kRegion).update(service).digest();
  return crypto.createHmac('sha256', kService).update('aws4_request').digest();
}

/**
 * Generate a temporary presigned GET URL for private S3 audio objects
 */
export function getPresignedS3Url(audioFileUrl: string, expiresInSeconds: number = 3600): string {
  if (!audioFileUrl) return audioFileUrl;
  const { accessKeyId, secretAccessKey, region, bucket } = config.aws;
  if (!accessKeyId || !secretAccessKey || !bucket) {
    return audioFileUrl;
  }

  const host = `${bucket}.s3.${region}.amazonaws.com`;
  const prefix = `https://${host}/`;
  if (!audioFileUrl.startsWith(prefix)) {
    return audioFileUrl;
  }

  const rawKey = decodeURIComponent(audioFileUrl.slice(prefix.length).split('?')[0]);
  const encodedKey = rawKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.substring(0, 8);
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSeconds),
    'X-Amz-SignedHeaders': 'host',
  });
  queryParams.sort();

  const canonicalQuery = queryParams.toString().replace(/\+/g, '%20');
  const canonicalHeaders = `host:${host}\n`;
  const canonicalRequest = `GET\n/${encodedKey}\n${canonicalQuery}\n${canonicalHeaders}\nhost\nUNSIGNED-PAYLOAD`;

  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${credentialScope}\n${crypto
    .createHash('sha256')
    .update(canonicalRequest)
    .digest('hex')}`;

  const signingKey = getSigV4SigningKey(secretAccessKey, dateStamp, region, service);
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  return `https://${host}/${encodedKey}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Upload an audio file to AWS S3 using SigV4 signing
 */
export async function uploadToS3(filename: string): Promise<string | null> {
  const { accessKeyId, secretAccessKey, region, bucket } = config.aws;
  if (!accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  const filePath = path.join(config.audioUploadDir, filename);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const fileBuffer = fs.readFileSync(filePath);
    const host = `${bucket}.s3.${region}.amazonaws.com`;
    const endpoint = `https://${host}/${encodeURIComponent(filename)}`;

    // AWS SigV4 implementation with native crypto
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.substring(0, 8);
    const service = 's3';

    const payloadHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = `PUT\n/${encodeURIComponent(filename)}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;

    const algorithm = 'AWS4-HMAC-SHA256';
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = `${algorithm}\n${amzDate}\n${credentialScope}\n${crypto
      .createHash('sha256')
      .update(canonicalRequest)
      .digest('hex')}`;

    const kSigning = getSigV4SigningKey(secretAccessKey, dateStamp, region, service);
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    const authHeader = `${algorithm} Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        'x-amz-date': amzDate,
        'x-amz-content-sha256': payloadHash,
        Authorization: authHeader,
        'Content-Type': 'application/octet-stream',
      },
      body: fileBuffer,
    });

    if (res.ok) {
      console.log(`[Storage] Successfully uploaded ${filename} to S3 (${endpoint})`);
      return endpoint;
    } else {
      const errText = await res.text();
      console.warn(`[Storage] S3 upload returned status ${res.status}:`, errText);
      return null;
    }
  } catch (err: any) {
    console.warn(`[Storage] Failed to upload ${filename} to S3:`, err.message);
    return null;
  }
}
