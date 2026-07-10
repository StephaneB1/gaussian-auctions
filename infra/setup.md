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

## 3. Runtime credentials for the app

> **History:** this app originally targeted AWS App Runner (IAM instance role,
> no static keys). App Runner **closed to new customers on 2026-04-30**, so
> production now runs on a **Lightsail container service**. Lightsail containers
> cannot assume IAM roles, so the app authenticates with the access keys of a
> least-privilege IAM **user** instead, injected as env vars.

Create the app user with DynamoDB access on THIS table only:

```bash
aws iam create-user --user-name "${APP}-app"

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

aws iam put-user-policy --user-name "${APP}-app" \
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

aws iam put-user-policy --user-name "${APP}-app" \
  --policy-name content-read --policy-document file:///tmp/s3-policy.json

# Access keys — these go into the Lightsail container env (step 4), nowhere else.
aws iam create-access-key --user-name "${APP}-app"
```

## 4. Lightsail container service

`scale 1` keeps in-memory rate limiting and the lazy rollover
single-instance-safe; `micro` (0.25 vCPU / 512 MB) matches the app's needs.

```bash
export LS_SERVICE=gaussian-auctions   # Lightsail service names are tight — keep it short

aws lightsail create-container-service \
  --service-name "$LS_SERVICE" --power micro --scale 1

# Let Lightsail pull from the private ECR repo: activate its puller role...
aws lightsail update-container-service --service-name "$LS_SERVICE" \
  --private-registry-access ecrImagePullerRole={isActive=true}

# ...and grant that role on the repo (principalArn comes from the command above).
PULLER_ARN=$(aws lightsail get-container-services --service-name "$LS_SERVICE" \
  --query "containerServices[0].privateRegistryAccess.ecrImagePullerRole.principalArn" --output text)

cat > /tmp/ecr-repo-policy.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowLightsailPull",
    "Effect": "Allow",
    "Principal": {"AWS": "${PULLER_ARN}"},
    "Action": ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"]
  }]
}
JSON

aws ecr set-repository-policy --repository-name "$ECR" \
  --policy-text file:///tmp/ecr-repo-policy.json
```

### First deployment

> Filling the `REPLACE_ME` env values below: get `GOOGLE_CLIENT_ID` by following
> **Google sign-in setup** in the [README](../README.md#google-sign-in-setup);
> generate `SESSION_SECRET` / `ROLLOVER_SECRET` / `IP_SALT` as long random strings
> (e.g. `openssl rand -hex 32`); the `AWS_*` keys are the `${APP}-app` user's
> (step 3); set `PUBLIC_URL` to your domain.

```bash
cat > /tmp/deployment.json <<JSON
{
  "serviceName": "${LS_SERVICE}",
  "containers": {
    "app": {
      "image": "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR}:latest",
      "ports": {"8090": "HTTP"},
      "environment": {
        "TABLE_NAME": "${TABLE}",
        "AWS_REGION": "${AWS_REGION}",
        "AWS_ACCESS_KEY_ID": "REPLACE_WITH_APP_USER_KEY_ID",
        "AWS_SECRET_ACCESS_KEY": "REPLACE_WITH_APP_USER_SECRET",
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
  },
  "publicEndpoint": {
    "containerName": "app",
    "containerPort": 8090,
    "healthCheck": {
      "path": "/healthz",
      "intervalSeconds": 10,
      "timeoutSeconds": 5,
      "healthyThreshold": 2,
      "unhealthyThreshold": 5,
      "successCodes": "200"
    }
  }
}
JSON

aws lightsail create-container-service-deployment --cli-input-json file:///tmp/deployment.json
```

Later deploys don't repeat this: CI re-creates the current deployment spec after
each image push (see `.github/workflows/deploy.yml`), so the env lives only in
Lightsail. To *change* an env var, edit `/tmp/deployment.json` and re-run the
command above.

Grab the service URL (default domain):

```bash
aws lightsail get-container-services --service-name "$LS_SERVICE" \
  --query "containerServices[0].url" --output text
```

## 5. Custom domain

Lightsail terminates TLS with its own managed certificate:

```bash
aws lightsail create-certificate --certificate-name "${LS_SERVICE}-cert" \
  --domain-name "example.com" --subject-alternative-names "www.example.com"
```

The response (also `aws lightsail get-certificates --certificate-name ...`)
lists DNS validation CNAMEs — add them to the domain's Route 53 hosted zone.
Once the cert is ISSUED, attach it:

```bash
aws lightsail update-container-service --service-name "$LS_SERVICE" \
  --public-domain-names "${LS_SERVICE}-cert=example.com,www.example.com"
```

Point the domain at the service. The apex needs a Route 53 **alias A record**
whose target hosted zone is Lightsail's per-region container-service zone
(`Z06246771KYU0IRHI74W4` for us-east-1 — full table in the
[Lightsail docs](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-route-53-alias-record-for-container-service.html)):

```bash
LS_URL=$(aws lightsail get-container-services --service-name "$LS_SERVICE" \
  --query "containerServices[0].url" --output text | sed -e 's|https://||' -e 's|/$||')

cat > /tmp/dns.json <<JSON
{
  "Changes": [
    {"Action": "UPSERT", "ResourceRecordSet": {
      "Name": "example.com.", "Type": "A",
      "AliasTarget": {"HostedZoneId": "Z06246771KYU0IRHI74W4",
                      "DNSName": "${LS_URL}.", "EvaluateTargetHealth": true}}},
    {"Action": "UPSERT", "ResourceRecordSet": {
      "Name": "www.example.com.", "Type": "CNAME", "TTL": 300,
      "ResourceRecords": [{"Value": "${LS_URL}"}]}}
  ]
}
JSON

aws route53 change-resource-record-sets \
  --hosted-zone-id REPLACE_WITH_YOUR_ZONE_ID --change-batch file:///tmp/dns.json
```

`PUBLIC_URL` in the container env should be `https://example.com` so share/OG
URLs are absolute and correct.

## 6. CI user + GitHub secrets

Create a **CI-only** IAM user scoped to ECR push plus the Lightsail redeploy
call the workflow makes after each push:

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
     "Resource":"arn:aws:ecr:${AWS_REGION}:${ACCOUNT_ID}:repository/${ECR}"},
    {"Effect":"Allow",
     "Action":["lightsail:GetContainerServices",
               "lightsail:CreateContainerServiceDeployment"],
     "Resource":"arn:aws:lightsail:${AWS_REGION}:${ACCOUNT_ID}:ContainerService/*"}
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
| `ROLLOVER_SECRET` | same value you set in the Lightsail container env |

If your ECR repo name or region differ from the defaults, update the `env:` block
at the top of `.github/workflows/deploy.yml`.
