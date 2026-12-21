// API local: mismo contrato HTTP que la versión de AWS, con PostgreSQL en lugar de S3.
const http = require('node:http');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const Busboy = require('busboy');
const sharp = require('sharp');

const ENTORNO = process.env.APP_ENV || 'dev';
const TAMANO_MAXIMO = 4 * 1024 * 1024;
const TIPOS = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function errorHttp(codigo, mensaje) {
  return Object.assign(new Error(mensaje), { codigo });
}

function leerArchivo(req) {
  return new Promise((resolve, reject) => {
    let busboy;
    try {
      busboy = Busboy({
        headers: req.headers,
        defParamCharset: 'utf8',
        limits: { files: 1, fileSize: TAMANO_MAXIMO },
      });
    } catch {
      reject(errorHttp(400, 'Tipo de contenido no compatible'));
      return;
    }

    let archivo = null;
    busboy.on('file', (campo, flujo, info) => {
      if (campo !== 'file') {
        flujo.resume();
        return;
      }
      const partes = [];
      flujo.on('data', (parte) => partes.push(parte));
      flujo.on('end', () => {
        archivo = {
          nombre: info.filename || 'sin-nombre',
          tipo: info.mimeType,
          datos: Buffer.concat(partes),
          excedido: flujo.truncated,
        };
      });
    });
    busboy.on('error', () => reject(errorHttp(400, 'Solicitud incorrecta')));
    busboy.on('close', () => {
      if (!archivo) reject(errorHttp(400, 'No se encontró el campo file'));
      else if (archivo.excedido) reject(errorHttp(413, 'La imagen supera los 4 MB'));
      else if (!TIPOS.includes(archivo.tipo)) reject(errorHttp(400, 'Tipo de contenido no compatible'));
      else resolve(archivo);
    });
    req.on('error', reject);
    req.pipe(busboy);
  });
}

// Mismo recorte que src/crop-lambda: círculo de 40x40 con fondo transparente.
async function recortarCirculo(datos) {
  const mascara = Buffer.from('<svg><circle cx="20" cy="20" r="20" /></svg>');
  try {
    return await sharp(datos)
      .resize(40, 40)
      .composite([{ input: mascara, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch {
    throw errorHttp(400, 'El archivo no es una imagen válida');
  }
}

function responderJson(res, codigo, cuerpo) {
  res.writeHead(codigo, { 'content-type': 'application/json' });
  res.end(JSON.stringify(cuerpo));
}

function crearServidor(db) {
  async function atender(req, res) {
    const ruta = `${req.method} ${req.url}`;

    if (ruta === 'GET /') {
      await db.query('SELECT 1');
      return responderJson(res, 200, { environment: ENTORNO, status: 'OK' });
    }

    if (ruta === 'POST /upload') {
      const archivo = await leerArchivo(req);
      const miniatura = await recortarCirculo(archivo.datos);
      const id = crypto.randomUUID();
      await db.query(
        'INSERT INTO uploads (id, filename, mimetype, size, thumbnail) VALUES ($1, $2, $3, $4, $5)',
        [id, archivo.nombre, archivo.tipo, archivo.datos.length, miniatura]
      );
      return responderJson(res, 201, { id });
    }

    if (ruta === 'GET /uploads') {
      const { rows } = await db.query(
        `SELECT id, filename, mimetype, size, uploaded_at, '/processed/' || id AS thumbnail_url
         FROM uploads ORDER BY uploaded_at DESC LIMIT 20`
      );
      return responderJson(res, 200, { uploads: rows, environment: ENTORNO });
    }

    const miniatura = ruta.match(/^GET \/processed\/([0-9a-f-]{36})$/);
    if (miniatura) {
      const { rows } = await db.query('SELECT thumbnail FROM uploads WHERE id::text = $1', [miniatura[1]]);
      if (rows.length) {
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(rows[0].thumbnail);
      }
    }

    return responderJson(res, 404, { error: 'Ruta no encontrada' });
  }

  return http.createServer((req, res) => {
    atender(req, res).catch((error) => {
      if (!error.codigo) console.error(error);
      const conocido = Number.isInteger(error.codigo);
      responderJson(res, conocido ? error.codigo : 500, {
        error: conocido ? error.message : 'Error interno del servidor',
      });
    });
  });
}

async function iniciar() {
  const db = new Pool(); // usa las variables PGHOST, PGUSER, PGPASSWORD y PGDATABASE
  db.on('error', (error) => console.error('Conexión con PostgreSQL perdida:', error.message));
  await db.query(`
    CREATE TABLE IF NOT EXISTS uploads (
      id          UUID PRIMARY KEY,
      filename    TEXT NOT NULL,
      mimetype    TEXT NOT NULL,
      size        INTEGER NOT NULL,
      thumbnail   BYTEA NOT NULL,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  const servidor = crearServidor(db);
  servidor.listen(3000, () => console.log(`API lista en el puerto 3000 (entorno: ${ENTORNO})`));
  process.on('SIGTERM', () => servidor.close(() => db.end().then(() => process.exit(0))));
}

if (require.main === module) {
  iniciar().catch((error) => {
    console.error('No se pudo iniciar la API:', error.message);
    process.exit(1); // Docker la reinicia
  });
}

module.exports = { crearServidor };
