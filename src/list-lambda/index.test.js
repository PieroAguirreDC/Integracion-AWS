const test = require('node:test');
const assert = require('node:assert');
const { S3Client } = require('@aws-sdk/client-s3');

process.env.S3_BUCKET = 'bucket-de-prueba';
process.env.APP_ENV = 'qa';
process.env.AWS_REGION = 'us-east-1';
process.env.AWS_ACCESS_KEY_ID = 'prueba';
process.env.AWS_SECRET_ACCESS_KEY = 'prueba';

// Simula S3 sin usar AWS real.
let contenido;
S3Client.prototype.send = async (comando) => {
  if (contenido instanceof Error) throw contenido;
  if (comando.constructor.name === 'ListObjectsV2Command') {
    return { Contents: contenido.filter((o) => o.Key.startsWith(comando.input.Prefix)) };
  }
  const objeto = contenido.find((o) => o.Key === comando.input.Key);
  return { ContentType: 'image/png', Metadata: objeto.Metadata };
};
const { handler } = require('./index.js');

test('informa el entorno', async () => {
  const res = await handler({ routeKey: 'GET /' });
  assert.deepStrictEqual(JSON.parse(res.body), { environment: 'qa', status: 'OK' });
});

test('lista las imágenes recientes primero y firma las miniaturas listas', async () => {
  contenido = [
    { Key: 'uploads/a.png', Size: 10, LastModified: new Date('2026-01-01'), Metadata: { filename: 'pi%C3%B1a.png' } },
    { Key: 'uploads/b.png', Size: 20, LastModified: new Date('2026-01-02') },
    { Key: 'processed/a_circular.png', Size: 5, LastModified: new Date('2026-01-01') },
  ];
  const { uploads } = JSON.parse((await handler({ routeKey: 'GET /uploads' })).body);
  assert.deepStrictEqual(uploads.map((u) => u.filename), ['b.png', 'piña.png']);
  assert.strictEqual(uploads[0].thumbnail_url, null);
  assert.match(uploads[1].thumbnail_url, /^https:\/\/.*processed\/a_circular\.png.*X-Amz-Signature=/);
});

test('responde 500 sin exponer el detalle si S3 falla', async () => {
  contenido = new Error('detalle interno');
  const res = await handler({ routeKey: 'GET /uploads' });
  assert.strictEqual(res.statusCode, 500);
  assert.ok(!res.body.includes('detalle interno'));
});
