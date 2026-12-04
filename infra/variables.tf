variable "project" {
  description = "Name prefix for every resource."
  type        = string
  default     = "flowalgo"
}

variable "environment" {
  description = "Deployment stage, e.g. dev or prod. Lets you run several copies side by side."
  type        = string
  default     = "dev"
}

variable "aws_region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "us-east-1"
}

variable "anthropic_model" {
  description = "Claude model the worker uses to draw flowcharts."
  type        = string
  default     = "claude-sonnet-5-5"
}

variable "worker_max_concurrency" {
  description = "Most worker Lambdas running at once. Caps parallel Claude calls so traffic spikes queue up instead of hitting rate limits. Minimum 2."
  type        = number
  default     = 5

  validation {
    condition     = var.worker_max_concurrency >= 2 && var.worker_max_concurrency <= 1000
    error_message = "worker_max_concurrency must be between 2 and 1000 (an SQS event source limit)."
  }
}

variable "dev_origins" {
  description = "Extra browser origins allowed to upload PDFs to S3, e.g. the local Next.js dev server."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "force_destroy" {
  description = "Let `terraform destroy` delete buckets that still contain files. Handy in dev, risky in prod."
  type        = bool
  default     = false
}

variable "log_retention_days" {
  description = "How long CloudWatch keeps Lambda and API logs."
  type        = number
  default     = 14
}
