const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TEST_SECRET = 'praktikum-6-test-secret-key';
const API_KEY = 'test-api-key-praktikum-6';

function buatUserTest(id, username, password, role) {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, salt, 32).toString('hex');
  return { id, username, role, salt, passwordHash };
}

function siapkanDataSementara() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'praktikum6-test-'));
  const dataAsal = path.join(__dirname, 'data');

  fs.copyFileSync(path.join(dataAsal, 'destinations.json'), path.join(dir, 'destinations.json'));
  fs.copyFileSync(path.join(dataAsal, 'regions.json'), path.join(dir, 'regions.json'));
  fs.writeFileSync(
    path.join(dir, 'api-keys.json'),
    JSON.stringify([{ client: 'Test Suite', key: API_KEY }], null, 2)
  );
  fs.writeFileSync(
    path.join(dir, 'users.json'),
    JSON.stringify(
      [
        buatUserTest(1, 'admin', 'admin123', 'admin'),
        buatUserTest(2, 'editor', 'editor123', 'editor'),
        buatUserTest(3, 'viewer', 'viewer123', 'viewer')
      ],
      null,
      2
    )
  );
  return dir;
}

describe('API Wisata Sulawesi Tengah (Praktikum 6)', () => {
  let tempDir;
  let server;
  let baseUrl;
  let originalFetch;
  let adminToken;
  let editorToken;
  let viewerToken;

  async function request(pathname, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (!options.skipApiKey && !headers['x-api-key']) {
      headers['x-api-key'] = API_KEY;
    }
    if (options.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await originalFetch(`${baseUrl}${pathname}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    return { status: res.status, headers: res.headers, body: json };
  }

  async function login(username, password) {
    const res = await request('/login', {
      method: 'POST',
      body: { username, password }
    });
    assert.equal(res.status, 200);
    return res.body.token;
  }

  before(async () => {
    tempDir = siapkanDataSementara();
    process.env.DATA_DIR = tempDir;
    process.env.TOKEN_SECRET = TEST_SECRET;

    originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (typeof url === 'string' && url.startsWith('https://api.open-meteo.com/')) {
        return new Response(
          JSON.stringify({
            current: {
              temperature_2m: 29.4,
              wind_speed_10m: 11.2,
              relative_humidity_2m: 76,
              time: '2026-12-04T18:00'
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(url, init);
    };

    ({ server } = require('./server.js'));
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    adminToken = await login('admin', 'admin123');
    editorToken = await login('editor', 'editor123');
    viewerToken = await login('viewer', 'viewer123');
  });

  after(async () => {
    if (originalFetch) {
      globalThis.fetch = originalFetch;
    }
    if (server && server.listening) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Keamanan API Key, JWT, dan Role', () => {
    it('menolak request tanpa x-api-key atau dengan API key salah', async () => {
      const tanpaKey = await request('/v2/destinations', { skipApiKey: true });
      assert.equal(tanpaKey.status, 401);

      const keySalah = await request('/v2/destinations', {
        headers: { 'x-api-key': 'kunci-ngawur' }
      });
      assert.equal(keySalah.status, 401);
    });

    it('mengembalikan profil token pada GET /me dan menolak token tidak valid', async () => {
      const me = await request('/me', {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.equal(me.status, 200);
      assert.equal(me.body.username, 'admin');
      assert.equal(me.body.role, 'admin');
      assert.ok(me.body.expiresIn > 0);

      const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
      const payloadRusak = Buffer.from('bukan-json').toString('base64url');
      const ttd = crypto
        .createHmac('sha256', TEST_SECRET)
        .update(`${header}.${payloadRusak}`)
        .digest('base64url');

      const tokenPayloadRusak = await request('/me', {
        headers: { Authorization: `Bearer ${header}.${payloadRusak}.${ttd}` }
      });
      assert.equal(tokenPayloadRusak.status, 401);
    });

    it('membatasi hak akses tulis berdasarkan role (viewer/editor/admin)', async () => {
      const viewerPost = await request('/v2/destinations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${viewerToken}` },
        body: { name: 'Air Terjun Saluopa', category: 'alam', regionId: 2 }
      });
      assert.equal(viewerPost.status, 403);

      const editorDelete = await request('/v2/destinations/1', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${editorToken}` }
      });
      assert.equal(editorDelete.status, 403);
    });

    it('memblokir login sementara setelah 3 kali gagal (429 + Retry-After)', async () => {
      for (let i = 0; i < 3; i += 1) {
        const gagal = await request('/login', {
          method: 'POST',
          body: { username: 'target-blokir', password: 'salah' }
        });
        assert.equal(gagal.status, 401);
      }

      const terblokir = await request('/login', {
        method: 'POST',
        body: { username: 'target-blokir', password: 'salah' }
      });
      assert.equal(terblokir.status, 429);
      assert.ok(Number(terblokir.headers.get('retry-after')) > 0);
    });
  });

  describe('Versioning REST (URI & x-api-version) dan Sunset Header', () => {
    it('mengembalikan format v1 dengan header Sunset', async () => {
      const res = await request('/v1/destinations/1');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('sunset'), 'Wed, 30 Jun 2027 00:00:00 GMT');
      assert.equal(res.body.region, 'Poso');
      assert.equal(res.body.regionId, undefined);
    });

    it('mengembalikan format v2 tanpa header Sunset', async () => {
      const res = await request('/v2/destinations/1');
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('sunset'), null);
      assert.equal(res.body.regionId, 2);
      assert.equal(res.body.region, undefined);
    });

    it('mendukung header x-api-version dan mengembalikan 400 bila versi hilang atau tidak valid', async () => {
      const viaHeaderV1 = await request('/destinations/1', {
        headers: { 'x-api-version': '1' }
      });
      assert.equal(viaHeaderV1.status, 200);
      assert.equal(viaHeaderV1.body.region, 'Poso');
      assert.equal(viaHeaderV1.headers.get('sunset'), 'Wed, 30 Jun 2027 00:00:00 GMT');

      const viaHeaderV2 = await request('/destinations/1', {
        headers: { 'x-api-version': '2' }
      });
      assert.equal(viaHeaderV2.status, 200);
      assert.equal(viaHeaderV2.body.regionId, 2);
      assert.equal(viaHeaderV2.headers.get('sunset'), null);

      const tanpaVersi = await request('/destinations');
      assert.equal(tanpaVersi.status, 400);

      const versiSalah = await request('/destinations', {
        headers: { 'x-api-version': '99' }
      });
      assert.equal(versiSalah.status, 400);
    });
  });

  describe('Filter, Validasi Input, dan CRUD REST v2', () => {
    it('mendukung filter category (case-insensitive) dan regionId serta validasi id', async () => {
      const byCategory = await request('/v2/destinations?category=PANTAI');
      assert.equal(byCategory.status, 200);
      assert.equal(byCategory.body.length, 2);

      const byRegion = await request('/v2/destinations?regionId=2');
      assert.equal(byRegion.status, 200);
      assert.deepEqual(
        byRegion.body.map((d) => d.name),
        ['Danau Poso']
      );

      const invalidRegionQuery = await request('/v2/destinations?regionId=abc');
      assert.equal(invalidRegionQuery.status, 400);

      const regions = await request('/v2/regions');
      assert.equal(regions.status, 200);
      assert.equal(regions.body.length, 5);

      const invalidRegionId = await request('/v2/regions/abc');
      assert.equal(invalidRegionId.status, 400);

      const missingRegion = await request('/v2/regions/999');
      assert.equal(missingRegion.status, 404);
    });

    it('menjalankan siklus tambah, ubah, dan hapus destinasi pada v2', async () => {
      const created = await request('/v2/destinations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${editorToken}` },
        body: { name: 'Air Terjun Saluopa', category: 'alam', regionId: 2 }
      });
      assert.equal(created.status, 201);
      assert.equal(created.headers.get('location'), `/v2/destinations/${created.body.id}`);

      const updated = await request(`/v2/destinations/${created.body.id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${editorToken}` },
        body: { name: 'Air Terjun Saluopa Poso', category: 'alam', regionId: 2 }
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.name, 'Air Terjun Saluopa Poso');

      const deleted = await request(`/v2/destinations/${created.body.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.equal(deleted.status, 204);
    });
  });

  describe('Endpoint GraphQL (/graphql)', () => {
    it('menjalankan query region + weather dan menandai windSpeed deprecated', async () => {
      const queryRes = await request('/graphql', {
        method: 'POST',
        body: {
          query: `
            query {
              region(id: 1) {
                name
                weather {
                  temperature
                  windSpeed
                  windSpeedKmh
                  humidity
                  time
                }
              }
            }
          `
        }
      });
      assert.equal(queryRes.status, 200);
      assert.equal(queryRes.body.errors, undefined);
      assert.equal(queryRes.body.data.region.name, 'Palu');
      assert.equal(queryRes.body.data.region.weather.windSpeedKmh, 11.2);

      const introspect = await request('/graphql', {
        method: 'POST',
        body: {
          query: `
            query {
              __type(name: "Weather") {
                fields(includeDeprecated: true) {
                  name
                  isDeprecated
                  deprecationReason
                }
              }
            }
          `
        }
      });
      assert.equal(introspect.status, 200);
      const fields = introspect.body.data.__type.fields;
      const windSpeed = fields.find((f) => f.name === 'windSpeed');
      const windSpeedKmh = fields.find((f) => f.name === 'windSpeedKmh');
      assert.equal(windSpeed.isDeprecated, true);
      assert.ok(windSpeed.deprecationReason.includes('windSpeedKmh'));
      assert.equal(windSpeedKmh.isDeprecated, false);
    });

    it('menjaga autentikasi dan role pada mutasi GraphQL', async () => {
      const tanpaAuth = await request('/graphql', {
        method: 'POST',
        body: {
          query: `mutation { createDestination(name: "Test", category: "alam", regionId: 1) { id } }`
        }
      });
      assert.equal(tanpaAuth.status, 200);
      assert.ok(tanpaAuth.body.errors && tanpaAuth.body.errors.length > 0);

      const denganEditor = await request('/graphql', {
        method: 'POST',
        headers: { Authorization: `Bearer ${editorToken}` },
        body: {
          query: `mutation { createDestination(name: "Pusat Laut Donggala", category: "bahari", regionId: 3) { id name } }`
        }
      });
      assert.equal(denganEditor.status, 200);
      assert.equal(denganEditor.body.errors, undefined);
      const createdId = denganEditor.body.data.createDestination.id;

      const hapusAdmin = await request('/graphql', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: {
          query: `mutation { deleteDestination(id: ${createdId}) { id } }`
        }
      });
      assert.equal(hapusAdmin.status, 200);
      assert.equal(hapusAdmin.body.errors, undefined);
    });
  });
});
