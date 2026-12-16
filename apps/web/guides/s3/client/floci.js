// Optional "real mode" for the S3 guide: when the student connects Floci (a
// local AWS emulator, https://floci.io) on the guide page, every bucket and file
// they create in this mock console is ALSO created for real in Floci, through
// the real AWS SDK. The mock stays the source of truth for the UI — without
// Floci the guide behaves exactly as before.
//
// The connection itself (status, Connect button, setup steps, "check it
// yourself" commands) lives on the site's guide page, outside this iframe, so
// the console stays exactly like the real AWS one. The page tells us whether
// real mode is on, and we report back what we created — see
// apps/web/src/lib/floci.ts for the message protocol.

import {
  S3Client,
  CreateBucketCommand,
  PutPublicAccessBlockCommand,
  PutBucketVersioningCommand,
  PutBucketTaggingCommand,
  PutBucketEncryptionCommand,
  PutObjectCommand,
  ListBucketsCommand,
  GetBucketLocationCommand,
  GetBucketVersioningCommand,
  GetBucketEncryptionCommand,
  ListObjectsV2Command,
  ListObjectVersionsCommand,
  DeleteObjectsCommand,
  DeleteBucketCommand,
  GetObjectCommand,
  GetBucketTaggingCommand,
  GetPublicAccessBlockCommand,
  GetBucketNotificationConfigurationCommand,
} from '@aws-sdk/client-s3';
import { formatBytes } from './mockUpload';

import {
  FLOCI_ENDPOINT,
  FLOCI_CREDENTIALS,
  describeError,
} from '../../_shared/floci-bridge';

export {
  subscribeToFlociStatus,
  reportToSite,
  isNetworkError,
  describeError,
} from '../../_shared/floci-bridge';

// ---- real S3 calls -------------------------------------------------------

const clients = new Map();

function s3For(region) {
  if (!clients.has(region)) {
    clients.set(
      region,
      new S3Client({
        region,
        endpoint: FLOCI_ENDPOINT,
        // Path-style (localhost:4566/<bucket>) — virtual-hosted style would
        // need <bucket>.localhost DNS names.
        forcePathStyle: true,
        // Floci's dummy credentials; nothing here can reach a real AWS account.
        credentials: FLOCI_CREDENTIALS,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      }),
    );
  }
  return clients.get(region);
}

// The console's "ACLs enabled" choice defaults to "Bucket owner preferred".
const OBJECT_OWNERSHIP = {
  'bucket-owner-enforced': 'BucketOwnerEnforced',
  'acls-enabled': 'BucketOwnerPreferred',
};

// Creates the bucket for real, then applies each setting from the form the
// same way the real console does (one API call per setting). CreateBucket
// failures are real AWS errors and are thrown so the UI shows them; failures
// in the follow-up settings calls are collected as warnings instead, so one
// setting Floci doesn't support doesn't undo the whole guide step.
export async function flociCreateBucket(form) {
  const s3 = s3For(form.region);
  const Bucket = form.name;

  await s3.send(
    new CreateBucketCommand({
      Bucket,
      // us-east-1 is the one Region where LocationConstraint must be omitted.
      ...(form.region !== 'us-east-1' && {
        CreateBucketConfiguration: { LocationConstraint: form.region },
      }),
      ...(form.objectLockEnabled && { ObjectLockEnabledForBucket: true }),
      ObjectOwnership: OBJECT_OWNERSHIP[form.objectOwnership],
    }),
  );

  const warnings = [];
  const step = async (label, command) => {
    try {
      await s3.send(command);
    } catch (e) {
      warnings.push(`${label}: ${describeError(e)}`);
    }
  };

  const bpa = form.blockPublicAccess;
  await step(
    'PutPublicAccessBlock',
    new PutPublicAccessBlockCommand({
      Bucket,
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: bpa.blockNewAcls,
        IgnorePublicAcls: bpa.blockAnyAcls,
        BlockPublicPolicy: bpa.blockNewPolicies,
        RestrictPublicBuckets: bpa.blockAnyPolicies,
      },
    }),
  );

  if (form.versioning === 'enable') {
    await step(
      'PutBucketVersioning',
      new PutBucketVersioningCommand({
        Bucket,
        VersioningConfiguration: { Status: 'Enabled' },
      }),
    );
  }

  const tags = form.tags.filter((t) => t.key.trim());
  if (tags.length) {
    await step(
      'PutBucketTagging',
      new PutBucketTaggingCommand({
        Bucket,
        Tagging: {
          TagSet: tags.map((t) => ({ Key: t.key.trim(), Value: t.value })),
        },
      }),
    );
  }

  const kms = form.encryptionType === 'SSE-KMS';
  await step(
    'PutBucketEncryption',
    new PutBucketEncryptionCommand({
      Bucket,
      ServerSideEncryptionConfiguration: {
        Rules: [
          {
            ApplyServerSideEncryptionByDefault: {
              SSEAlgorithm: kms ? 'aws:kms' : 'AES256',
              // The AWS managed key (aws/s3) is the default when no key ID is
              // given; the guide's other key is illustrative and doesn't exist.
              ...(kms &&
                form.kmsKey !== 'aws/s3' && { KMSMasterKeyID: form.kmsKey }),
            },
            ...(kms && { BucketKeyEnabled: form.bucketKeyEnabled }),
          },
        ],
      },
    }),
  );

  return { warnings };
}

export async function flociPutObject({
  bucketName,
  region,
  key,
  file,
  storageClass,
}) {
  const res = await s3For(region).send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      // Raw bytes rather than the File itself: every SDK HTTP handler
      // accepts these, and guide uploads are small.
      Body: new Uint8Array(await file.arrayBuffer()),
      ContentType: file.type || undefined,
      StorageClass: storageClass,
    }),
  );
  return {
    etag: res.ETag ? res.ETag.replace(/"/g, '') : undefined,
    versionId: res.VersionId,
  };
}

// ---- reading back what exists ------------------------------------------------
// So the console can open on the real bucket list, and reopen a bucket after
// a page refresh — including buckets made from the CLI.

export async function flociListBuckets() {
  const res = await s3For('us-east-1').send(new ListBucketsCommand({}));
  return Promise.all(
    (res.Buckets || []).map(async (b) => ({
      name: b.Name,
      region: b.BucketRegion || (await bucketRegion(b.Name)),
      createdAt: b.CreationDate ? new Date(b.CreationDate).toISOString() : null,
    })),
  );
}

async function bucketRegion(Bucket) {
  try {
    const res = await s3For('us-east-1').send(
      new GetBucketLocationCommand({ Bucket }),
    );
    // us-east-1 is reported as an empty LocationConstraint.
    return res.LocationConstraint || 'us-east-1';
  } catch {
    return 'us-east-1';
  }
}

// The bucket's settings shown in "Bucket overview", plus its objects.
// Every key in a bucket (ListObjectsV2 returns at most 1,000 per call).
async function listAllObjects(s3, Bucket) {
  const all = [];
  let ContinuationToken;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({ Bucket, ContinuationToken }),
    );
    all.push(...(res.Contents || []));
    ContinuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (ContinuationToken);
  return all;
}

const toObject = (bucketName) => (o) => ({
  key: o.Key,
  bytes: o.Size || 0,
  sizeLabel: formatBytes(o.Size || 0),
  storageClass: o.StorageClass || 'STANDARD',
  etag: (o.ETag || '').replace(/"/g, ''),
  s3Uri: `s3://${bucketName}/${o.Key}`,
  uploadedAt: o.LastModified
    ? new Date(o.LastModified).toISOString()
    : new Date().toISOString(),
});

// The bucket page: overview settings, Properties / Permissions details, and
// every object (the console groups keys into folders by "/").
export async function flociLoadBucket({ name, region, createdAt }) {
  const s3 = s3For(region);
  const [
    versioning,
    encryption,
    objects,
    tagging,
    publicAccess,
    notifications,
  ] = await Promise.all([
    s3.send(new GetBucketVersioningCommand({ Bucket: name })).catch(() => ({})),
    s3.send(new GetBucketEncryptionCommand({ Bucket: name })).catch(() => null),
    listAllObjects(s3, name),
    s3.send(new GetBucketTaggingCommand({ Bucket: name })).catch(() => null),
    s3
      .send(new GetPublicAccessBlockCommand({ Bucket: name }))
      .catch(() => null),
    s3
      .send(new GetBucketNotificationConfigurationCommand({ Bucket: name }))
      .catch(() => null),
  ]);
  const algorithm =
    encryption?.ServerSideEncryptionConfiguration?.Rules?.[0]
      ?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm;
  const bpa = publicAccess?.PublicAccessBlockConfiguration || {};

  return {
    bucket: {
      name,
      region,
      createdAt,
      versioning: versioning.Status === 'Enabled' ? 'enable' : 'disable',
      encryptionType:
        algorithm && algorithm.startsWith('aws:kms') ? 'SSE-KMS' : 'SSE-S3',
      tags: (tagging?.TagSet || []).map((t) => ({
        key: t.Key,
        value: t.Value,
      })),
      blockPublicAccess: {
        blockNewAcls: Boolean(bpa.BlockPublicAcls),
        blockAnyAcls: Boolean(bpa.IgnorePublicAcls),
        blockNewPolicies: Boolean(bpa.BlockPublicPolicy),
        blockAnyPolicies: Boolean(bpa.RestrictPublicBuckets),
      },
      notifications: notificationRows(notifications),
      flociSynced: true,
    },
    objects: objects.map(toObject(name)),
  };
}

// Event notifications as the Properties tab lists them.
function notificationRows(conf) {
  if (!conf) return [];
  const rows = [];
  const filters = (n) =>
    (n.Filter?.Key?.FilterRules || [])
      .map((r) => `${r.Name?.toLowerCase()}: ${r.Value}`)
      .join(', ');
  for (const n of conf.LambdaFunctionConfigurations || []) {
    rows.push({
      id: n.Id,
      events: n.Events || [],
      filters: filters(n),
      type: 'Lambda function',
      destination: n.LambdaFunctionArn,
    });
  }
  for (const n of conf.QueueConfigurations || []) {
    rows.push({
      id: n.Id,
      events: n.Events || [],
      filters: filters(n),
      type: 'SQS queue',
      destination: n.QueueArn,
    });
  }
  for (const n of conf.TopicConfigurations || []) {
    rows.push({
      id: n.Id,
      events: n.Events || [],
      filters: filters(n),
      type: 'SNS topic',
      destination: n.TopicArn,
    });
  }
  return rows;
}

// ---- deleting, folders, reading objects ----------------------------------------

// DeleteObjects takes up to 1,000 keys per call.
async function deleteKeys(s3, Bucket, objects) {
  for (let i = 0; i < objects.length; i += 1000) {
    await s3.send(
      new DeleteObjectsCommand({
        Bucket,
        Delete: { Objects: objects.slice(i, i + 1000), Quiet: true },
      }),
    );
  }
}

/** Deletes objects; a key ending in "/" is a folder: everything under it goes. */
export async function flociDeleteObjects({ name, region }, keys) {
  const s3 = s3For(region);
  const all = (await listAllObjects(s3, name)).map((o) => o.Key);
  const doomed = all.filter((k) =>
    keys.some((key) => (key.endsWith('/') ? k.startsWith(key) : k === key)),
  );
  await deleteKeys(
    s3,
    name,
    doomed.map((Key) => ({ Key })),
  );
  return doomed.length;
}

/** "Empty": every object — and, with versioning, every version and delete marker. */
export async function flociEmptyBucket({ name, region }) {
  const s3 = s3For(region);
  let objects;
  try {
    objects = [];
    let KeyMarker;
    let VersionIdMarker;
    do {
      const res = await s3.send(
        new ListObjectVersionsCommand({
          Bucket: name,
          KeyMarker,
          VersionIdMarker,
        }),
      );
      for (const v of [...(res.Versions || []), ...(res.DeleteMarkers || [])]) {
        objects.push({ Key: v.Key, VersionId: v.VersionId });
      }
      KeyMarker = res.IsTruncated ? res.NextKeyMarker : undefined;
      VersionIdMarker = res.IsTruncated ? res.NextVersionIdMarker : undefined;
    } while (KeyMarker);
  } catch {
    // No version listing — fall back to the current objects.
    objects = (await listAllObjects(s3, name)).map((o) => ({ Key: o.Key }));
  }
  await deleteKeys(s3, name, objects);
}

export async function flociDeleteBucket({ name, region }) {
  await s3For(region).send(new DeleteBucketCommand({ Bucket: name }));
}

/** A folder is a zero-byte object whose key ends in "/". */
export async function flociCreateFolder({ name, region }, key) {
  await s3For(region).send(
    new PutObjectCommand({ Bucket: name, Key: key, Body: new Uint8Array(0) }),
  );
}

/** The object's content, for Open and Download. */
export async function flociGetObjectBlob({ name, region }, key) {
  const res = await s3For(region).send(
    new GetObjectCommand({ Bucket: name, Key: key }),
  );
  const bytes = await res.Body.transformToByteArray();
  return new Blob([bytes], {
    type: res.ContentType || 'application/octet-stream',
  });
}
