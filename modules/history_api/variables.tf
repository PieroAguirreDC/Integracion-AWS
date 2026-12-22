variable "project" {
  description = "Nombre del proyecto."
  type        = string
}

variable "env" {
  description = "Entorno de despliegue."
  type        = string
}

variable "bucket_name" {
  description = "Bucket de imágenes."
  type        = string
}

variable "bucket_arn" {
  description = "ARN del bucket de imágenes."
  type        = string
}

variable "api_id" {
  description = "ID de la HTTP API donde se agregan las rutas."
  type        = string
}

variable "api_execution_arn" {
  description = "ARN de ejecución de la HTTP API."
  type        = string
}

variable "lambda_zip" {
  description = "Ruta al zip de list-lambda generado por scripts/build.sh."
  type        = string
}

variable "log_retention_days" {
  description = "Días de retención de los logs."
  type        = number
}
