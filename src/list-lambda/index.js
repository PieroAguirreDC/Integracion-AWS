const { S3Client, ListObjectsV2Command, HeadObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const s3 = new S3Client({});
const MAXIMO = 20;

function responder(codigo, cuerpo) {
  return {
    statusCode: codigo,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  };
}

async function listar(prefijo) {
  const objetos = [];
  let token;
  do {
    const pagina = await s3.send(new ListObjectsV2Command({
      Bucket: process.env.S3_BUCKET,
      Prefix: prefijo,
      ContinuationToken: token,
    }));
    objetos.push(...(pagina.Contents || []));
    token = pagina.NextContinuationToken;
  } while (token);
  return objetos;
}

async function describir(objeto, procesadas) {
  const Bucket = process.env.S3_BUCKET;
  const cabecera = await s3.send(new HeadObjectCommand({ Bucket, Key: objeto.Key }));
  const archivo = objeto.Key.split('/').pop();
  const id = archivo.replace(/\.[^.]+$/, '');
  const claveMiniatura = `processed/${id}_circular.png`;
  const nombre = cabecera.Metadata && cabecera.Metadata.filename;

  return {
    id,
    filename: nombre ? decodeURIComponent(nombre) : archivo,
    mimetype: cabecera.ContentType,
    size: objeto.Size,
    uploaded_at: objeto.LastModified,
    // El bucket es privado: la miniatura se entrega con una URL temporal
    thumbnail_url: procesadas.has(claveMiniatura)
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: claveMiniatura }), { expiresIn: 900 })
      : null,
  };
}

exports.handler = async (evento) => {
  const environment = process.env.APP_ENV;
  if (evento.routeKey === 'GET /') return responder(200, { environment, status: 'OK' });

  try {
    const [subidas, miniaturas] = await Promise.all([listar('uploads/'), listar('processed/')]);
    const procesadas = new Set(miniaturas.map((objeto) => objeto.Key));
    const recientes = subidas.sort((a, b) => b.LastModified - a.LastModified).slice(0, MAXIMO);
    const uploads = await Promise.all(recientes.map((objeto) => describir(objeto, procesadas)));
    return responder(200, { uploads, environment });
  } catch (error) {
    console.error(error);
    return responder(500, { error: 'No se pudo consultar el historial' });
  }
};
