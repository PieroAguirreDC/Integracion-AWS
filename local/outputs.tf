output "entorno" {
  description = "Entorno del workspace actual."
  value       = local.env
}

output "web_url" {
  description = "Web del entorno."
  value       = "http://localhost:${local.puertos.web}"
}

output "api_url" {
  description = "API del entorno."
  value       = "http://localhost:${local.puertos.api}"
}
