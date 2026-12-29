import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { initDb, stopDb } from './db.js';
import { seedIfEmpty } from './seed.js';
import { uploadDir } from './storage.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import cartRoutes from './routes/cart.js';
import orderRoutes, { stripeWebhook } from './routes/orders.js';
import forumRoutes from './routes/forum.js';
import adminRoutes from './routes/admin.js';
import warehouseRoutes from './routes/warehouse.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '..', '.env');
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
const isProduction = process.env.NODE_ENV === 'production';

if (!isProduction && !fs.existsSync(envPath)) {
  fs.writeFileSync(envPath, [
    'PORT=4000',
    `JWT_ACCESS_SECRET=${crypto.randomBytes(32).toString('hex')}`,
    `JWT_REFRESH_SECRET=${crypto.randomBytes(32).toString('hex')}`,
    'WAREHOUSE_API_KEY=dev-warehouse-key',
    '',
  ].join('\n'));
}

dotenv.config({ path: envPath });

if (isProduction && (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET)) {
  console.error('Во продукција се потребни JWT_ACCESS_SECRET и JWT_REFRESH_SECRET.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
const dbReady = initDb().then(() => seedIfEmpty());
app.use((req, res, next) => {
  dbReady.then(() => next(), next);
});
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), stripeWebhook);
app.use(cors({ origin: process.env.CLIENT_URL || true, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(uploadDir));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    storage: process.env.S3_BUCKET ? 's3' : 'local',
    payments: process.env.STRIPE_SECRET_KEY ? 'stripe' : 'simulated-card',
  });
});
app.use('/api/auth', authRoutes);
app.use('/api', catalogRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/forum', forumRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/warehouse', warehouseRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Патеката не постои.' }));

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((error, req, res, next) => {
  if (error.code === '22P02' || error.code === '22007' || error.code === '22008') {
    return res.status(400).json({ error: 'Невалиден влез.' });
  }
  if (error.code === '23503') return res.status(400).json({ error: 'Поврзаниот запис не постои.' });
  if (error.name === 'MulterError') return res.status(400).json({ error: 'Фотографијата не може да се прикачи (најмногу 5 MB).' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    error: error.status ? error.message : 'Грешка на серверот. Обидете се повторно.',
  });
});

const port = Number(process.env.PORT || 4000);
const server = app.listen(port, '0.0.0.0');
dbReady.then(
  () => console.log(`VELA е достапна на http://localhost:${port}`),
  (error) => {
    console.error('Базата не може да се стартува:', error);
    process.exit(1);
  },
);

async function shutdown() {
  server.close();
  await stopDb();
  process.exit(0);
}

process.on('SIGINT', shutdown);
