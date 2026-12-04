# The Anthropic API key lives in Secrets Manager, never in code or Lambda settings.
#
# Terraform creates the empty secret but deliberately never sees the key itself
# (anything Terraform sets ends up in its state file). Set the value once with:
#
#   aws secretsmanager put-secret-value \
#     --secret-id $(terraform output -raw anthropic_secret_name) \
#     --secret-string 'sk-ant-...'

resource "aws_secretsmanager_secret" "anthropic_api_key" {
  name                    = "${local.name}/anthropic-api-key"
  description             = "Anthropic API key used by the FlowAlgo worker Lambda."
  recovery_window_in_days = 7
}

# A random value CloudFront adds to every API request (header X-Origin-Verify).
# The API Lambda rejects requests without it, so nobody can skip CloudFront and call
# API Gateway directly.
resource "random_password" "origin_verify" {
  length  = 40
  special = false
}
