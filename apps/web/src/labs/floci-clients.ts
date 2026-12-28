import { S3Client } from '@aws-sdk/client-s3';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { CloudWatchLogsClient } from '@aws-sdk/client-cloudwatch-logs';
import { IAMClient } from '@aws-sdk/client-iam';
import { EC2Client } from '@aws-sdk/client-ec2';
import { SSMClient } from '@aws-sdk/client-ssm';
import { FLOCI_ENDPOINT } from '@/lib/floci';
import type { CheckContext } from './types';

// AWS SDK clients pointed at the student's Floci, for lab checks. Floci's
// dummy credentials; nothing here can reach a real AWS account.
const base = {
  region: 'us-east-1',
  endpoint: FLOCI_ENDPOINT,
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
};

export function createCheckContext(
  answers: Record<string, string> = {},
): CheckContext {
  return {
    s3: new S3Client({
      ...base,
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
    lambda: new LambdaClient(base),
    logs: new CloudWatchLogsClient(base),
    iam: new IAMClient(base),
    ec2: new EC2Client(base),
    ssm: new SSMClient(base),
    answers,
    found: {},
  };
}
