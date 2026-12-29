# VELA — веб продавница

React (Vite) + Node.js (Express) + PostgreSQL + JWT + bcrypt.

## Стартување

Двоен клик на `start.bat`, или во терминал во оваа папка:

```
npm install
npm run dev
```

Потоа отворете http://localhost:5173.

PostgreSQL е вграден и се стартува автоматски. Податоците се чуваат во `server/data`.
Ако имате сопствен PostgreSQL, ставете `DATABASE_URL` во `server/.env`.

## Демо профили

| Улога | Корисничко име | Лозинка |
| --- | --- | --- |
| Администратор | `admin` | `Admin123!` |
| Купувач | `ana` | `Ana12345!` |

## Stripe и Amazon S3

Без клучеви, плаќањето со картичка се симулира, а фотографиите се чуваат во `server/uploads`.
За вистинска интеграција додадете ги вредностите од `server/.env.example` во `server/.env`.
Stripe webhook: `POST /api/payments/webhook`.

## REST API за магацин и курир

Заглавие `x-warehouse-key: dev-warehouse-key`.

- `GET /api/warehouse/stock`
- `POST /api/warehouse/stock` со `{ "sku": "VL-1001", "stock": 20 }`
- `POST /api/warehouse/delivery` со `{ "trackingCode": "ELS...", "status": "shipped" | "delivered" }`

## Структура

- `client/src` — React интерфејс
- `server/src/routes` — REST API
- `server/src/schema.sql` — шема на базата
- `server/src/seed.js` — почетни производи
