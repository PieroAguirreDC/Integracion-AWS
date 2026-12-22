# Entornos locales en Docker. El workspace de Terraform define el entorno: dev, qa o prod.
locals {
  env      = terraform.workspace
  raiz     = abspath("${path.module}/..")
  prefijo  = "${var.project}-${local.env}"
  puertos  = var.puertos[local.env]
  imagenes = toset(["web", "api"])
}

resource "docker_network" "red" {
  name = local.prefijo
}

# Los datos se conservan aunque se recree el contenedor
resource "docker_volume" "bd" {
  name = "${local.prefijo}-bd"
}

resource "random_password" "bd" {
  length  = 24
  special = false
}

# Imágenes construidas desde web/ y api/; se reconstruyen si cambia algún archivo
resource "docker_image" "app" {
  for_each = local.imagenes
  name     = "${var.project}-${each.key}:${local.env}"

  build {
    context = "${local.raiz}/${each.key}"
  }

  triggers = {
    codigo = sha1(join("", [
      for f in sort(fileset("${local.raiz}/${each.key}", "*")) : filesha1("${local.raiz}/${each.key}/${f}")
    ]))
  }
}

# Compartida por los tres entornos: no se borra al destruir uno
resource "docker_image" "postgres" {
  name         = "postgres:15-alpine"
  keep_locally = true
}

resource "docker_container" "bd" {
  name    = "${local.prefijo}-bd"
  image   = docker_image.postgres.image_id
  restart = "unless-stopped"

  env = [
    "POSTGRES_USER=${local.env}",
    "POSTGRES_PASSWORD=${random_password.bd.result}",
    "POSTGRES_DB=imagenes",
  ]

  networks_advanced {
    name    = docker_network.red.name
    aliases = ["bd"]
  }

  ports {
    internal = 5432
    external = local.puertos.bd
    ip       = "127.0.0.1"
  }

  volumes {
    volume_name    = docker_volume.bd.name
    container_path = "/var/lib/postgresql/data"
  }

  healthcheck {
    test     = ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", local.env, "-d", "imagenes"]
    interval = "30s"
    timeout  = "3s"
    retries  = 3

    # Comprobaciones seguidas solo al arrancar: cada una lanza un proceso
    start_period   = "60s"
    start_interval = "2s"
  }

  wait         = true
  wait_timeout = 90
}

resource "docker_container" "api" {
  name    = "${local.prefijo}-api"
  image   = docker_image.app["api"].image_id
  restart = "unless-stopped"

  env = [
    "APP_ENV=${local.env}",
    "PGHOST=bd",
    "PGUSER=${local.env}",
    "PGPASSWORD=${random_password.bd.result}",
    "PGDATABASE=imagenes",
  ]

  networks_advanced {
    name    = docker_network.red.name
    aliases = ["api"]
  }

  ports {
    internal = 3000
    external = local.puertos.api
    ip       = "127.0.0.1"
  }

  healthcheck {
    test     = ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/"]
    interval = "30s"
    timeout  = "3s"
    retries  = 3

    # Comprobaciones seguidas solo al arrancar: cada una lanza un proceso
    start_period   = "60s"
    start_interval = "2s"
  }

  wait         = true
  wait_timeout = 90

  # Espera a que PostgreSQL esté listo
  depends_on = [docker_container.bd]
}

resource "docker_container" "web" {
  name    = "${local.prefijo}-web"
  image   = docker_image.app["web"].image_id
  restart = "unless-stopped"

  env = ["APP_ENV=${local.env}"]

  networks_advanced {
    name = docker_network.red.name
  }

  ports {
    internal = 80
    external = local.puertos.web
    ip       = "127.0.0.1"
  }

  depends_on = [docker_container.api]
}
