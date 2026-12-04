#!/usr/bin/env bash
# Builds and deploys all of FlowAlgo: Lambda code, AWS infrastructure, then the website.
# Needs: Node 22+, Terraform 1.6+, and the AWS CLI signed in (`aws sts get-caller-identity` works).
# Usage: scripts/deploy.sh            (from the repo root; extra args go to `terraform apply`)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> 1/4 Building the Lambda functions"
(cd "$ROOT/backend" && npm install --no-audit --no-fund && npm run build)

echo "==> 2/4 Creating or updating AWS resources with Terraform"
(cd "$ROOT/infra" && terraform init -input=false && terraform apply "$@")

out() { terraform -chdir="$ROOT/infra" output -raw "$1"; }
SITE_BUCKET="$(out site_bucket)"
DISTRIBUTION_ID="$(out cloudfront_distribution_id)"
SITE_URL="$(out site_url)"
SECRET_NAME="$(out anthropic_secret_name)"

echo "==> 3/4 Building the website"
(cd "$ROOT" && npm install --no-audit --no-fund && npm run build)

echo "==> 4/4 Uploading the website to S3"
# Hashed build files never change, so browsers may cache them for a year.
aws s3 sync "$ROOT/out/_next" "s3://$SITE_BUCKET/_next" --delete \
  --cache-control "public, max-age=31536000, immutable"
# Everything else (HTML etc.) is checked for updates on every visit.
aws s3 sync "$ROOT/out" "s3://$SITE_BUCKET" --delete --exclude "_next/*" \
  --cache-control "public, max-age=0, must-revalidate"
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" >/dev/null

if ! aws secretsmanager get-secret-value --secret-id "$SECRET_NAME" >/dev/null 2>&1; then
  echo
  echo "!! The Anthropic API key isn't set yet. Flowcharts will fail until you run:"
  echo "   aws secretsmanager put-secret-value --secret-id $SECRET_NAME --secret-string 'sk-ant-...'"
fi

echo
echo "Done: $SITE_URL"
echo "(A brand-new CloudFront distribution can take a few minutes to start serving.)"
