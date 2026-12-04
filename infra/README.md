# FlowAlgo infrastructure (Terraform)

Every AWS resource FlowAlgo uses, split by concern:

| File | What it creates |
|---|---|
| `versions.tf` | Terraform and provider versions, default tags on every resource |
| `variables.tf` | Settings you can change (region, model, worker concurrency…) |
| `storage.tf` | S3 buckets: site, uploads (with the event notification that starts the pipeline), results |
| `cdn.tf` | CloudFront distribution: the site from S3, `/api/*` to API Gateway |
| `api.tf` | API Gateway HTTP API, routes, throttling, access logs |
| `lambda.tf` | The `api` and `worker` Lambda functions and their IAM roles |
| `queue.tf` | SQS jobs queue, dead-letter queue, and the queue to worker trigger |
| `database.tf` | DynamoDB jobs table with the `byOwner` index and TTL |
| `secrets.tf` | Secrets Manager secret for the Anthropic key, and the CloudFront to API shared secret |
| `monitoring.tf` | CloudWatch alarms and dashboard |
| `outputs.tf` | URLs and names the deploy script and you will need |

## Usage

`scripts/deploy.sh` (or `deploy.ps1` on Windows) at the repo root runs everything in order. To run Terraform by hand:

```bash
(cd ../backend && npm install && npm run build)   # Terraform zips backend/dist/
terraform init
terraform plan
terraform apply
```

## Settings

Copy `terraform.tfvars.example` to `terraform.tfvars`. The most useful settings:

- `worker_max_concurrency` (default 5) sets how many flowcharts are generated at once. Raise it as traffic grows, within your Claude API rate limits.
- `environment` lets you deploy separate `dev` and `prod` copies. Run each with its own state (see below) or Terraform workspace.
- `force_destroy` set to `true` in dev lets `terraform destroy` remove buckets that still contain files.

## Remote state

State starts out local (`terraform.tfstate`, which git ignores). Before working from more than one machine, or from CI, move it to S3:

1. Create a versioned S3 bucket for state.
2. Uncomment the `backend "s3"` block in `versions.tf` and fill in the bucket name.
3. Run `terraform init -migrate-state`.

## Tearing down

```bash
terraform destroy
```

The Anthropic key secret is kept in a 7-day recovery window after deletion. To redeploy with the same name sooner, restore it with `aws secretsmanager restore-secret`.
