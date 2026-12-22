# Rutas de lectura de la API: estado del entorno e historial de imágenes
resource "aws_cloudwatch_log_group" "list" {
  name              = "/aws/lambda/${var.project}-${var.env}-list"
  retention_in_days = var.log_retention_days
}

resource "aws_iam_role" "list" {
  name = "${var.project}-${var.env}-list-lambda-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "basic_execution" {
  role       = aws_iam_role.list.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "s3_read" {
  name = "${var.project}-${var.env}-list-s3"
  role = aws_iam_role.list.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = var.bucket_arn
      },
      {
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = ["${var.bucket_arn}/uploads/*", "${var.bucket_arn}/processed/*"]
      }
    ]
  })
}

resource "aws_lambda_function" "list" {
  function_name    = "${var.project}-${var.env}-list"
  role             = aws_iam_role.list.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  memory_size      = 256
  timeout          = 15
  filename         = var.lambda_zip
  source_code_hash = filebase64sha256(var.lambda_zip)

  environment {
    variables = {
      APP_ENV   = var.env
      S3_BUCKET = var.bucket_name
    }
  }

  depends_on = [aws_cloudwatch_log_group.list]
}

resource "aws_apigatewayv2_integration" "list" {
  api_id                 = var.api_id
  integration_type       = "AWS_PROXY"
  integration_method     = "POST"
  integration_uri        = aws_lambda_function.list.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "list" {
  for_each = toset(["GET /", "GET /uploads"])

  api_id    = var.api_id
  route_key = each.key
  target    = "integrations/${aws_apigatewayv2_integration.list.id}"
}

resource "aws_lambda_permission" "api_invoke" {
  statement_id  = "AllowHTTPAPIInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.list.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${var.api_execution_arn}/*/*"
}
