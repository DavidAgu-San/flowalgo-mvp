# CloudWatch alarms and a dashboard. Alarms show up in the CloudWatch console.
# To be emailed when one fires, add an SNS topic and set alarm_actions (planned for round two).

resource "aws_cloudwatch_metric_alarm" "dlq_not_empty" {
  alarm_name          = "${local.name}-jobs-dlq-not-empty"
  alarm_description   = "Jobs failed every retry and landed in the dead-letter queue. Check the worker logs."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = aws_sqs_queue.jobs_dlq.name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
}

resource "aws_cloudwatch_metric_alarm" "queue_backlog" {
  alarm_name          = "${local.name}-jobs-backlog"
  alarm_description   = "Jobs have waited over 10 minutes. Consider raising worker_max_concurrency."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateAgeOfOldestMessage"
  dimensions          = { QueueName = aws_sqs_queue.jobs.name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 600
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
}

resource "aws_cloudwatch_metric_alarm" "lambda_errors" {
  for_each = {
    api    = aws_lambda_function.api.function_name
    worker = aws_lambda_function.worker.function_name
  }
  alarm_name          = "${local.name}-${each.key}-errors"
  alarm_description   = "The ${each.key} Lambda is throwing errors."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = each.value }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 3
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
}

resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = local.name
  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title  = "API requests and errors"
          region = var.aws_region
          stat   = "Sum"
          period = 60
          metrics = [
            ["AWS/ApiGateway", "Count", "ApiId", aws_apigatewayv2_api.http.id],
            [".", "4xx", ".", "."],
            [".", "5xx", ".", "."],
          ]
        }
      },
      {
        type   = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title  = "Jobs queue"
          region = var.aws_region
          stat   = "Maximum"
          period = 60
          metrics = [
            ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", aws_sqs_queue.jobs.name, { label = "Waiting" }],
            [".", "ApproximateNumberOfMessagesNotVisible", ".", ".", { label = "In progress" }],
            [".", "ApproximateNumberOfMessagesVisible", ".", aws_sqs_queue.jobs_dlq.name, { label = "Dead-letter" }],
          ]
        }
      },
      {
        type   = "metric", x = 0, y = 6, width = 12, height = 6
        properties = {
          title  = "Worker duration (ms), mostly time waiting on Claude"
          region = var.aws_region
          period = 300
          metrics = [
            ["AWS/Lambda", "Duration", "FunctionName", aws_lambda_function.worker.function_name, { stat = "Average" }],
            ["...", { stat = "p95" }],
          ]
        }
      },
      {
        type   = "metric", x = 12, y = 6, width = 12, height = 6
        properties = {
          title  = "Lambda invocations, errors and concurrency"
          region = var.aws_region
          stat   = "Sum"
          period = 60
          metrics = [
            ["AWS/Lambda", "Invocations", "FunctionName", aws_lambda_function.worker.function_name, { label = "Worker runs" }],
            [".", "Errors", ".", ".", { label = "Worker errors" }],
            [".", "ConcurrentExecutions", ".", ".", { label = "Workers running", stat = "Maximum" }],
            [".", "Errors", ".", aws_lambda_function.api.function_name, { label = "API errors" }],
          ]
        }
      },
    ]
  })
}
