console.log(`
  1. MOH. YUSFI LAKAFIDUN — F5512520089
  2. ALIFIAS — F5512520099
  3. AKHSAN MAULANA R. — F5512530114
  4. NEFALDI — F5512520082
  5. ILHAM ARIFIN — F5512530109
`);

const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { buildSchema, graphql } = require('graphql');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'destinations.json');
const REGION_FILE = path.join(DATA_DIR, 'regions.json');
const KEY_FILE = path.join(DATA_DIR, 'api-keys.json');
const USER_FILE = path.join(DATA_DIR, 'users.json');
const TOKEN_SECRET = process.env.TOKEN_SECRET;
const MASA_TOKEN = 3600;
const V1_BERAKHIR = '2027-06-30T00:00:00Z';
const BATAS_GAGAL_LOGIN = 3;
const LAMA_BLOKIR_DETIK = 60;

if (!TOKEN_SECRET) {
  console.error('TOKEN_SECRET belum diatur. Jalankan: node --env-file=.env server.js');
  process.exit(1);
}

// ---------- helper respons ----------
function kirimJSON(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function kirimError(res, statusCode, pesan) {
  kirimJSON(res, statusCode, { error: pesan });
}

// ---------- helper data ----------
async function bacaData() {
  const isi = await fs.readFile(DATA_FILE, 'utf8');
  return JSON.parse(isi);
}

async function simpanData(data) {
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}

async function bacaRegions() {
  const isi = await fs.readFile(REGION_FILE, 'utf8');
  return JSON.parse(isi);
}

// ---------- helper request ----------
function buatError(statusCode, pesan) {
  const err = new Error(pesan);
  err.statusCode = statusCode;
  return err;
}

function bacaBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      if (body === '') return resolve(null);
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(buatError(400, 'Body request bukan JSON yang valid'));
      }
    });
    req.on('error', reject);
  });
}

// ---------- keamanan ----------
async function periksaApiKey(req) {
  const kunci = req.headers['x-api-key'];
  if (!kunci) {
    throw buatError(401, 'API key tidak disertakan. Kirim melalui header x-api-key');
  }

  const isi = await fs.readFile(KEY_FILE, 'utf8');
  const pemilik = JSON.parse(isi).find((k) => k.key === kunci);
  if (!pemilik) {
    throw buatError(401, 'API key tidak dikenal');
  }
  return pemilik;
}

function samaAman(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function passwordCocok(password, user) {
  const hash = crypto.scryptSync(password, user.salt, 32).toString('hex');
  return samaAman(hash, user.passwordHash);
}

function keBase64Url(data) {
  return Buffer.from(JSON.stringify(data)).toString('base64url');
}

function tandaTangan(teks) {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(teks).digest('base64url');
}

function buatToken(user) {
  const header = keBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = keBase64Url({
    sub: String(user.id),
    username: user.username,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + MASA_TOKEN
  });
  const ttd = tandaTangan(`${header}.${payload}`);
  return `${header}.${payload}.${ttd}`;
}

function bacaToken(token) {
  const bagian = token.split('.');
  if (bagian.length !== 3) {
    throw buatError(401, 'Format token tidak valid');
  }

  const [header, payload, ttd] = bagian;
  if (!samaAman(ttd, tandaTangan(`${header}.${payload}`))) {
    throw buatError(401, 'Tanda tangan token tidak cocok');
  }

  let isi;
  try {
    isi = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw buatError(401, 'Payload token tidak valid');
  }
  if (!isi || typeof isi !== 'object' || typeof isi.exp !== 'number') {
    throw buatError(401, 'Payload token tidak valid');
  }
  if (isi.exp < Math.floor(Date.now() / 1000)) {
    throw buatError(401, 'Token sudah kedaluwarsa, silakan login kembali');
  }
  return isi;
}

function bacaPengguna(req) {
  const nilai = req.headers['authorization'];
  if (!nilai || !nilai.startsWith('Bearer ')) {
    return null;
  }
  return bacaToken(nilai.slice(7));
}

function wajibLogin(pengguna) {
  if (!pengguna) {
    throw buatError(401, 'Anda belum login. Kirim token melalui header Authorization');
  }
  return pengguna;
}

function wajibRole(pengguna, roleYangBoleh) {
  wajibLogin(pengguna);
  if (!roleYangBoleh.includes(pengguna.role)) {
    throw buatError(403, `Role ${pengguna.role} tidak berhak melakukan tindakan ini`);
  }
  return pengguna;
}

const catatanGagalLogin = new Map();

function periksaBlokirLogin(username) {
  const catatan = catatanGagalLogin.get(username);
  if (!catatan || catatan.blokirSampai === 0) {
    return 0;
  }
  const sisaMs = catatan.blokirSampai - Date.now();
  if (sisaMs > 0) {
    return Math.ceil(sisaMs / 1000);
  }
  catatanGagalLogin.delete(username);
  return 0;
}

function catatGagalLogin(username) {
  const catatan = catatanGagalLogin.get(username) || { gagal: 0, blokirSampai: 0 };
  catatan.gagal += 1;
  if (catatan.gagal >= BATAS_GAGAL_LOGIN) {
    catatan.blokirSampai = Date.now() + LAMA_BLOKIR_DETIK * 1000;
  }
  catatanGagalLogin.set(username, catatan);
}

function hapusGagalLogin(username) {
  catatanGagalLogin.delete(username);
}

// ---------- logika destinasi ----------
async function periksaDestinasi(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw buatError(400, 'Data destinasi harus berupa object');
  }
  const kurang = ['name', 'category'].filter(
    (field) => typeof input[field] !== 'string' || input[field].trim() === ''
  );
  if (kurang.length > 0) {
    throw buatError(400, `Field wajib belum diisi: ${kurang.join(', ')}`);
  }
  const regionId = Number(input.regionId);
  const regions = await bacaRegions();
  if (!regions.some((r) => r.id === regionId)) {
    throw buatError(400, 'regionId wajib diisi dengan id region yang tersedia');
  }
  return {
    name: input.name.trim(),
    category: input.category.trim(),
    regionId: regionId
  };
}

async function buatDestinasi(input) {
  const bersih = await periksaDestinasi(input);
  const data = await bacaData();
  const idBaru = data.length === 0 ? 1 : Math.max(...data.map((d) => d.id)) + 1;
  const item = { id: idBaru, ...bersih };
  data.push(item);
  await simpanData(data);
  return item;
}

// ---------- versi ----------
async function bentukKeluar(versi, item) {
  if (versi === 'v2') {
    return item;
  }
  const regions = await bacaRegions();
  const region = regions.find((r) => r.id === item.regionId);
  return {
    id: item.id,
    name: item.name,
    region: region ? region.name : null,
    category: item.category
  };
}

async function bentukMasuk(versi, input) {
  if (versi === 'v2' || input === null || typeof input !== 'object') {
    return input;
  }
  const regions = await bacaRegions();
  const region = regions.find((r) => r.name === input.region);
  if (!region) {
    throw buatError(400, 'region wajib diisi dengan nama region yang tersedia');
  }
  return {
    name: input.name,
    category: input.category,
    regionId: region.id
  };
}

// ---------- handler ----------
async function daftarDestinasi(req, res, url, versi) {
  let data = await bacaData();
  const kategori = url.searchParams.get('category');
  if (kategori) {
    data = data.filter(
      (item) => item.category && item.category.toLowerCase() === kategori.toLowerCase()
    );
  }
  if (versi === 'v2') {
    const regionIdParam = url.searchParams.get('regionId');
    if (regionIdParam !== null && regionIdParam !== '') {
      const regionId = Number(regionIdParam);
      if (!Number.isInteger(regionId) || regionId < 1) {
        return kirimError(res, 400, 'regionId harus berupa bilangan bulat positif');
      }
      data = data.filter((item) => item.regionId === regionId);
    }
  }

  const hasil = [];
  for (const item of data) {
    hasil.push(await bentukKeluar(versi, item));
  }
  kirimJSON(res, 200, hasil);
}

async function detailDestinasi(req, res, id, versi) {
  const data = await bacaData();
  const item = data.find((d) => d.id === id);
  if (!item) {
    return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);
  }
  kirimJSON(res, 200, await bentukKeluar(versi, item));
}

async function tambahDestinasi(req, res, versi) {
  const input = await bentukMasuk(versi, await bacaBody(req));
  const item = await buatDestinasi(input);
  res.setHeader('Location', `/${versi}/destinations/${item.id}`);
  kirimJSON(res, 201, await bentukKeluar(versi, item));
}

async function ubahDestinasi(req, res, id, versi) {
  const body = await bacaBody(req);
  const data = await bacaData();
  const index = data.findIndex((d) => d.id === id);
  if (index === -1) {
    return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);
  }

  const bersih = await periksaDestinasi(await bentukMasuk(versi, body));
  data[index] = { id: id, ...bersih };
  await simpanData(data);
  kirimJSON(res, 200, await bentukKeluar(versi, data[index]));
}

async function hapusDestinasi(req, res, id) {
  const data = await bacaData();
  const index = data.findIndex((d) => d.id === id);
  if (index === -1) {
    return kirimError(res, 404, `Destinasi dengan id ${id} tidak ditemukan`);
  }
  data.splice(index, 1);
  await simpanData(data);
  res.writeHead(204);
  res.end();
}

async function tanganiRegions(req, res, segmen) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
  }
  const regions = await bacaRegions();
  if (segmen.length === 1) {
    return kirimJSON(res, 200, regions);
  }
  const id = Number(segmen[1]);
  if (!Number.isInteger(id) || id < 1) {
    return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
  }
  const item = regions.find((r) => r.id === id);
  if (!item) {
    return kirimError(res, 404, `Region dengan id ${segmen[1]} tidak ditemukan`);
  }
  kirimJSON(res, 200, item);
}

async function tanganiLogin(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return kirimError(res, 405, 'Endpoint /login hanya menerima method POST');
  }

  const input = await bacaBody(req);
  const lengkap = input !== null
    && typeof input.username === 'string'
    && typeof input.password === 'string';
  if (!lengkap) {
    return kirimError(res, 400, 'Body harus memuat username dan password');
  }

  const sisaBlokir = periksaBlokirLogin(input.username);
  if (sisaBlokir > 0) {
    res.setHeader('Retry-After', String(sisaBlokir));
    return kirimError(
      res,
      429,
      `Terlalu banyak percobaan login gagal untuk username ${input.username}. Coba lagi dalam ${sisaBlokir} detik`
    );
  }

  const isi = await fs.readFile(USER_FILE, 'utf8');
  const user = JSON.parse(isi).find((u) => u.username === input.username);
  if (!user || !passwordCocok(input.password, user)) {
    catatGagalLogin(input.username);
    return kirimError(res, 401, 'Username atau password salah');
  }

  hapusGagalLogin(input.username);
  kirimJSON(res, 200, {
    token: buatToken(user),
    tokenType: 'Bearer',
    expiresIn: MASA_TOKEN
  });
}

async function tanganiMe(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return kirimError(res, 405, 'Endpoint /me hanya menerima method GET');
  }

  const pengguna = wajibLogin(bacaPengguna(req));
  const sisaDetik = Math.max(0, pengguna.exp - Math.floor(Date.now() / 1000));
  kirimJSON(res, 200, {
    id: Number(pengguna.sub),
    username: pengguna.username,
    role: pengguna.role,
    expiresIn: sisaDetik
  });
}

// ---------- graphql: schema ----------
const schema = buildSchema(`
  type Destination {
    id: ID!
    name: String!
    category: String
    region: Region
  }
  type Region {
    id: ID!
    name: String!
    latitude: Float
    longitude: Float
    destinations: [Destination]
    weather: Weather
  }
  type Weather {
    temperature: Float
    windSpeed: Float @deprecated(reason: "Gunakan windSpeedKmh sebagai pengganti")
    windSpeedKmh: Float
    humidity: Float
    time: String
  }
  type Query {
    destinations(category: String): [Destination]
    destination(id: ID!): Destination
    regions: [Region]
    region(id: ID!): Region
  }
  type Mutation {
    createDestination(
      name: String!
      category: String!
      regionId: ID!
    ): Destination
    updateDestination(
      id: ID!
      name: String!
      category: String!
      regionId: ID!
    ): Destination
    deleteDestination(id: ID!): Destination
  }
`);

// ---------- fungsi pelengkap ----------
async function ambilCuaca(region) {
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${region.latitude}&longitude=${region.longitude}` +
    '&current=temperature_2m,wind_speed_10m,relative_humidity_2m' +
    '&timezone=Asia/Makassar';
  console.log(`  memanggil Open-Meteo untuk: ${region.name}`);
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`Open-Meteo menjawab dengan status ${res.status}`);
  }
  const hasil = await res.json();
  if (!hasil || !hasil.current) {
    throw new Error('Respons Open-Meteo tidak memuat data cuaca terkini');
  }
  return {
    temperature: hasil.current.temperature_2m,
    windSpeed: hasil.current.wind_speed_10m,
    windSpeedKmh: hasil.current.wind_speed_10m,
    humidity: hasil.current.relative_humidity_2m,
    time: hasil.current.time
  };
}

function lengkapiRegion(region) {
  return {
    ...region,
    destinations: async () => {
      console.log(`  resolver destinations dijalankan untuk region: ${region.name}`);
      const all = await bacaData();
      return all
        .filter((d) => d.regionId === region.id)
        .map(lengkapiDestinasi);
    },
    weather: () => ambilCuaca(region)
  };
}

function lengkapiDestinasi(item) {
  return {
    ...item,
    region: async () => {
      console.log(`  resolver region dijalankan untuk: ${item.name}`);
      const regions = await bacaRegions();
      const region = regions.find((r) => r.id === item.regionId);
      return region ? lengkapiRegion(region) : null;
    }
  };
}

// ---------- graphql: resolver ----------
const resolver = {};

resolver.destinations = async (args) => {
  let data = await bacaData();
  if (args && args.category) {
    data = data.filter(
      (item) => item.category && item.category.toLowerCase() === args.category.toLowerCase()
    );
  }
  return data.map(lengkapiDestinasi);
};

resolver.destination = async (args) => {
  const data = await bacaData();
  const item = data.find((d) => d.id === Number(args.id));
  if (!item) {
    throw new Error(`Destinasi dengan id ${args.id} tidak ditemukan`);
  }
  return lengkapiDestinasi(item);
};

resolver.regions = async () => {
  const regions = await bacaRegions();
  return regions.map(lengkapiRegion);
};

resolver.region = async (args) => {
  const regions = await bacaRegions();
  const item = regions.find((r) => r.id === Number(args.id));
  if (!item) {
    throw new Error(`Region dengan id ${args.id} tidak ditemukan`);
  }
  return lengkapiRegion(item);
};

resolver.createDestination = async (args, context) => {
  wajibRole(context.pengguna, ['admin', 'editor']);
  const item = await buatDestinasi(args);
  return lengkapiDestinasi(item);
};

resolver.updateDestination = async (args, context) => {
  wajibRole(context.pengguna, ['admin', 'editor']);
  const id = Number(args.id);
  const data = await bacaData();
  const index = data.findIndex((d) => d.id === id);
  if (index === -1) {
    throw new Error(`Destinasi dengan id ${args.id} tidak ditemukan`);
  }
  const bersih = await periksaDestinasi(args);
  data[index] = { id: id, ...bersih };
  await simpanData(data);
  return lengkapiDestinasi(data[index]);
};

resolver.deleteDestination = async (args, context) => {
  wajibRole(context.pengguna, ['admin']);
  const id = Number(args.id);
  const data = await bacaData();
  const index = data.findIndex((d) => d.id === id);
  if (index === -1) {
    throw new Error(`Destinasi dengan id ${args.id} tidak ditemukan`);
  }
  const [terhapus] = data.splice(index, 1);
  await simpanData(data);
  return lengkapiDestinasi(terhapus);
};

// ---------- graphql: handler ----------
async function tanganiGraphQL(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return kirimError(res, 405, 'Endpoint /graphql hanya menerima method POST');
  }

  const pengguna = bacaPengguna(req);
  const body = await bacaBody(req);
  if (body === null || typeof body.query !== 'string') {
    return kirimError(res, 400, 'Body harus berupa JSON yang memiliki field query');
  }

  const hasil = await graphql({
    schema: schema,
    source: body.query,
    rootValue: resolver,
    contextValue: { pengguna: pengguna },
    variableValues: body.variables
  });
  kirimJSON(res, 200, hasil);
}

// ---------- router ----------
async function router(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const segmen = url.pathname.split('/').filter(Boolean);

  const aplikasi = await periksaApiKey(req);
  console.log(`  aplikasi: ${aplikasi.client}`);

  if (segmen[0] === 'login' && segmen.length === 1) {
    return tanganiLogin(req, res);
  }

  if (segmen[0] === 'me' && segmen.length === 1) {
    return tanganiMe(req, res);
  }

  if (segmen[0] === 'graphql' && segmen.length === 1) {
    return tanganiGraphQL(req, res);
  }

  // Versi API dapat ditentukan melalui awalan URI (/v1 atau /v2) atau header x-api-version
  let versi;
  let alamat;
  if (segmen[0] === 'v1' || segmen[0] === 'v2') {
    versi = segmen[0];
    alamat = segmen.slice(1);
  } else {
    const headerVersi = req.headers['x-api-version'];
    if (!headerVersi) {
      return kirimError(
        res,
        400,
        'Versi API wajib disebutkan melalui awalan URI (/v1 atau /v2) atau header x-api-version bernilai 1 atau 2'
      );
    }
    if (headerVersi !== '1' && headerVersi !== '2') {
      return kirimError(
        res,
        400,
        'Nilai header x-api-version harus 1 atau 2, atau gunakan awalan URI /v1 atau /v2'
      );
    }
    versi = `v${headerVersi}`;
    alamat = segmen;
  }

  if (versi === 'v1') {
    res.setHeader('Sunset', new Date(V1_BERAKHIR).toUTCString());
  }

  if (versi === 'v2' && alamat[0] === 'regions' && alamat.length <= 2) {
    return tanganiRegions(req, res, alamat);
  }

  if (alamat[0] !== 'destinations' || alamat.length > 2) {
    return kirimError(res, 404, 'Endpoint tidak ditemukan');
  }

  // Endpoint koleksi: /v1/destinations dan /v2/destinations
  if (alamat.length === 1) {
    if (req.method === 'GET') return daftarDestinasi(req, res, url, versi);
    if (req.method === 'POST') {
      wajibRole(bacaPengguna(req), ['admin', 'editor']);
      return tambahDestinasi(req, res, versi);
    }
    res.setHeader('Allow', 'GET, POST');
    return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
  }

  // Endpoint item: /v1/destinations/:id dan /v2/destinations/:id
  const id = Number(alamat[1]);
  if (!Number.isInteger(id) || id < 1) {
    return kirimError(res, 400, 'id harus berupa bilangan bulat positif');
  }

  if (req.method === 'GET') return detailDestinasi(req, res, id, versi);
  if (req.method === 'PUT') {
    wajibRole(bacaPengguna(req), ['admin', 'editor']);
    return ubahDestinasi(req, res, id, versi);
  }
  if (req.method === 'DELETE') {
    wajibRole(bacaPengguna(req), ['admin']);
    return hapusDestinasi(req, res, id);
  }

  res.setHeader('Allow', 'GET, PUT, DELETE');
  return kirimError(res, 405, `Method ${req.method} tidak didukung pada endpoint ini`);
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  try {
    await router(req, res);
  } catch (err) {
    if (err.statusCode) {
      return kirimError(res, err.statusCode, err.message);
    }
    console.error(err);
    kirimError(res, 500, 'Terjadi kesalahan pada server');
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
  });
}

module.exports = { server, router, schema };
