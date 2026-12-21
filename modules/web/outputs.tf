output "web_url" {
  description = "URL pública de la web."
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
}
