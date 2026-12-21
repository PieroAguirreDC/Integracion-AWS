const test = require('node:test');
const assert = require('node:assert');
const sharp = require('sharp');
const { crearServidor } = require('./index.js');

// Base de datos simulada: guarda las filas insertadas en memoria.
const filas = [];
const db = {
  async query(sql, valores) {
    if (sql.startsWith('INSERT')) {
      const [id, filename, mimetype, size, thumbnail] = valores;
      filas.push({ id, filename, mimetype, size, thumbnail, thumbnail_url: `/processed/${id}` });
    }
    if (sql.startsWith('SELECT thumbnail')) return { rows: filas.filter((f) => f.id === valores[0]) };
    return { rows: filas };
  },
};

let servidor;
let url;

test.before(async () => {
  servidor = crearServidor(db);
  await new Promise((resolve) => servidor.listen(0, resolve));
  url = `http://localhost:${servidor.address().port}`;
});
test.after(() => servidor.close());
test.beforeEach(() => { filas.length = 0; });

function subir(datos, nombre, tipo) {
  const formulario = new FormData();
  formulario.append('file', new Blob([datos], { type: tipo }), nombre);
  return fetch(`${url}/upload`, { method: 'POST', body: formulario });
}

const crearPng = () =>
  sharp({ create: { width: 120, height: 80, channels: 3, background: 'red' } }).png().toBuffer();

test('informa el entorno', async () => {
  const cuerpo = await (await fetch(`${url}/`)).json();
  assert.deepStrictEqual(cuerpo, { environment: 'dev', status: 'OK' });
});

test('sube una imagen y sirve su miniatura circular de 40x40', async () => {
  const res = await subir(await crearPng(), 'piña.png', 'image/png');
  assert.strictEqual(res.status, 201);
  assert.strictEqual(filas[0].filename, 'piña.png');

  const { id } = await res.json();
  const miniatura = await fetch(`${url}/processed/${id}`);
  const { data, info } = await sharp(Buffer.from(await miniatura.arrayBuffer()))
    .raw().toBuffer({ resolveWithObject: true });
  assert.deepStrictEqual([info.width, info.height, info.channels], [40, 40, 4]);
  assert.strictEqual(data[3], 0, 'la esquina es transparente');
  assert.strictEqual(data[(20 * 40 + 20) * 4 + 3], 255, 'el centro es opaco');
});

test('rechaza tipos no permitidos, imágenes falsas y archivos grandes', async () => {
  assert.strictEqual((await subir('hola', 'a.txt', 'text/plain')).status, 400);
  assert.strictEqual((await subir('no soy un png', 'a.png', 'image/png')).status, 400);
  assert.strictEqual((await subir(Buffer.alloc(4 * 1024 * 1024 + 1), 'a.png', 'image/png')).status, 413);
  assert.strictEqual(filas.length, 0);
});

test('responde 404 en rutas y miniaturas inexistentes', async () => {
  assert.strictEqual((await fetch(`${url}/nada`)).status, 404);
  assert.strictEqual((await fetch(`${url}/processed/00000000-0000-0000-0000-000000000000`)).status, 404);
});
