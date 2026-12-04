output "site_url" {
  description = "Open this in a browser."
  value       = "https://${aws_cloudfront_distribution.site.domain_name}"
}

output "site_bucket" {
  description = "Where scripts/deploy.sh uploads the built website."
  value       = aws_s3_bucket.site.bucket
}

output "cloudfront_distribution_id" {
  description = "Used to clear the CloudFront cache after a deploy."
  value       = aws_cloudfront_distribution.site.id
}

output "uploads_bucket" {
  description = "Drop notes files into s3://<this>/incoming/ to run the batch pipeline."
  value       = aws_s3_bucket.uploads.bucket
}

output "results_bucket" {
  description = "Finished flowcharts land in s3://<this>/results/."
  value       = aws_s3_bucket.results.bucket
}

output "jobs_table" {
  value = aws_dynamodb_table.jobs.name
}

output "jobs_dlq_url" {
  description = "Messages that failed every retry. Inspect or redrive them from the SQS console."
  value       = aws_sqs_queue.jobs_dlq.url
}

output "anthropic_secret_name" {
  description = "Put your Anthropic API key in this secret (see infra/secrets.tf)."
  value       = aws_secretsmanager_secret.anthropic_api_key.name
}

output "dashboard_url" {
  value = "https://${var.aws_region}.console.aws.amazon.com/cloudwatch/home?region=${var.aws_region}#dashboards/dashboard/${aws_cloudwatch_dashboard.main.dashboard_name}"
}
