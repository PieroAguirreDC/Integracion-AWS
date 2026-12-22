# Procesador de imágenes serverless en AWS

Aplicación web que recibe una imagen y genera una **miniatura circular de 40×40 px** con fondo transparente. El mismo frontend se despliega en tres entornos aislados, **DEV, QA y PROD**, de dos formas:

- **En local**, con contenedores Docker creados por Terraform.
- **En AWS**, con una arquitectura serverless creada por Terraform.

## Los tres entornos

Cada entorno muestra dónde estás y guarda sus propias imágenes: lo que subes en DEV no aparece en QA ni en PROD.

| DEV | QA | PROD |
|---|---|---|
| ![Web en el entorno DEV](docs/capturas/dev.png) | ![Web en el entorno QA](docs/capturas/qa.png) | ![Web en el entorno PROD](docs/capturas/prod.png) |

La versión actual conserva ese diseño y añade la miniatura al historial:

![Historial con la miniatura circular generada](docs/capturas/miniatura.png)

## Arquitectura

### AWS

```mermaid
flowchart LR
  U[Navegador] --> CF[CloudFront + S3<br/>web]
  U -->|POST /upload| API[API Gateway]
  U -->|GET /uploads| API
  API --> UP[Lambda upload]
  API --> LI[Lambda list]
  UP -->|uploads/| S3[(S3 imágenes)]
  S3 --> Q[SQS]
  Q --> CR[Lambda crop]
  CR -->|processed/| S3
  Q -->|3 fallos| DLQ[SQS DLQ]
  DLQ --> AL[Alarma CloudWatch]
  LI --> S3
```

### Local

```mermaid
flowchart LR
  U[Navegador] --> W[nginx<br/>web]
  W -->|/api| A[Node.js<br/>API]
  A --> B[(PostgreSQL)]
```

| Entorno | Web | API | PostgreSQL |
|---|---|---|---|
| DEV | http://localhost:4001 | http://localhost:4002 | `localhost:4003` |
| QA | http://localhost:5001 | http://localhost:5002 | `localhost:5003` |
| PROD | http://localhost:6001 | http://localhost:6002 | `localhost:6003` |

En local, la API procesa la imagen al momento y guarda la miniatura en PostgreSQL. En AWS el proceso es asíncrono, así que la miniatura tarda unos segundos en aparecer.

## Tecnologías

| Área | Tecnología |
|---|---|
| Infraestructura como código | Terraform |
| AWS | API Gateway, Lambda, S3, SQS, CloudFront, CloudWatch, IAM |
| Contenedores | Docker, nginx, PostgreSQL 15 |
| Código | Node.js 20, sharp, HTML y JavaScript |
| Pruebas | `node --test` (21 pruebas unitarias) |

## Clonación

```bash
git clone https://github.com/PieroAguirreDC/Procesador-de-imagenes-serverless-en-AWS.git
cd Procesador-de-imagenes-serverless-en-AWS
```

## Despliegue local con Docker y Terraform

**Requisitos:** Docker Desktop en ejecución, Terraform `1.14.8` y los puertos de la tabla libres. No necesita cuenta de AWS.

### 1. Inicializar

```bash
cd local
terraform init
```

### 2. Desplegar cada entorno

Cada entorno es un workspace de Terraform con su propia red, contenedores, volumen y contraseña de base de datos generada al azar.

```bash
terraform workspace select -or-create dev
terraform apply
```

Repite los dos comandos con `qa` y `prod`. Pueden estar activos los tres a la vez.

### 3. Verificar

```bash
terraform output
docker ps --filter "name=image-processor"
```

Abre la `web_url` de cada entorno, sube una imagen en DEV y comprueba que no aparece en QA.

### 4. Destruir

```bash
terraform workspace select dev
terraform destroy
```

Repite con `qa` y `prod`. Esto elimina también las imágenes guardadas en ese entorno.

## Despliegue en AWS con Terraform

**Requisitos:** Terraform `1.14.8`, AWS CLI con credenciales (`aws configure`), Node.js 20 o superior, y Bash (en Windows, Git Bash). Los comandos se ejecutan desde la raíz del repositorio.

### 1. Verificar la cuenta

```bash
aws sts get-caller-identity
```

### 2. Crear el bucket del estado (una sola vez)

```bash
cd tfstate-backend
terraform init
terraform apply
cd ..
```

Copia el `account_id` del output y ponlo en `envs/dev.backend.hcl`, `envs/qa.backend.hcl` y `envs/prod.backend.hcl`:

```hcl
bucket = "image-processor-tfstate-<ACCOUNT_ID>"
```

> No borres `tfstate-backend/terraform.tfstate`: se necesita para destruir el bucket al final.

### 3. Empaquetar las Lambdas

```bash
bash scripts/build.sh
```

### 4. Desplegar un entorno

```bash
terraform init -reconfigure -backend-config=envs/dev.backend.hcl
terraform apply -var-file=envs/dev.tfvars
```

Para QA y PROD, cambia `dev` por `qa` o `prod` en ambos comandos. Antes de escribir `yes`, comprueba que los nombres de los recursos incluyan el entorno correcto.

### 5. Verificar

```bash
terraform output web_url
curl -X POST "$(terraform output -raw upload_url)" -F "file=@imagen.jpg;type=image/jpeg"
aws s3 ls "s3://$(terraform output -raw bucket_name)" --recursive
```

Abre la `web_url`. En el bucket deben aparecer el original en `uploads/` y la miniatura en `processed/`.

> `terraform output` muestra el entorno del último `terraform init`.

### 6. Destruir

Primero los entornos:

```bash
for e in prod qa dev; do
  terraform init -reconfigure -backend-config=envs/$e.backend.hcl &&
  terraform destroy -var-file=envs/$e.tfvars || break
done
```

Al final, el bucket del estado:

```bash
cd tfstate-backend
terraform destroy
cd ..
```

> La API no pide autenticación: cualquiera con la URL puede subir imágenes y ver el historial. Es un proyecto de demostración; destruye los entornos al terminar.

## Pruebas

En `api`, `src/upload-lambda`, `src/crop-lambda` o `src/list-lambda`:

```bash
npm install
npm test
```

No necesitan AWS ni Docker: S3 y la base de datos están simulados.

## Estructura

| Ruta | Contenido |
|---|---|
| `web/` | Frontend, compartido por los entornos locales y AWS |
| `api/` | API local con PostgreSQL |
| `local/` | Terraform de los entornos en Docker |
| `main.tf`, `modules/` | Terraform de AWS: `storage`, `queue`, `upload_api`, `crop_worker`, `history_api` y `web` |
| `envs/` | Configuración de AWS por entorno |
| `src/` | Código de las Lambdas |
| `scripts/build.sh` | Empaquetado de las Lambdas |
| `tfstate-backend/` | Bucket del estado remoto |

## Equipo

| Integrante | Aporte |
|---|---|
| Piero Gadiel Aguirre Del Castillo | Estado remoto, módulos `storage` y `queue`, configuración e integración de los entornos, web, historial y entornos locales con Docker |
| Fabrizio Sebastián Montero Manosalva | API de subida: Lambda `upload`, módulo `upload_api` y sus pruebas |
| Joaquín Antonio Portella Pedemonte | Procesamiento: Lambda `crop`, módulo `crop_worker`, empaquetado y pruebas |

## Flujo de trabajo

- **Ramas:** `main` (versión estable), `develop` (integración), `feature/<tema>` y `fix/<tema>`, que entran a `develop` por Pull Request.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/), con el formato `<tipo>(<ámbito>): <descripción en imperativo>`.
