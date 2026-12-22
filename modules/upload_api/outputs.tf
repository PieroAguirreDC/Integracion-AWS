output "api_url" {
  description = "URL base de la HTTP API."
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "api_id" {
  description = "ID de la HTTP API, para agregar rutas desde otros módulos."
  value       = aws_apigatewayv2_api.api.id
}

output "api_execution_arn" {
  description = "ARN de ejecución de la HTTP API."
  value       = aws_apigatewayv2_api.api.execution_arn
}
