// Site-side support for "real mode" in the AWS guides: the student runs Floci
// (a local AWS emulator, https://floci.io) on their own machine, and the
// embedded guide mirrors what they create in its mock console into Floci.
//
// The site owns the connection — status, the Connect button, setup steps and
// "check it yourself" commands all live on the guide page, outside the iframe —
// so the embedded AWS console stays exactly like the real one. The guide only
// makes the real S3/IAM/... calls, and reports what it created back to the
// page through postMessage (protocol below).
//
// Browser rules this works within:
//   * http://localhost is treated as a secure context, so an HTTPS page may
//     call it without mixed-content blocking.
//   * Chrome/Edge 142+ show a one-time "Local Network Access" prompt before a
//     public site can reach localhost, so we never touch localhost until the
//     student clicks Connect (and remember the opt-in afterwards). The guide
//     iframe additionally needs allow="local-network-access" (guide-embed.tsx).
//   * Floci answers CORS itself, but only for origins listed in
//     EXTRA_CORS_ALLOWED_ORIGINS — the start command below includes this
//     site's origin automatically.

export const FLOCI_ENDPOINT = 'http://localhost:4566';
const HEALTH_URL = `${FLOCI_ENDPOINT}/_floci/health`;
const OPT_IN_KEY = 'fts-labs:floci-opt-in';
const TOOL_KEY = 'fts-labs:floci-cli-tool';
const ACTIVITY_KEY = 'fts-labs:floci-activities:';

export type FlociStatus =
  | 'idle' // not opted in — localhost untouched
  | 'checking'
  | 'connected' // up and allows this origin
  | 'cors' // up, but EXTRA_CORS_ALLOWED_ORIGINS doesn't include this site
  | 'blocked' // browser's local-network permission denied
  | 'off'; // nothing answering on :4566

// ---- page <-> guide messages ----------------------------------------------

/** Page → guide: whether real mode is on. */
export interface FlociStatusMessage {
  source: 'fts-site';
  type: 'floci-status';
  connected: boolean;
}

/** Guide → page. */
export type GuideMessage = { source: 'fts-guide' } & (
  | { type: 'guide-ready' }
  | { type: 'floci-lost' } // a real call failed at the network level
  | {
      type: 'floci-activity';
      activity:
        | {
            kind: 'bucket-created';
            bucket: string;
            region: string;
            warnings: string[];
          }
        | {
            kind: 'object-uploaded';
            bucket: string;
            region: string;
            key: string;
            contentType: string;
          }
        | { kind: 'function-created'; name: string; region: string }
        | {
            kind: 'trigger-added';
            functionName: string;
            bucket: string;
            region: string;
            logGroup: string;
            prefix: string;
            suffix: string;
          }
        | { kind: 'role-created'; name: string }
        | { kind: 'inline-policy-saved'; role: string; name: string }
        | {
            kind: 'instance-launched';
            instanceIds: string[];
            name: string;
            role: string;
          };
    }
);

export type FlociActivity = Extract<
  GuideMessage,
  { type: 'floci-activity' }
>['activity'];

export function isGuideMessage(data: unknown): data is GuideMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { source?: unknown }).source === 'fts-guide'
  );
}

// ---- health check --------------------------------------------------------

export async function checkFloci(): Promise<
  Exclude<FlociStatus, 'idle' | 'checking'>
> {
  try {
    const res = await fetch(HEALTH_URL, { cache: 'no-store' });
    if (res.ok) return 'connected';
  } catch {
    // Network error, CORS rejection or permission denial — told apart below.
  }

  if (await loopbackPermissionDenied()) return 'blocked';

  // An opaque (no-cors) request succeeds whenever *something* answers, even
  // without CORS headers for us: running, but not configured for this site.
  try {
    await fetch(HEALTH_URL, { mode: 'no-cors', cache: 'no-store' });
    return 'cors';
  } catch {
    return 'off';
  }
}

async function loopbackPermissionDenied(): Promise<boolean> {
  if (!navigator.permissions?.query) return false;
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      const status = await navigator.permissions.query({
        name: name as PermissionName,
      });
      return status.state === 'denied';
    } catch {
      // Unknown permission name in this browser — try the next one.
    }
  }
  return false;
}

// ---- remembered choices ----------------------------------------------------

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (privacy mode) — just don't remember.
  }
}

export const hasOptedIn = () => readStorage(OPT_IN_KEY) === '1';
export const setOptedIn = (value: boolean) =>
  writeStorage(OPT_IN_KEY, value ? '1' : null);

export type CliTool = 'aws' | 'docker';
// Docker by default: anyone running Floci has Docker, but not necessarily
// the AWS CLI.
export const readCliTool = (): CliTool =>
  readStorage(TOOL_KEY) === 'aws' ? 'aws' : 'docker';
export const saveCliTool = (tool: CliTool) => writeStorage(TOOL_KEY, tool);

// ---- commands shown to the student ----------------------------------------

/**
 * Starts Floci for this site, bound to 127.0.0.1 only. One command for every
 * guide, since cross-guide scenarios (S3 → Lambda) need the same Floci. The Docker
 * socket lets Floci run Lambda functions as real containers; it runs as root
 * so it can use that socket (EC2 instances are containers too). The image
 * keeps everything in memory by default,
 * so "hybrid" storage on a named volume makes resources survive restarts.
 */
export function flociStartCommand(origin: string): string {
  return [
    'docker run --rm -p 127.0.0.1:4566:4566',
    '-v /var/run/docker.sock:/var/run/docker.sock --user root',
    '-v floci-data:/app/data -e FLOCI_STORAGE_MODE=hybrid -e FLOCI_STORAGE_PERSISTENT_PATH=/app/data',
    `-e EXTRA_CORS_ALLOWED_ORIGINS=${origin}`,
    '-e EXTRA_CORS_EXPOSE_HEADERS=ETag,x-amz-version-id,x-amz-request-id',
    '-e FLOCI_SECURITY_CORS_ALLOW_PRIVATE_NETWORK=true',
    // IAM is enforced as in AWS: a role's policies decide what an EC2
    // instance may do. The site and the guides sign with Floci's "test" key,
    // which is always allowed, so this only constrains what the labs build.
    '-e FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true',
    'floci/floci:latest',
  ].join(' ');
}

export const AWS_PROFILE_SETUP = 'aws configure --profile floci';

/**
 * An AWS CLI command against Floci, either with an installed AWS CLI (using a
 * dedicated "floci" profile, so the student's real AWS config is untouched)
 * or through the official AWS CLI Docker image (nothing to install). The
 * Docker form mounts the current folder so downloads land on the host;
 * "${PWD}" expands the same way in bash, zsh and PowerShell.
 */
export function awsCommand(tool: CliTool, args: string): string {
  if (tool === 'docker') {
    return [
      'docker run --rm --network host',
      '-v "${PWD}:/aws"',
      '-e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test -e AWS_DEFAULT_REGION=us-east-1',
      `amazon/aws-cli --endpoint-url ${FLOCI_ENDPOINT} ${args}`,
    ].join(' ');
  }
  return `aws --profile floci --endpoint-url ${FLOCI_ENDPOINT} ${args}`;
}

const TEXT_TYPES = /^(text\/|application\/(json|xml|yaml|x-yaml|javascript))/;

/**
 * One step the student can run to see an activity for themselves: either an
 * AWS CLI call (rendered for the chosen tool) or a plain shell command.
 */
export type VerifyStep = { aws: string } | { shell: string };

/** A file name and content that read the same in bash, zsh and PowerShell. */
const TEST_FILE = 'hello-floci.txt';

export function verifySteps(activity: FlociActivity): VerifyStep[] {
  switch (activity.kind) {
    case 'bucket-created':
      return [
        { aws: 's3 ls' },
        { aws: `s3 ls s3://${activity.bucket}/ --recursive` },
      ];

    case 'object-uploaded': {
      const uri = `s3://${activity.bucket}/${activity.key}`;
      const fileName = activity.key.split('/').pop() || activity.key;
      return [
        { aws: `s3 ls s3://${activity.bucket}/ --recursive` },
        // Text prints straight to the terminal; anything else (a PDF, an
        // image) would fill it with binary garbage, so download it instead.
        TEXT_TYPES.test(activity.contentType)
          ? { aws: `s3 cp "${uri}" -` }
          : { aws: `s3 cp "${uri}" "./${fileName}"` },
      ];
    }

    case 'function-created':
      return [
        {
          aws: `lambda get-function --function-name ${activity.name} --query Configuration.State`,
        },
        { aws: `lambda invoke --function-name ${activity.name} response.json` },
      ];

    case 'trigger-added': {
      // The key must match the trigger's prefix/suffix filters to fire it.
      const key = `${activity.prefix}${activity.suffix ? `hello-floci${activity.suffix}` : TEST_FILE}`;
      return [
        { shell: `echo hello > ${TEST_FILE}` },
        { aws: `s3 cp ${TEST_FILE} "s3://${activity.bucket}/${key}"` },
        { aws: `logs tail ${activity.logGroup} --since 10m` },
      ];
    }

    case 'role-created':
      return [
        {
          aws: `iam get-role --role-name ${activity.name} --query Role.AssumeRolePolicyDocument`,
        },
        { aws: `iam list-attached-role-policies --role-name ${activity.name}` },
      ];

    case 'inline-policy-saved':
      return [
        {
          aws: `iam get-role-policy --role-name ${activity.role} --policy-name ${activity.name}`,
        },
      ];

    case 'instance-launched': {
      const ids = activity.instanceIds.join(' ');
      return [
        {
          aws: `ec2 describe-instances --instance-ids ${ids} --query "Reservations[].Instances[].[InstanceId,State.Name,IamInstanceProfile.Arn]"`,
        },
        // Each instance is a real container on the student's Docker.
        { shell: 'docker ps' },
      ];
    }
  }
}

// The "really created" log on each guide page survives a refresh, for this
// browser session.
export function loadActivities(guideSrc: string): FlociActivity[] {
  try {
    const raw = window.sessionStorage.getItem(ACTIVITY_KEY + guideSrc);
    return raw ? (JSON.parse(raw) as FlociActivity[]) : [];
  } catch {
    return [];
  }
}

export function saveActivities(guideSrc: string, activities: FlociActivity[]) {
  try {
    window.sessionStorage.setItem(
      ACTIVITY_KEY + guideSrc,
      JSON.stringify(activities),
    );
  } catch {
    // Storage unavailable — the log just won't survive a refresh.
  }
}
