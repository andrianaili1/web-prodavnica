import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, '..', 'uploads');

export const allowedImages = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export async function storeImage(buffer, mime) {
  const key = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${allowedImages[mime]}`;

  if (process.env.S3_BUCKET && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
    const region = process.env.S3_REGION || 'eu-central-1';
    const client = new S3Client({ region });
    await client.send(new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: `products/${key}`,
      Body: buffer,
      ContentType: mime || 'image/jpeg',
    }));
    const base = process.env.S3_PUBLIC_URL
      || `https://${process.env.S3_BUCKET}.s3.${region}.amazonaws.com`;
    return `${base}/products/${key}`;
  }

  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(path.join(uploadDir, key), buffer);
  return `/uploads/${key}`;
}

export { uploadDir };
