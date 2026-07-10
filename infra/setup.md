# One-time AWS setup

Everything below is a **one-time** setup with the AWS CLI. After this, pushing to
`main` builds and ships automatically (see `.github/workflows/deploy.yml`).

Set these shell variables first:

```bash
export AWS_REGION=us-east-1
export ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export APP=neptunian-gaussian-auctions
export TABLE=neptunian-gaussian-auctions
export ECR=$APP
export CONTENT_BUCKET="${APP}-content-${ACCOUNT_ID}"
```

## 1. ECR repository

```bash
aws ecr create-repository \
  --repository-name "$ECR" \
  --image-scanning-configuration scanOnPush=true \
  --region "$AWS_REGION"
```

The image URI is `"$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com/$ECR"`.

## 2. DynamoDB table (single-table + GSI1, on-demand)

```bash
aws dynamodb create-table \
  --table-name "$TABLE" \
  --billing-mode PAY_PER_REQUEST \
  --attribute-definitions \
    AttributeName=PK,AttributeType=S \
    AttributeName=SK,AttributeType=S \
    AttributeName=gsi1pk,AttributeType=S \
    AttributeName=gsi1sk,AttributeType=S \
  --key-schema \
    AttributeName=PK,KeyType=HASH \
    AttributeName=SK,KeyType=RANGE \
  --global-secondary-indexes '[{
    "IndexName": "gsi1",
    "KeySchema": [
      {"AttributeName":"gsi1pk","KeyType":"HASH"},
      {"AttributeName":"gsi1sk","KeyType":"RANGE"}
    ],
    "Projection": {"ProjectionType":"ALL"}
  }]' \
  --region "$AWS_REGION"
```

## 2b. Content bucket (lot images)

Lot content is **never committed or baked into the image** — images live in a
private S3 bucket and are uploaded by hand. The server reads keys under `lots/`
and only serves an image once its lot has actually gone to auction.

```bash
aws s3api create-bucket --bucket "$CONTENT_BUCKET" --region "$AWS_REGION"
aws s3api put-public-access-block --bucket "$CONTENT_BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

> `create-bucket` needs `--create-bucket-configuration LocationConstraint=$AWS_REGION`
> for any region other than `us-east-1`.

### Seed production content

The app can't open an auction with an empty queue. Seed it once. Easiest path:
run the seed script locally pointed at production (omit `DYNAMODB_ENDPOINT`, set
real AWS creds + `TABLE_NAME=$TABLE`), and upload the images the manifest
references:

```bash
TABLE_NAME=$TABLE AWS_REGION=$AWS_REGION npm run seed
aws s3 cp content/lots/ "s3://$CONTENT_BUCKET/lots/" --recursive
```

Add more lots later with `npm run sync` + `aws s3 cp` (see README → Adding lots).

## 3. IAM roles for App Runner

### 3a. ECR access role (lets App Runner pull the image)

```bash
aws iam create-role --role-name "${APP}-ecr-access" \
  --assume-role-policy-document '{
    "Version":"2012-10-17",
    "Statement":[{"Effect":"Allow",
      "Principal":{"Service":"build.apprunner.amazonaws.com"},
      "Action":"sts:AssumeRole"}]}'

aws iam attach-role-policy --role-name "${APP}-ecr-access" \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess
```

### 3b. Instance role (the running task's permissions — DynamoDB on THIS table only)

```bash
aws iam create-role --role-name "${APP}-instance" \
  --assume-role-policy-document '{
    "Version":"2012-10-17",
    "Statement":[{"Effect":"Allow",
      "Principal":{"Service":"tasks.apprunner.amazonaws.com"},
      "Action":"sts:AssumeRole"}]}'

cat > /tmp/ddb-policy.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": [
      "dynamodb:GetItem", "dynamodb:BatchGetItem", "dynamodb:Query",
      "dynamodb:Scan", "dynamodb:PutItem", "dynamodb:UpdateItem",
      "dynamodb:DeleteItem", "dynamodb:TransactWriteItems",
      "dynamodb:DescribeTable"
    ],
    "Resource": [
      "arn:aws:dynamodb:${AWS_REGION}:${ACCOUNT_ID}:table/${TABLE}",
      "arn:aws:dynamodb:${AWS_REGION}:${ACCOUNT_ID}:table/${TABLE}/index/*"
    ]
  }]
}
JSON

aws iam put-role-policy --role-name "${APP}-instance" \
  --policy-name ddb-crud --policy-document file:///tmp/ddb-policy.json

# Read-only access to the lot images (the server streams them at /lots/<file>).
cat > /tmp/s3-policy.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:GetObject"],
    "Resource": ["arn:aws:s3:::${CONTENT_BUCKET}/lots/*"]
  }]
}
JSON

aws iam put-role-policy --role-name "${APP}-instance" \
  --policy-name content-read --policy-document file:///tmp/s3-policy.json
```

## 4. App Runner service

Push an image first (locally or via CI) so `:latest` exists, then create the
service. `MinSize=MaxSize=1` keeps in-memory rate limiting and the lazy rollover
single-instance-safe.

> Filling the `REPLACE_ME` env values below: get `GOOGLE_CLIENT_ID` by following
> **Google sign-in setup** in the [README](../README.md#google-sign-in-setup);
> generate `SESSION_SECRET` / `ROLLOVER_SECRET` / `IP_SALT` as long random strings
> (e.g. `openssl rand -hex 32`); set `PUBLIC_URL` to your domain.

```bash
cat > /tmp/apprunner.json <<JSON
{
  "ServiceName": "${APP}",
  "SourceConfiguration": {
    "AutoDeploymentsEnabled": true,
    "AuthenticationConfiguration": {
      "AccessRoleArn": "arn:aws:iam::${ACCOUNT_ID}:role/${APP}-ecr-access"
    },
    "ImageRepository": {
      "ImageRepositoryType": "ECR",
      "ImageIdentifier": "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR}:latest",
      "ImageConfiguration": {
        "Port": "8090",
        "RuntimeEnvironmentVariables": {
          "TABLE_NAME": "${TABLE}",
          "AWS_REGION": "${AWS_REGION}",
          "CONTENT_BUCKET": "${CONTENT_BUCKET}",
          "GOOGLE_CLIENT_ID": "REPLACE_ME.apps.googleusercontent.com",
          "SESSION_SECRET": "REPLACE_WITH_LONG_RANDOM",
          "ROLLOVER_SECRET": "REPLACE_WITH_RANDOM",
          "IP_SALT": "REPLACE_WITH_RANDOM",
          "CURRENCY_SYMBOL": "$",
          "BRAND_NAME": "The Neptunian Gaussian Auctions",
          "SHARE_TAG": "TNGA",
          "PUBLIC_URL": "https://REPLACE_WITH_YOUR_DOMAIN",
          "SLATE_URL": "https://slatesource.com/s/neptunian-gaussian-auctions",
          "NODE_ENV": "production"
        }
      }
    }
  },
  "InstanceConfiguration": {
    "Cpu": "0.25 vCPU",
    "Memory": "0.5 GB",
    "InstanceRoleArn": "arn:aws:iam::${ACCOUNT_ID}:role/${APP}-instance"
  },
  "HealthCheckConfiguration": {
    "Protocol": "HTTP",
    "Path": "/healthz",
    "Interval": 10,
    "Timeout": 5,
    "HealthyThreshold": 1,
    "UnhealthyThreshold": 5
  }
}
JSON

aws apprunner create-service --cli-input-json file:///tmp/apprunner.json --region "$AWS_REGION"
```

> App Runner enforces min/max instances via **auto scaling configurations**. The
> default config already effectively runs one instance for this traffic; to pin
> it hard, create a config with `MinSize=1 MaxSize=1` and pass its ARN as
> `AutoScalingConfigurationArn` in the service. For a hobby game the default is
> fine — cost stays flat because there's ~no concurrency.

Grab the service URL:

```bash
aws apprunner list-services --region "$AWS_REGION" \
  --query "ServiceSummaryList[?ServiceName=='${APP}'].ServiceUrl" --output text
```

## 5. Custom domain

```bash
export SERVICE_ARN=$(aws apprunner list-services --region "$AWS_REGION" \
  --query "ServiceSummaryList[?ServiceName=='${APP}'].ServiceArn" --output text)

aws apprunner associate-custom-domain \
  --service-arn "$SERVICE_ARN" \
  --domain-name "auctions.example.com" \
  --region "$AWS_REGION"
```

The response lists **CertificateValidationRecords** (CNAMEs) plus the target to
point your domain at. At your registrar / DNS host, add:

- The certificate-validation CNAME records exactly as returned (for ACM).
- A CNAME (or ALIAS/ANAME at the apex) from your domain to the App Runner
  service URL returned above.

Then set `PUBLIC_URL=https://auctions.example.com` in the service env and
redeploy so share/OG URLs are absolute and correct.

## 6. CI user + GitHub secrets

Create a **CI-only** IAM user scoped to ECR push:

```bash
aws iam create-user --user-name "${APP}-ci"

cat > /tmp/ci-ecr.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {"Effect":"Allow","Action":"ecr:GetAuthorizationToken","Resource":"*"},
    {"Effect":"Allow",
     "Action":["ecr:BatchCheckLayerAvailability","ecr:PutImage",
               "ecr:InitiateLayerUpload","ecr:UploadLayerPart",
               "ecr:CompleteLayerUpload","ecr:BatchGetImage"],
     "Resource":"arn:aws:ecr:${AWS_REGION}:${ACCOUNT_ID}:repository/${ECR}"}
  ]
}
JSON

aws iam put-user-policy --user-name "${APP}-ci" \
  --policy-name ecr-push --policy-document file:///tmp/ci-ecr.json

aws iam create-access-key --user-name "${APP}-ci"
```

Add these **repository secrets** in GitHub (Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `AWS_ACCESS_KEY_ID` | from the `create-access-key` output |
| `AWS_SECRET_ACCESS_KEY` | from the `create-access-key` output |
| `APP_URL` | `https://auctions.example.com` (for the rollover ping) |
| `ROLLOVER_SECRET` | same value you set in the App Runner env |

If your ECR repo name or region differ from the defaults, update the `env:` block
at the top of `.github/workflows/deploy.yml`.
