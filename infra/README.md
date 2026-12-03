# Infrastructure — AWS Serverless

Infrastructure as code for running the Mood Diary API on AWS. The whole NestJS app runs in **one Lambda function**
(container image + [Lambda Web Adapter](https://github.com/aws/aws-lambda-web-adapter)) behind an **API Gateway HTTP API**,
deployed with **AWS SAM**.

| | |
|---|---|
| **Status** | Templates ready, not yet deployed. Progress: [`PLAN.md`](PLAN.md) |
| **Design rationale** | [ADR-006](../docs/architecture.md) |
| **Diagram** | [`architecture.drawio.png`](architecture.drawio.png): a PNG with the diagram embedded, editable with the VS Code Draw.io extension |
| **Target cost** | About $0/month on always-free tiers; budget cap $5/month |

## Architecture

![AWS architecture](architecture.drawio.png)

| Resource | Purpose | Key settings |
|---|---|---|
| `AWS::Serverless::HttpApi` | Public entry point, catch-all route | Stage throttling: 20 req/s, burst 50; `/internal/jobs` requires IAM |
| `AWS::Serverless::Function` | Runs the unmodified `node dist/main.js` | Container image, x86_64, 1024 MB, 30 s timeout |
| `AWS::Logs::LogGroup` | Function logs | 7-day retention |
| `AWS::Scheduler::Schedule` ×3 | Daily reminders (hourly :00), letter emails (hourly :05), purge (03:00 UTC) | 2 retries, then dead-letter queue |
| `AWS::SQS::Queue` | Dead-letter queue for schedule deliveries that keep failing | 14-day retention |
| `AWS::IAM::Role` | Lets the scheduler invoke the function and write to the DLQ only | Trust limited to this account |
| ECR repository | Stores the image | Created by SAM (`resolve_image_repos`) |

**How scheduled jobs reach the app.** The scheduler invokes the same function with `{"job": "<name>"}`. Lambda Web
Adapter turns any non-HTTP event into `POST /internal/jobs`, and [`JobsController`](../src/jobs/jobs.controller.ts)
runs the existing scheduler class for that job. The route is closed to the internet twice: API Gateway requires IAM
on `/internal/jobs`, and the controller rejects any request carrying API Gateway's request context. Jobs are
idempotent (claim-then-send), so a retry or overlap with the old cron never sends an email twice.

**Not used, by design:** VPC, NAT Gateway, ALB, RDS, WAF. Each one has an hourly or monthly cost that the app does not
need. The database is an external Postgres with a public TLS endpoint, so the function needs no VPC.

## Repository Layout

```
Dockerfile.lambda          # Multi-stage image: build with pnpm, run on node:24-slim + Web Adapter
infra/
├── app/
│   ├── template.yaml      # SAM template (API + function + logs)
│   └── samconfig.toml     # Region, stack name, non-secret parameters
├── github-oidc.yaml       # One-time stack: GitHub OIDC provider + deploy and CloudFormation roles
├── PLAN.md                # Step-by-step migration plan and status
├── architecture.drawio.png # Architecture diagram (editable PNG)
└── README.md
```

## Configuration

**Template parameters** (non-secret, set in [`app/samconfig.toml`](app/samconfig.toml)):

| Parameter | Example | Notes |
|---|---|---|
| `FrontendAppUrl` | `https://mood-diary-frontend.vercel.app` | Also used for CORS and the links in emails |
| `MailFrom` | `Mood Diary <you@example.com>` | Must be a verified sender at your SMTP provider |
| `SmtpHost` | `smtp-relay.brevo.com` | Default |
| `SmtpPort` | `587` | Default. Lambda blocks only port 25 |

**Secrets** (SSM Parameter Store, `String` type, standard tier, free). They are referenced with
`{{resolve:ssm:...}}` and never stored in git or in `samconfig.toml`:

| Parameter | Value |
|---|---|
| `/mood-diary/database-url` | Postgres connection string |
| `/mood-diary/jwt-access-secret` | 32+ random characters |
| `/mood-diary/smtp-user`, `/mood-diary/smtp-password` | SMTP credentials |
| `/mood-diary/cloudinary-cloud-name`, `/mood-diary/cloudinary-api-key`, `/mood-diary/cloudinary-api-secret` | Cloudinary credentials |

Fixed in the template: `SCHEDULER_ENABLED=false` (no in-process cron; also enables `/internal/jobs`),
`AWS_LWA_PASS_THROUGH_PATH=/internal/jobs`, `COOKIE_SECURE=true`, `TRUST_PROXY_HOPS=2` (Vercel → API Gateway).

## Deployment

### Prerequisites

- AWS CLI v2 signed in as a non-root user (`aws sts get-caller-identity`)
- AWS SAM CLI
- Docker Desktop running
- An AWS Budgets alert configured (recommended: actual > $1, forecast > $4)

### 1. Prepare the database

```bash
DATABASE_URL="<postgres-url>" pnpm exec prisma migrate deploy
```

Migrations run from your machine or from CI, never inside Lambda.

### 2. Store secrets

```bash
for name in database-url jwt-access-secret smtp-user smtp-password \
            cloudinary-cloud-name cloudinary-api-key cloudinary-api-secret; do
  read -rsp "$name: " value; echo
  aws ssm put-parameter --region ap-southeast-1 --type String --overwrite \
    --name "/mood-diary/$name" --value "$value"
done
```

`read -s` keeps values off the screen and out of shell history.

### 3. (Optional) Run the image locally

```bash
docker build -f Dockerfile.lambda -t mood-diary-api:local .
docker run --rm -p 8080:8080 --env-file .env -e NODE_ENV=development -e PORT=8080 \
  -e DATABASE_URL="<url-reachable-from-the-container>" mood-diary-api:local
curl http://localhost:8080/health
```

Outside Lambda the adapter stays idle and the app runs as a plain HTTP server.

### 4. Build and deploy

```bash
cd infra/app
sam build
sam deploy          # review the change set, then confirm
```

### 5. Verify

```bash
API_URL=$(aws cloudformation describe-stacks --stack-name mood-diary --region ap-southeast-1 \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
curl "$API_URL/health"
```

### 6. Cutover and rollback

| Action | How |
|---|---|
| Cutover | On Vercel, set `NEXT_PUBLIC_API_URL=$API_URL` and redeploy the frontend |
| Rollback | Point `NEXT_PUBLIC_API_URL` back to the previous backend and redeploy |

Once the schedules have run successfully for a day (check the logs and that the DLQ is empty), shut down the previous
backend. Running both in the meantime is safe because jobs are idempotent.

## Continuous Deployment

Every push to `main` that passes CI deploys automatically (job `deploy` in
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):

```
lint, migrate, build, test  →  assume AWS role via OIDC  →  prisma migrate deploy (Neon)  →  sam build && sam deploy  →  GET /health
```

| Design choice | Why |
|---|---|
| OIDC, no access keys | GitHub gets short-lived credentials per run; the role trusts only `refs/heads/main` of this repository |
| Two roles | The deploy role can only drive CloudFormation, push to ECR and read the DB URL. Resources are created by `cfn-exec-mood-diary`, which may only manage IAM roles named `mood-diary-*` (neither role matches, so the pipeline cannot widen its own permissions) |
| Migrations before deploy | New code always meets the new schema. Migrations must therefore be backward compatible (add first, remove in a later release) |
| No cancellation on `main` | A newer push waits instead of interrupting a deploy in progress |

**One-time setup** (after the first manual deploy):

```bash
aws cloudformation deploy --template-file infra/github-oidc.yaml --stack-name mood-diary-github-oidc   --capabilities CAPABILITY_NAMED_IAM --region ap-southeast-1
aws cloudformation describe-stacks --stack-name mood-diary-github-oidc --region ap-southeast-1   --query "Stacks[0].Outputs[?OutputKey=='DeployRoleArn'].OutputValue" --output text
```

Then in GitHub: **Settings → Secrets and variables → Actions → Variables**, add `AWS_DEPLOY_ROLE_ARN` with that value.
Until the variable exists, the deploy job is skipped and CI behaves as before. If the account already has a GitHub OIDC
provider, delete `GitHubOidcProvider` from the template and reference the existing one.

## Operations

| Task | Command |
|---|---|
| Tail logs | `sam logs --stack-name mood-diary --name ApiFunction --tail` |
| Deploy a code change | `sam build && sam deploy` |
| Run a job now | `aws lambda invoke --function-name mood-diary-api --invocation-type Event --cli-binary-format raw-in-base64-out --payload '{"job":"send-daily-reminders"}' /dev/null` |
| Check failed deliveries | `aws sqs get-queue-attributes --queue-url $(aws sqs get-queue-url --queue-name mood-diary-jobs-dlq --query QueueUrl --output text) --attribute-names ApproximateNumberOfMessages` |
| Rotate a secret | Update the SSM parameter, then `sam deploy` (secrets are resolved at deploy time) |
| Tear down | `sam delete --stack-name mood-diary` (SSM parameters are kept; delete them separately) |

## Cost

| Service | Free allowance | Expected usage |
|---|---|---|
| Lambda | 1M requests + 400k GB-s per month, always free | Well below |
| API Gateway HTTP API | 1M calls/month in the first 12 months, then $1 per million | Cents at most |
| CloudWatch Logs | 5 GB ingestion/month | Well below with 7-day retention |
| ECR | 500 MB/month in the first 12 months | One image of a few hundred MB; cents after that |
| SSM Parameter Store | Standard parameters are free | 7 parameters |
| EventBridge Scheduler | 14M invocations/month | About 1,500 |
| SQS | 1M requests/month, always free | Near zero (DLQ only) |

## AWS Developer Associate (DVA-C02) Coverage

✅ in this template · ⏳ planned in [`PLAN.md`](PLAN.md)

| Exam domain | Applied |
|---|---|
| Development with AWS Services | ✅ Lambda container image, Web Adapter, memory/timeout sizing · ✅ HTTP API with throttling · ✅ EventBridge Scheduler with retries + SQS DLQ, async invocation · ⏳ DynamoDB TTL counters |
| Security | ✅ Secrets in SSM via dynamic references · ✅ Least-privilege roles (scheduler can only invoke one function) · ✅ IAM-authorized API route · ✅ GitHub OIDC, no long-lived keys |
| Deployment | ✅ SAM / CloudFormation change sets, ECR · ✅ Cutover with rollback · ✅ CI/CD on merge to `main` with a CloudFormation service role |
| Troubleshooting & Optimization | ✅ Log retention · ✅ Cost-driven design (no VPC/NAT) · ⏳ X-Ray tracing, CloudWatch alarms |

## Known Limitations

Tracked with their fixes in [ADR-006](../docs/architecture.md) and [`PLAN.md`](PLAN.md):

- A job that fails inside the app is logged, not retried by Lambda (the next scheduled run retries it); the DLQ only
  catches deliveries the scheduler could not make. A CloudWatch alarm on errors comes in step 8.
- Jobs share the API function's 30 s timeout, which is ample at the current scale.
- The rate-limit counter is per Lambda instance; it moves to DynamoDB.
- Request payloads are capped at about 6 MB by Lambda; large photo uploads move to direct browser-to-Cloudinary uploads.
- Secrets resolved at deploy time are visible in the function configuration; upgrade to `SecureString` read at runtime if needed.
