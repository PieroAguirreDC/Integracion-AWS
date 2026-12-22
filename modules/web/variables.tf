variable "project" {
  description = "Nombre del proyecto."
  type        = string
}

variable "env" {
  description = "Entorno de despliegue."
  type        = string
}

variable "index_html" {
  description = "Ruta al index.html de la web."
  type        = string
}

variable "api_url" {
  description = "URL base de la API que consume la web."
  type        = string
}
