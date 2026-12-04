data "aws_caller_identity" "current" {}

locals {
  name       = "${var.project}-${var.environment}"
  account_id = data.aws_caller_identity.current.account_id

  # S3 bucket names are global across all AWS accounts, so the account ID keeps them unique.
  bucket_prefix = "${local.name}-${local.account_id}"

  # SQS attempts before a message goes to the dead-letter queue. Passed to the worker too.
  max_receive_count = 3

  # Worker timeout in seconds. The queue's visibility timeout must be at least 6x this (AWS guidance).
  worker_timeout = 300
}
