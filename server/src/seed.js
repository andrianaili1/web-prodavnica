import crypto from 'crypto';
import { withTransaction, getPool } from './db.js';
import { hashPassword } from './auth.js';

const categories = [
  ['Хеланки', 'helanki'],
  ['Топови', 'topovi'],
  ['Комплети', 'kompleti'],
  ['Шорцеви', 'shorcevi'],
];

const products = [
  {
    category: 'helanki',
    name: 'Хеланки Slim Flex',
    description: 'Висок струк и мека компресија за тренинг, јога и секојдневие. Материјалот дише и ја држи формата по перење.',
    price: 1890,
    images: ['graphite', 'street'],
    colors: ['Графит', 'Црна'],
  },
  {
    category: 'topovi',
    name: 'Спортски топ Ruched',
    description: 'Лесна потпора со набран детаљ. Погоден за пилатес, одење и носење под дуксер.',
    price: 1490,
    images: ['ruched'],
    colors: ['Мока', 'Бела'],
  },
  {
    category: 'kompleti',
    name: 'Комплет Timeless',
    description: 'Хеланки и топ во иста боја. Комплетот е кроен да стои мирно при чучњеви и истегнување.',
    price: 3290,
    images: ['collection', 'street'],
    colors: ['Каки', 'Црна', 'Графит'],
  },
  {
    category: 'helanki',
    name: 'Хеланки со џеб',
    description: 'Страничен џеб за телефон или клуч. Мат материјал што не проѕира при длабок наклон.',
    price: 2190,
    images: ['street', 'bordo'],
    colors: ['Каки', 'Црна'],
  },
  {
    category: 'helanki',
    name: 'Ѕвончести хеланки Form',
    description: 'Хеланки со ѕвончест крој и висок струк. Удобни за јога и за излегување по тренинг.',
    price: 2490,
    images: ['flare'],
    colors: ['Чоколадо', 'Црна'],
  },
  {
    category: 'shorcevi',
    name: 'Шорц Seamless',
    description: 'Бесшевен шорц со висок струк. Не се подвиткува и останува на место за време на вежбање.',
    price: 1590,
    images: ['shorts', 'ruched'],
    colors: ['Слива', 'Мока'],
  },
  {
    category: 'kompleti',
    name: 'Комплет за пилатес',
    description: 'Мек комплет во чоколадна боја: хеланки со висок струк и краток топ. За студио и дома.',
    price: 3590,
    images: ['chocolate', 'moka'],
    colors: ['Чоколадо', 'Мока'],
  },
  {
    category: 'topovi',
    name: 'Топ со средна потпора',
    description: 'Тенки прерамки и стабилна лента под градите. За јога, пилатес и лесни тренинзи.',
    price: 1690,
    images: ['yoga', 'moka'],
    colors: ['Чоколадо', 'Црна'],
  },
  {
    category: 'kompleti',
    name: 'Комплет City',
    description: 'Топ и хеланки во винска боја, соодветни и за тренинг и за секојдневен излез.',
    price: 3390,
    images: ['bordo'],
    colors: ['Бордо', 'Црна'],
  },
];

const sizes = ['XS', 'S', 'M', 'L', 'XL'];

const reviewers = [
  ['Марија Стојановска', 'marija.s', 'marija@vela.mk'],
  ['Елена Николова', 'elena.n', 'elena@vela.mk'],
];

const sampleReviews = {
  'Хеланки Slim Flex': [[5, 'Многу удобни, ги носам секој ден во теретана.'], [4, 'Добра компресија и пријатен материјал.']],
  'Спортски топ Ruched': [[5, 'Лесен и убав топ, одличен за пилатес.'], [4, 'Бојата е прекрасна, само би сакала малку повеќе потпора.']],
  'Комплет Timeless': [[5, 'Комплетот стои совршено и не се лизга при вежбање.'], [5, 'Квалитетен материјал, вреди секој денар.']],
  'Хеланки со џеб': [[5, 'Џебот за телефон е многу практичен за трчање.'], [4, 'Удобни хеланки, материјалот не проѕира.']],
  'Ѕвончести хеланки Form': [[5, 'Прекрасен крој, ги носам и по тренинг.'], [4, 'Меки и удобни, малку се подолги за мене.']],
  'Шорц Seamless': [[4, 'Не се подвиткува за време на вежбање.'], [5, 'Многу удобен шорц, го препорачувам.']],
  'Комплет за пилатес': [[5, 'Најудобниот комплет што го имам.'], [5, 'Чоколадната боја е уште поубава во живо.']],
  'Топ со средна потпора': [[4, 'Добра потпора за јога и лесни тренинзи.'], [5, 'Прерамките се тенки, а топот е стабилен.']],
  'Комплет City': [[5, 'Бордо бојата е прекрасна, комплетот е одличен.'], [4, 'Убав и за тренинг и за излегување.']],
};

async function seedSampleReviews() {
  const existing = await getPool().query(`SELECT 1 FROM users WHERE username = $1`, [reviewers[0][1]]);
  if (existing.rows[0]) return;
  const hash = await hashPassword(crypto.randomBytes(24).toString('hex'));
  await withTransaction(async (db) => {
    const ids = [];
    for (const [name, username, email] of reviewers) {
      const inserted = await db.query(
        `INSERT INTO users (name, username, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id`,
        [name, username, email, hash],
      );
      ids.push(inserted.rows[0].id);
    }
    let day = 1;
    for (const [name, reviews] of Object.entries(sampleReviews)) {
      for (const [index, [rating, comment]] of reviews.entries()) {
        await db.query(
          `INSERT INTO reviews (user_id, product_id, rating, comment, created_at)
           SELECT $1, id, $3, $4, now() - make_interval(days => $5) FROM products WHERE name = $2
           ON CONFLICT (user_id, product_id) DO NOTHING`,
          [ids[index], name, rating, comment, day],
        );
        day += 1;
      }
    }
  });
}

const sampleTopics = [
  {
    author: 'marija.s',
    category: 'care',
    title: 'Како ги перете хеланките за да траат подолго?',
    body: 'Сакам да ги зачувам формата и бојата. На колку степени ги перете?',
    replies: [
      ['elena.n', 'Јас ги перам на 30 степени, превртени наопаку, без омекнувач.'],
      ['ana', 'Исто така, и секогаш ги сушам на воздух.'],
    ],
  },
  {
    author: 'elena.n',
    category: 'training',
    title: 'Кој комплет го препорачувате за пилатес?',
    body: 'Почнувам со пилатес следната недела и барам удобна облека.',
    replies: [
      ['marija.s', 'Комплетот за пилатес е одличен, многу е мек.'],
    ],
  },
  {
    author: 'marija.s',
    category: 'style',
    title: 'Со што ги комбинирате ѕвончестите хеланки?',
    body: 'Барам идеи за комбинирање по тренинг.',
    replies: [
      ['elena.n', 'Со краток топ и широк дуксер изгледаат супер.'],
    ],
  },
];

async function seedForum() {
  const existing = await getPool().query(`SELECT 1 FROM forum_topics WHERE title = $1`, [sampleTopics[0].title]);
  if (existing.rows[0]) return;
  await withTransaction(async (db) => {
    const users = await db.query(`SELECT id, username FROM users WHERE username IN ('ana', 'marija.s', 'elena.n')`);
    const ids = Object.fromEntries(users.rows.map((row) => [row.username, row.id]));
    if (!ids.ana || !ids['marija.s'] || !ids['elena.n']) return;

    const sizes = await db.query(
      `UPDATE forum_topics SET category = 'sizes' WHERE title = 'Како ја бирате големината кај хеланките?' RETURNING id, created_at`,
    );
    if (sizes.rows[0]) {
      await db.query(
        `INSERT INTO forum_replies (topic_id, user_id, body, created_at) VALUES ($1, $2, $3, $4::timestamptz + interval '1 minute')`,
        [sizes.rows[0].id, ids['marija.s'], 'Јас земам помала за тренинг, бидејќи материјалот се растегнува.', sizes.rows[0].created_at],
      );
    }

    for (const [index, topic] of sampleTopics.entries()) {
      const inserted = await db.query(
        `INSERT INTO forum_topics (user_id, title, body, category, created_at)
         VALUES ($1, $2, $3, $4, now() - make_interval(days => $5)) RETURNING id, created_at`,
        [ids[topic.author], topic.title, topic.body, topic.category, index + 1],
      );
      for (const [order, [author, body]] of topic.replies.entries()) {
        await db.query(
          `INSERT INTO forum_replies (topic_id, user_id, body, created_at)
           VALUES ($1, $2, $3, $4::timestamptz + make_interval(hours => $5))`,
          [inserted.rows[0].id, ids[author], body, inserted.rows[0].created_at, order + 1],
        );
      }
    }
  });
}

export async function seedIfEmpty() {
  await seedBase();
  await seedSampleReviews();
  await seedForum();
}

async function seedBase() {
  const existing = await getPool().query('SELECT COUNT(*)::int AS count FROM users');
  if (existing.rows[0].count > 0) return;

  const adminHash = await hashPassword('Admin123!');
  const anaHash = await hashPassword('Ana12345!');

  await withTransaction(async (db) => {
    const admin = await db.query(
      `INSERT INTO users (name, username, email, password_hash, role)
       VALUES ('Администратор', 'admin', 'admin@vela.mk', $1, 'admin') RETURNING id`,
      [adminHash],
    );
    const ana = await db.query(
      `INSERT INTO users (name, username, email, password_hash, role)
       VALUES ('Ана Петровска', 'ana', 'ana@vela.mk', $1, 'customer') RETURNING id`,
      [anaHash],
    );

    const categoryIds = {};
    for (const [name, slug] of categories) {
      const inserted = await db.query(`INSERT INTO categories (name, slug) VALUES ($1, $2) RETURNING id`, [name, slug]);
      categoryIds[slug] = inserted.rows[0].id;
    }

    let sku = 1000;
    const productIds = [];
    for (const product of products) {
      const urls = product.images.map((name) => `/images/${name}.jpg`);
      const inserted = await db.query(
        `INSERT INTO products (category_id, name, description, price, image)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [categoryIds[product.category], product.name, product.description, product.price, urls[0]],
      );
      const productId = inserted.rows[0].id;
      productIds.push(productId);
      for (const [index, url] of urls.entries()) {
        await db.query(`INSERT INTO product_images (product_id, url, sort_order) VALUES ($1, $2, $3)`, [productId, url, index]);
      }
      for (const color of product.colors) {
        for (const size of sizes) {
          sku += 1;
          const stock = size === 'XS' ? 2 : size === 'XL' ? 4 : 8;
          await db.query(
            `INSERT INTO product_variants (product_id, size, color, sku, stock) VALUES ($1, $2, $3, $4, $5)`,
            [productId, size, color, `VL-${sku}`, stock],
          );
        }
      }
    }

    await db.query(
      `INSERT INTO promotions (admin_id, title, start_date, end_date, free_shipping, discount_percentage, active)
       VALUES ($1, 'Нова колекција', CURRENT_DATE, CURRENT_DATE + 90, true, 10, true)`,
      [admin.rows[0].id],
    );

    await db.query(
      `INSERT INTO reviews (user_id, product_id, rating, comment) VALUES
       ($1, $2, 5, 'Струкот стои, материјалот не проѕира и бојата е токму како на фотографијата.'),
       ($1, $3, 4, 'Убав комплет за пилатес. Големината S ми одговара како и обично.')`,
      [ana.rows[0].id, productIds[0], productIds[2]],
    );

    await db.query(
      `INSERT INTO forum_topics (user_id, title, body)
       VALUES ($1, 'Како ја бирате големината кај хеланките?', 'Ако сте меѓу две големини, дали земате помала заради компресија или поголема за подобар комфор при чучњеви?')`,
      [ana.rows[0].id],
    );
  });
}
