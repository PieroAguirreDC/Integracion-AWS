variable "project" {
  description = "Prefijo de contenedores, redes, volúmenes e imágenes."
  type        = string
  default     = "image-processor"
}

variable "puertos" {
  description = "Puertos del equipo por entorno."
  type = map(object({
    web = number
    api = number
    bd  = number
  }))
  default = {
    dev  = { web = 4001, api = 4002, bd = 4003 }
    qa   = { web = 5001, api = 5002, bd = 5003 }
    prod = { web = 6001, api = 6002, bd = 6003 }
  }
}
