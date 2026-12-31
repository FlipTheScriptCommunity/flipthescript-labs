#!/usr/bin/env bash
# Maintainer end-to-end test for labs/serverless-pipeline.
#
# For each challenge: `lab check N` must FAIL on the empty step, then PASS after the
# reference solution for that step is applied. Run it when bumping the Floci image.
#
# Needs: a running Floci on $AWS_ENDPOINT_URL (see .devcontainer/post-start.sh),
# AWS CLI v2, python3 with boto3 + python-bidi, zip. Terraform is optional (step 6).
# Usage: labs/tools/e2e-serverless-pipeline.sh   (wipes the Floci state!)
set -euo pipefail

LAB_DIR="$(cd "$(dirname "$0")/../serverless-pipeline" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp -r "$LAB_DIR"/. "$WORK"/
export LAB_ROOT="$WORK" LAB_BIDI=0 NO_COLOR=1
export AWS_ENDPOINT_URL="${AWS_ENDPOINT_URL:-http://localhost:4566}" AWS_DEFAULT_REGION=us-east-1
export AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_PAGER=""
PY="${PYTHON:-python3}"
lab() { "$PY" "$WORK/.lab/bin/lab" "$@"; }

expect_fail() { if lab check "$1" >/dev/null 2>&1; then echo "FAIL: check $1 passed on an empty step"; exit 1; fi; echo "ok   check $1 fails before the solution"; }
expect_pass() { if ! out=$(lab check "$1" 2>&1); then echo "$out"; echo "FAIL: check $1 did not pass"; exit 1; fi; echo "ok   check $1 passes after the solution"; }

echo "== resetting Floci"
lab reset-cloud --yes >/dev/null

ACCT=000000000000
QURL="$AWS_ENDPOINT_URL/$ACCT/orders"

expect_fail 1
aws s3api create-bucket --bucket orders-inbox >/dev/null
aws s3api put-bucket-versioning --bucket orders-inbox --versioning-configuration Status=Enabled
expect_pass 1

expect_fail 2
aws sqs create-queue --queue-name orders-dlq >/dev/null
cat > "$WORK/attrs.json" <<EOF
{"RedrivePolicy": "{\"deadLetterTargetArn\":\"arn:aws:sqs:us-east-1:$ACCT:orders-dlq\",\"maxReceiveCount\":\"3\"}"}
EOF
aws sqs create-queue --queue-name orders --attributes "file://$WORK/attrs.json" >/dev/null
expect_pass 2

expect_fail 3
aws s3api put-bucket-notification-configuration --bucket orders-inbox --notification-configuration \
  "{\"QueueConfigurations\":[{\"QueueArn\":\"arn:aws:sqs:us-east-1:$ACCT:orders\",\"Events\":[\"s3:ObjectCreated:*\"],\"Filter\":{\"Key\":{\"FilterRules\":[{\"Name\":\"suffix\",\"Value\":\".json\"}]}}}]}"
expect_pass 3
aws sqs purge-queue --queue-url "$QURL"   # drop the s3:TestEvent

expect_fail 4
aws dynamodb create-table --table-name Orders \
  --attribute-definitions AttributeName=orderId,AttributeType=S \
  --key-schema AttributeName=orderId,KeyType=HASH --billing-mode PAY_PER_REQUEST >/dev/null
expect_pass 4

expect_fail 5
aws iam create-role --role-name process-order-role --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
(cd "$WORK/lambda/process_order" && zip -q ../process_order.zip handler.py)
aws lambda create-function --function-name process-order --runtime python3.12 --handler handler.handler \
  --zip-file "fileb://$WORK/lambda/process_order.zip" --role "arn:aws:iam::$ACCT:role/process-order-role" \
  --environment 'Variables={TABLE_NAME=Orders}' --timeout 30 >/dev/null
aws lambda create-event-source-mapping --function-name process-order \
  --event-source-arn "arn:aws:sqs:us-east-1:$ACCT:orders" --batch-size 5 >/dev/null
expect_pass 5

# Re-running an earlier check once Lambda drains the queue must still pass.
expect_pass 3

if ! command -v terraform >/dev/null; then
  echo "skip check 6 (terraform not installed)"
  exit 0
fi
expect_fail 6
echo "NOTE: step 6 needs a reference main.tf; not automated yet"
