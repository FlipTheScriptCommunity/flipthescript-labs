import type { S3Client } from '@aws-sdk/client-s3';
import type { LambdaClient } from '@aws-sdk/client-lambda';
import type { CloudWatchLogsClient } from '@aws-sdk/client-cloudwatch-logs';
import type { IAMClient } from '@aws-sdk/client-iam';
import type { EC2Client } from '@aws-sdk/client-ec2';
import type { SSMClient } from '@aws-sdk/client-ssm';

export interface CheckResult {
  ok: boolean;
  /** Hebrew; `backticks` mark code / names (rendered LTR). */
  message: string;
}

export interface CheckContext {
  s3: S3Client;
  lambda: LambdaClient;
  logs: CloudWatchLogsClient;
  iam: IAMClient;
  ec2: EC2Client;
  ssm: SSMClient;
  /** The student's quiz answers: question id → option id. */
  answers: Record<string, string>;
  /**
   * What earlier checks found (bucket name, function ARN, ...), so later
   * checks look at the same resources. Checks run in task order.
   */
  found: Record<string, string>;
}

export interface LabSnippet {
  /** Hebrew caption above the code. */
  label: string;
  code: string;
}

/** A multiple-choice question, answered in the task itself. */
export interface LabQuizQuestion {
  id: string;
  /** Hebrew; `backticks` mark code / names. */
  question: string;
  options: { id: string; text: string }[];
  answer: string;
  /** Shown once the student picks the right answer — the "why". */
  explanation: string;
}

export interface LabTask {
  id: string;
  title: string;
  /** Hebrew paragraphs; `backticks` mark code / names (rendered LTR). */
  body: string[];
  /** Code the student copies into the console. */
  snippets?: LabSnippet[];
  /** Extra explanation, behind a "רמז" toggle. */
  hint?: string;
  /** A full answer, behind its own toggle — for when the student is stuck. */
  solution?: LabSnippet;
  /** Questions answered right in the task (their ids are global to the lab). */
  quiz?: LabQuizQuestion[];
  /** Optional extra task; the lab is complete without it. */
  bonus?: boolean;
  /** Inspects the real resources in Floci. */
  check: (ctx: CheckContext) => Promise<CheckResult>;
}

/**
 * One command in a lab's closing "see it from the CLI" section. `{name}`
 * placeholders are filled from what the checks found (CheckContext.found).
 */
export type LabCliCommand = { label: string } & (
  | { aws: string } // AWS CLI arguments, rendered for the student's CLI choice
  | { shell: string } // a plain shell command
);

export interface LabDefinition {
  id: string;
  tasks: LabTask[];
  /** Closing section: commands showing that what was built really exists. */
  cli?: { intro: string; commands: LabCliCommand[] };
  /** Hebrew, shown when every required task passes: what the student built. */
  completeMessage: string;
}
