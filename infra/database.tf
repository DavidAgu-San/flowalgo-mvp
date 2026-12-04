# One DynamoDB table holds every flowchart job: its status, notes, and finished chart.
# On-demand billing means no capacity planning: you pay per request and it scales on its own.

resource "aws_dynamodb_table" "jobs" {
  name         = "${local.name}-jobs"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }
  attribute {
    name = "owner"
    type = "S"
  }
  attribute {
    name = "createdAt"
    type = "S"
  }

  # The History tab: one browser's jobs, newest first.
  global_secondary_index {
    name            = "byOwner"
    hash_key        = "owner"
    range_key       = "createdAt"
    projection_type = "ALL"
  }

  # Old jobs are deleted automatically (the worker sets expiresAt to 90 days out).
  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }
}
