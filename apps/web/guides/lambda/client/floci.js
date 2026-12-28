// Optional "real mode" for the Lambda guide. When the student connects Floci (a
// local AWS emulator, https://floci.io) on the guide page, the function they
// create here really exists in Floci: Deploy uploads the code, Test invokes
// it in a real Lambda container, Add trigger wires a real S3 bucket to it
// (S3 → Lambda), and the Monitor tab reads its real CloudWatch logs.
//
// Without Floci the guide behaves exactly as before — code runs in a Web Worker
// in the browser (runtime.js). The connection itself lives on the site's guide
// page, outside this iframe; see ../../_shared/floci-bridge.js.

import {
  LambdaClient,
  CreateFunctionCommand,
  UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand,
  GetFunctionCommand,
  InvokeCommand,
  AddPermissionCommand,
  ListFunctionsCommand,
  DeleteFunctionCommand,
  GetPolicyCommand,
  RemovePermissionCommand,
} from '@aws-sdk/client-lambda';
import {
  S3Client,
  ListBucketsCommand,
  GetBucketNotificationConfigurationCommand,
  PutBucketNotificationConfigurationCommand,
} from '@aws-sdk/client-s3';
import {
  CloudWatchLogsClient,
  FilterLogEventsCommand,
} from '@aws-sdk/client-cloudwatch-logs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { DEFAULT_CODE, getRuntime } from './data';
import {
  FLOCI_ACCOUNT_ID,
  FLOCI_CREDENTIALS,
  FLOCI_ENDPOINT,
} from '../../_shared/floci-bridge';

export {
  subscribeToFlociStatus,
  reportActivity,
  reportFlociLost,
  isNetworkError,
  describeError,
} from '../../_shared/floci-bridge';

const base = (region) => ({
  region,
  endpoint: FLOCI_ENDPOINT,
  credentials: FLOCI_CREDENTIALS,
});

const clients = new Map();
function client(Kind, region, extra = {}) {
  const key = `${Kind.name}:${region}`;
  if (!clients.has(key))
    clients.set(key, new Kind({ ...base(region), ...extra }));
  return clients.get(key);
}
const lambda = (region) => client(LambdaClient, region);
const s3 = (region) =>
  client(S3Client, region, {
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
const logs = (region) => client(CloudWatchLogsClient, region);

// Lambda takes code as a .zip; build one in the browser from the editor's
// single index.mjs file (Node.js loads .mjs as an ES module).
const zipCode = (code) => zipSync({ 'index.mjs': strToU8(code) });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Creating or updating a function is asynchronous in Lambda — the call
// returns while it's still Pending / InProgress, and invoking too early
// fails. Poll until it's ready, like the console's own spinner does.
async function waitUntilReady(fn, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { Configuration: c } = await lambda(fn.region).send(
      new GetFunctionCommand({ FunctionName: fn.name }),
    );
    if (c?.State === 'Failed' || c?.LastUpdateStatus === 'Failed') {
      throw new Error(
        c.StateReason ||
          c.LastUpdateStatusReason ||
          'The function failed to become ready.',
      );
    }
    if (c && c.State !== 'Pending' && c.LastUpdateStatus !== 'InProgress')
      return c;
    if (Date.now() > deadline)
      throw new Error('Timed out waiting for the function to become ready.');
    await sleep(500);
  }
}

/** The role ARN Floci gets; Floci accepts any role (real AWS would check it). */
export const flociRoleArn = (roleName) =>
  `arn:aws:iam::${FLOCI_ACCOUNT_ID}:role/${roleName.startsWith('service-role/') ? roleName : `service-role/${roleName}`}`;

export async function flociCreateFunction(fn) {
  const res = await lambda(fn.region).send(
    new CreateFunctionCommand({
      FunctionName: fn.name,
      Runtime: fn.runtime.value,
      Handler: fn.handler,
      Role: flociRoleArn(fn.roleName),
      Architectures: [fn.architecture],
      MemorySize: fn.memory,
      Timeout: fn.timeout,
      Code: { ZipFile: zipCode(fn.code) },
    }),
  );
  await waitUntilReady(fn);
  return { arn: res.FunctionArn };
}

export async function flociDeployCode(fn, code) {
  await lambda(fn.region).send(
    new UpdateFunctionCodeCommand({
      FunctionName: fn.name,
      ZipFile: zipCode(code),
    }),
  );
  await waitUntilReady(fn);
}

export async function flociUpdateConfiguration(fn, { memory, timeout }) {
  await lambda(fn.region).send(
    new UpdateFunctionConfigurationCommand({
      FunctionName: fn.name,
      MemorySize: memory,
      Timeout: timeout,
    }),
  );
  await waitUntilReady(fn);
}

const REPORT_FIELDS = {
  durationMs: /Duration: ([\d.]+) ms/,
  billedMs: /Billed Duration: ([\d.]+) ms/,
  memoryMb: /Memory Size: (\d+) MB/,
  maxMemoryUsedMb: /Max Memory Used: (\d+) MB/,
  initMs: /Init Duration: ([\d.]+) ms/,
};

// Invokes the deployed function for real and returns the same shape as
// runtime.js's browser invoke, so the console's "Execution results" render
// either one.
export async function flociInvoke(fn, event) {
  const started = performance.now();
  const res = await lambda(fn.region).send(
    new InvokeCommand({
      FunctionName: fn.name,
      Payload: strToU8(JSON.stringify(event)),
      LogType: 'Tail',
    }),
  );
  const elapsed = performance.now() - started;

  const text = res.Payload ? new TextDecoder().decode(res.Payload) : '';
  let response = text;
  try {
    response = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON — show it as-is.
  }

  const logText = res.LogResult ? decodeBase64(res.LogResult) : '';
  // Billed/Memory lines carry "Billed Duration", so match the plain
  // "Duration" on the REPORT line only after removing that.
  const report = logText.split('\n').find((l) => l.startsWith('REPORT')) || '';
  const field = (name, line = report) => {
    const m = line.match(REPORT_FIELDS[name]);
    return m ? Number(m[1]) : null;
  };
  const durationMs =
    field('durationMs', report.replace(/Billed Duration: [\d.]+ ms/, '')) ??
    elapsed;

  return {
    status: res.FunctionError ? 'Failed' : 'Succeeded',
    response,
    logs: logText.trimEnd(),
    requestId: res.$metadata?.requestId || '',
    durationMs,
    billedMs: field('billedMs') ?? Math.ceil(durationMs),
    initMs: field('initMs'),
    memoryMb: field('memoryMb') ?? fn.memory,
    maxMemoryUsedMb: field('maxMemoryUsedMb') ?? '—',
  };
}

function decodeBase64(b64) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// ---- S3 trigger ------------------------------------------------------------

export async function flociListBuckets(region) {
  const res = await s3(region).send(new ListBucketsCommand({}));
  return (res.Buckets || []).map((b) => b.Name).sort();
}

// What the console does behind "Add trigger → S3":
//   1. a resource-based policy statement letting S3 invoke the function
//      (scoped to this bucket and account), then
//   2. a notification configuration on the bucket pointing at the function —
//      merged with the bucket's existing ones, since Put replaces them all.
export async function flociAddS3Trigger(
  fn,
  { bucket, events, prefix, suffix },
) {
  await lambda(fn.region).send(
    new AddPermissionCommand({
      FunctionName: fn.name,
      StatementId: `s3-${bucket}-${Date.now()}`.slice(0, 100),
      Action: 'lambda:InvokeFunction',
      Principal: 's3.amazonaws.com',
      SourceArn: `arn:aws:s3:::${bucket}`,
      SourceAccount: FLOCI_ACCOUNT_ID,
    }),
  );

  const filterRules = [
    prefix && { Name: 'prefix', Value: prefix },
    suffix && { Name: 'suffix', Value: suffix },
  ].filter(Boolean);

  const id = `${fn.name}-${Date.now()}`;
  const current = await s3(fn.region).send(
    new GetBucketNotificationConfigurationCommand({ Bucket: bucket }),
  );
  await s3(fn.region).send(
    new PutBucketNotificationConfigurationCommand({
      Bucket: bucket,
      NotificationConfiguration: {
        TopicConfigurations: current.TopicConfigurations,
        QueueConfigurations: current.QueueConfigurations,
        EventBridgeConfiguration: current.EventBridgeConfiguration,
        LambdaFunctionConfigurations: [
          ...(current.LambdaFunctionConfigurations || []),
          {
            Id: id,
            LambdaFunctionArn: fn.arn,
            Events: events,
            ...(filterRules.length && {
              Filter: { Key: { FilterRules: filterRules } },
            }),
          },
        ],
      },
    }),
  );
  return { id };
}

// Removing an S3 trigger undoes both halves of Add trigger: the bucket's
// notification entry, and — once no trigger from that bucket is left — the
// policy statement that let S3 invoke the function.
export async function flociRemoveS3Trigger(fn, trigger) {
  const current = await s3(fn.region).send(
    new GetBucketNotificationConfigurationCommand({ Bucket: trigger.bucket }),
  );
  const lambdas = current.LambdaFunctionConfigurations || [];
  const isThis = (l) =>
    l.LambdaFunctionArn === fn.arn && (trigger.id ? l.Id === trigger.id : true);
  const remaining = lambdas.filter((l) => !isThis(l));
  await s3(fn.region).send(
    new PutBucketNotificationConfigurationCommand({
      Bucket: trigger.bucket,
      NotificationConfiguration: {
        TopicConfigurations: current.TopicConfigurations,
        QueueConfigurations: current.QueueConfigurations,
        EventBridgeConfiguration: current.EventBridgeConfiguration,
        LambdaFunctionConfigurations: remaining,
      },
    }),
  );

  if (remaining.some((l) => l.LambdaFunctionArn === fn.arn)) return;
  const sourceArn = `arn:aws:s3:::${trigger.bucket}`;
  for (const st of await flociGetPolicy(fn)) {
    if (st.sourceArn === sourceArn) {
      await lambda(fn.region)
        .send(
          new RemovePermissionCommand({
            FunctionName: fn.name,
            StatementId: st.sid,
          }),
        )
        .catch(() => undefined);
    }
  }
}

/** The function's resource-based policy, as the Permissions section lists it. */
export async function flociGetPolicy(fn) {
  try {
    const res = await lambda(fn.region).send(
      new GetPolicyCommand({ FunctionName: fn.name }),
    );
    const policy = JSON.parse(res.Policy || '{}');
    return (policy.Statement || []).map((st) => ({
      sid: st.Sid,
      principal:
        typeof st.Principal === 'string'
          ? st.Principal
          : st.Principal?.Service ||
            st.Principal?.AWS ||
            JSON.stringify(st.Principal),
      action: Array.isArray(st.Action) ? st.Action.join(', ') : st.Action,
      sourceArn:
        st.Condition?.ArnLike?.['AWS:SourceArn'] ||
        st.Condition?.ArnEquals?.['AWS:SourceArn'] ||
        '',
      sourceAccount: st.Condition?.StringEquals?.['AWS:SourceAccount'] || '',
    }));
  } catch (e) {
    // No policy yet (nothing has been allowed to invoke the function).
    if (
      e?.name === 'ResourceNotFoundException' ||
      e?.$metadata?.httpStatusCode === 404
    ) {
      return [];
    }
    throw e;
  }
}

export async function flociDeleteFunction(fn) {
  await lambda(fn.region).send(
    new DeleteFunctionCommand({ FunctionName: fn.name }),
  );
}

export async function flociUpdateEnvironment(fn, variables) {
  await lambda(fn.region).send(
    new UpdateFunctionConfigurationCommand({
      FunctionName: fn.name,
      Environment: { Variables: variables },
    }),
  );
  await waitUntilReady(fn);
}

// ---- Monitor -----------------------------------------------------------------

/** Recent log events from the function's CloudWatch Logs group, oldest first. */
export async function flociRecentLogs(fn, sinceMs = 60 * 60 * 1000) {
  try {
    const res = await logs(fn.region).send(
      new FilterLogEventsCommand({
        logGroupName: fn.logGroup,
        startTime: Date.now() - sinceMs,
        limit: 200,
      }),
    );
    return (res.events || []).map((e) => ({
      timestamp: e.timestamp,
      message: (e.message || '').trimEnd(),
      stream: e.logStreamName,
    }));
  } catch (e) {
    // The log group only exists after the first invocation.
    if (e?.name === 'ResourceNotFoundException') return [];
    throw e;
  }
}

// ---- reading back what exists ------------------------------------------------
// So the console can open on the real function list, and reopen a function
// after a page refresh — with its deployed code and its S3 triggers.

const roleNameFromArn = (arn = '') => arn.split(':role/')[1] || arn;

export async function flociListFunctions(region) {
  const res = await lambda(region).send(new ListFunctionsCommand({}));
  return (res.Functions || [])
    .map((c) => ({
      name: c.FunctionName,
      runtimeLabel:
        getRuntime(c.Runtime)?.label || c.Runtime || 'Container image',
      lastModified: c.LastModified,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function flociLoadFunction(region, name) {
  const res = await lambda(region).send(
    new GetFunctionCommand({ FunctionName: name }),
  );
  const c = res.Configuration;
  const fn = {
    name: c.FunctionName,
    arn: c.FunctionArn,
    region,
    runtime: getRuntime(c.Runtime) || { value: c.Runtime, label: c.Runtime },
    architecture: c.Architectures?.[0] || 'x86_64',
    handler: c.Handler || 'index.handler',
    roleName: roleNameFromArn(c.Role),
    roleArn: c.Role,
    logGroup: c.LoggingConfig?.LogGroup || `/aws/lambda/${c.FunctionName}`,
    memory: c.MemorySize || 128,
    timeout: c.Timeout || 3,
    environment: c.Environment?.Variables || {},
    ephemeralStorage: c.EphemeralStorage?.Size || 512,
    functionUrl: null,
    lastModified: c.LastModified || new Date().toISOString(),
    flociSynced: true,
  };
  const [code, triggers] = await Promise.all([
    downloadCode(res.Code?.Location),
    findS3Triggers(fn).catch(() => []),
  ]);
  return { ...fn, code, triggers };
}

// GetFunction returns a presigned link (served by Floci) to the deployed
// .zip; the console shows its index.mjs.
async function downloadCode(location) {
  if (!location) return DEFAULT_CODE;
  try {
    const res = await fetch(location);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const name = files['index.mjs']
      ? 'index.mjs'
      : Object.keys(files).find((f) => /\.m?js$/.test(f));
    return name ? strFromU8(files[name]) : DEFAULT_CODE;
  } catch {
    return `// Couldn't download this function's deployed code from Floci.\n${DEFAULT_CODE}`;
  }
}

const EVENT_LABELS = {
  's3:ObjectCreated:*': 'All object create events',
  's3:ObjectCreated:Put': 'PUT',
  's3:ObjectCreated:Post': 'POST',
  's3:ObjectCreated:Copy': 'COPY',
  's3:ObjectRemoved:*': 'All object delete events',
};

// S3 triggers live on the buckets (as notification configurations), not on
// the function, so find every bucket that points at this function.
async function findS3Triggers(fn) {
  const { Buckets = [] } = await s3(fn.region).send(new ListBucketsCommand({}));
  const perBucket = await Promise.all(
    Buckets.map(async ({ Name }) => {
      const conf = await s3(fn.region)
        .send(new GetBucketNotificationConfigurationCommand({ Bucket: Name }))
        .catch(() => ({}));
      return (conf.LambdaFunctionConfigurations || [])
        .filter((l) => l.LambdaFunctionArn === fn.arn)
        .map((l) => {
          const rules = l.Filter?.Key?.FilterRules || [];
          const rule = (n) =>
            rules.find((r) => r.Name?.toLowerCase() === n)?.Value || '';
          return {
            id: l.Id,
            bucket: Name,
            events: l.Events || [],
            eventLabel: EVENT_LABELS[l.Events?.[0]] || l.Events?.[0] || '',
            prefix: rule('prefix'),
            suffix: rule('suffix'),
          };
        });
    }),
  );
  return perBucket.flat();
}
