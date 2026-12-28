// Optional "real mode" for the EC2 guide. When the student connects Floci (a
// local AWS emulator, https://floci.io) on the guide page, "Launch instance"
// starts a real instance — a Docker container Floci runs, with its own
// instance metadata service and, when given an instance profile, real
// temporary credentials for that IAM role. Connect → Session Manager runs
// commands inside it (SSM Run Command).
//
// Without Floci the guide behaves exactly as before. The connection itself
// lives on the site's guide page; see ../../_shared/floci-bridge.js.

import {
  EC2Client,
  RunInstancesCommand,
  DescribeInstancesCommand,
  DescribeSecurityGroupsCommand,
  CreateSecurityGroupCommand,
  AuthorizeSecurityGroupIngressCommand,
  DescribeKeyPairsCommand,
  CreateKeyPairCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  RebootInstancesCommand,
  TerminateInstancesCommand,
  DescribeIamInstanceProfileAssociationsCommand,
  AssociateIamInstanceProfileCommand,
  ReplaceIamInstanceProfileAssociationCommand,
  DisassociateIamInstanceProfileCommand,
} from '@aws-sdk/client-ec2';
import {
  IAMClient,
  ListInstanceProfilesCommand,
  ListAttachedRolePoliciesCommand,
} from '@aws-sdk/client-iam';
import {
  SSMClient,
  SendCommandCommand,
  GetCommandInvocationCommand,
} from '@aws-sdk/client-ssm';
import { FLOCI_CREDENTIALS, FLOCI_ENDPOINT } from '../../_shared/floci-bridge';

export {
  subscribeToFlociStatus,
  reportActivity,
  reportFlociLost,
  isNetworkError,
  describeError,
} from '../../_shared/floci-bridge';

export const REGION = 'us-east-1';
const base = {
  region: REGION,
  endpoint: FLOCI_ENDPOINT,
  credentials: FLOCI_CREDENTIALS,
};
const ec2 = new EC2Client(base);
const iam = new IAMClient(base);
const ssm = new SSMClient(base);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The console's AMI tiles → Floci's catalog of real container images.
const FLOCI_AMIS = {
  'amazon-linux': 'ami-amazonlinux2023',
  ubuntu: 'ami-ubuntu2404-amd64',
  debian: 'ami-debian12',
  redhat: 'ami-rhel9',
  suse: 'ami-sles15sp6',
};
export const amiAvailableInFloci = (amiKey) => Boolean(FLOCI_AMIS[amiKey]);

const SSH_SOURCES = {
  'My IP': '127.0.0.1/32',
  'Anywhere (0.0.0.0/0)': '0.0.0.0/0',
  Custom: '0.0.0.0/0',
};

// User data travels base64-encoded, as UTF-8.
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
};

// ---- launch wizard --------------------------------------------------------------

export async function flociListInstanceProfiles() {
  const res = await iam.send(new ListInstanceProfilesCommand({}));
  return (res.InstanceProfiles || []).map((p) => ({
    name: p.InstanceProfileName,
    arn: p.Arn,
    roleName: p.Roles?.[0]?.RoleName,
  }));
}

export async function flociListKeyPairs() {
  const res = await ec2.send(new DescribeKeyPairsCommand({}));
  return (res.KeyPairs || []).map((k) => k.KeyName).sort();
}

/** Creates a key pair; the private key is returned once — download it now. */
export async function flociCreateKeyPair(name) {
  const res = await ec2.send(
    new CreateKeyPairCommand({
      KeyName: name,
      KeyType: 'rsa',
      KeyFormat: 'pem',
    }),
  );
  return { name: res.KeyName, material: res.KeyMaterial };
}

// "Create security group": the console names it launch-wizard-N, taking the
// next free number — so a second launch doesn't fail on a duplicate name.
async function createSecurityGroup(state) {
  const desired = state.securityGroupName || 'launch-wizard-1';
  for (let attempt = 0; attempt < 20; attempt++) {
    const name =
      attempt === 0
        ? desired
        : desired.replace(/-\d+$/, '') + `-${attempt + 1}`;
    try {
      const res = await ec2.send(
        new CreateSecurityGroupCommand({
          GroupName: name,
          Description:
            state.securityGroupDescription ||
            `${name} created by the EC2 console`,
        }),
      );
      if (state.allowSsh) {
        await ec2.send(
          new AuthorizeSecurityGroupIngressCommand({
            GroupId: res.GroupId,
            IpPermissions: [
              {
                IpProtocol: 'tcp',
                FromPort: 22,
                ToPort: 22,
                IpRanges: [
                  { CidrIp: SSH_SOURCES[state.sshSource] || '0.0.0.0/0' },
                ],
              },
            ],
          }),
        );
      }
      return res.GroupId;
    } catch (e) {
      if (e?.name !== 'InvalidGroup.Duplicate') throw e;
    }
  }
  throw new Error('Could not find a free security group name.');
}

export async function flociLaunch(state) {
  const imageId = FLOCI_AMIS[state.amiKey];
  if (!imageId) {
    throw new Error(
      'This AMI is not available in this guide. Choose Amazon Linux, Ubuntu, Debian, Red Hat or SUSE.',
    );
  }
  const count = Math.max(
    1,
    Math.min(3, parseInt(state.numberOfInstances, 10) || 1),
  );
  const groupId =
    state.securityGroupMode === 'create'
      ? await createSecurityGroup(state)
      : state.existingSecurityGroupId;

  const res = await ec2.send(
    new RunInstancesCommand({
      ImageId: imageId,
      InstanceType: state.instanceType,
      MinCount: count,
      MaxCount: count,
      ...(state.keyPairMode === 'existing' &&
        state.keyPair && { KeyName: state.keyPair }),
      ...(groupId && { SecurityGroupIds: [groupId] }),
      ...(state.iamRole &&
        state.iamRole !== 'None' && {
          IamInstanceProfile: { Name: state.iamRole },
        }),
      ...(state.userData.trim() && { UserData: toBase64(state.userData) }),
      MetadataOptions: {
        HttpEndpoint: 'enabled',
        HttpTokens:
          state.metadataVersion === 'v1-and-v2' ? 'optional' : 'required',
      },
      ...(state.name && {
        TagSpecifications: [
          {
            ResourceType: 'instance',
            Tags: [{ Key: 'Name', Value: state.name }],
          },
        ],
      }),
    }),
  );
  return {
    instanceIds: (res.Instances || []).map((i) => i.InstanceId),
    requestId: res.$metadata?.requestId || '',
  };
}

// ---- instances --------------------------------------------------------------------

const nameOf = (i) => i.Tags?.find((t) => t.Key === 'Name')?.Value || '';
const profileName = (arn) => (arn ? arn.split('/').pop() : '');

const toInstance = (i) => ({
  id: i.InstanceId,
  name: nameOf(i),
  state: i.State?.Name || 'pending',
  type: i.InstanceType,
  imageId: i.ImageId,
  az: i.Placement?.AvailabilityZone || `${REGION}a`,
  privateIp: i.PrivateIpAddress || '-',
  publicIp: i.PublicIpAddress || '-',
  keyName: i.KeyName || '-',
  launchedAt: i.LaunchTime ? new Date(i.LaunchTime).toISOString() : null,
  iamProfile: profileName(i.IamInstanceProfile?.Arn),
  iamProfileArn: i.IamInstanceProfile?.Arn || '',
  securityGroups: (i.SecurityGroups || []).map((g) => ({
    id: g.GroupId,
    name: g.GroupName,
  })),
  imdsTokens: i.MetadataOptions?.HttpTokens || 'optional',
});

export async function flociListInstances() {
  const res = await ec2.send(new DescribeInstancesCommand({}));
  return (res.Reservations || [])
    .flatMap((r) => r.Instances || [])
    .map(toInstance)
    .sort((a, b) => (b.launchedAt || '').localeCompare(a.launchedAt || ''));
}

/** One instance, with its security groups' inbound rules (Security tab). */
export async function flociLoadInstance(id) {
  const res = await ec2.send(
    new DescribeInstancesCommand({ InstanceIds: [id] }),
  );
  const raw = res.Reservations?.[0]?.Instances?.[0];
  if (!raw) throw new Error(`Instance ${id} was not found.`);
  const instance = toInstance(raw);
  const groupIds = instance.securityGroups.map((g) => g.id);
  if (groupIds.length) {
    const sgs = await ec2
      .send(new DescribeSecurityGroupsCommand({ GroupIds: groupIds }))
      .catch(() => ({ SecurityGroups: [] }));
    instance.inboundRules = (sgs.SecurityGroups || []).flatMap((g) =>
      (g.IpPermissions || []).flatMap((p) =>
        (p.IpRanges?.length ? p.IpRanges : [{ CidrIp: '-' }]).map((r) => ({
          group: g.GroupName,
          protocol:
            p.IpProtocol === '-1' ? 'All' : (p.IpProtocol || '').toUpperCase(),
          ports:
            p.FromPort === undefined
              ? 'All'
              : p.FromPort === p.ToPort
                ? String(p.FromPort)
                : `${p.FromPort} - ${p.ToPort}`,
          source: r.CidrIp,
        })),
      ),
    );
  } else {
    instance.inboundRules = [];
  }
  return instance;
}

const STATE_COMMANDS = {
  start: StartInstancesCommand,
  stop: StopInstancesCommand,
  reboot: RebootInstancesCommand,
  terminate: TerminateInstancesCommand,
};

export async function flociSetInstanceState(id, action) {
  const Command = STATE_COMMANDS[action];
  await ec2.send(new Command({ InstanceIds: [id] }));
}

/** Actions → Security → Modify IAM role. null removes the role. */
export async function flociModifyIamRole(id, profile) {
  const { IamInstanceProfileAssociations: assocs = [] } = await ec2.send(
    new DescribeIamInstanceProfileAssociationsCommand({
      Filters: [{ Name: 'instance-id', Values: [id] }],
    }),
  );
  const current = assocs.find(
    (a) => a.State === 'associated' || a.State === 'associating',
  );
  if (!profile) {
    if (current) {
      await ec2.send(
        new DisassociateIamInstanceProfileCommand({
          AssociationId: current.AssociationId,
        }),
      );
    }
    return;
  }
  if (current) {
    await ec2.send(
      new ReplaceIamInstanceProfileAssociationCommand({
        AssociationId: current.AssociationId,
        IamInstanceProfile: { Name: profile },
      }),
    );
  } else {
    await ec2.send(
      new AssociateIamInstanceProfileCommand({
        InstanceId: id,
        IamInstanceProfile: { Name: profile },
      }),
    );
  }
}

// ---- Connect → Session Manager ----------------------------------------------------

const SSM_CORE = 'AmazonSSMManagedInstanceCore';

/**
 * Whether Session Manager can reach the instance. Like on AWS, the instance
 * needs an IAM role that lets the SSM Agent register:
 * AmazonSSMManagedInstanceCore. Floci itself doesn't need it — the guide
 * checks so it teaches the same rule AWS enforces.
 */
export async function flociSessionManagerStatus(instance) {
  if (instance.state !== 'running') return { ok: false, reason: 'not-running' };
  if (!instance.iamProfile) return { ok: false, reason: 'no-role' };
  const profiles = await flociListInstanceProfiles();
  const roleName = profiles.find(
    (p) => p.name === instance.iamProfile,
  )?.roleName;
  if (!roleName) return { ok: false, reason: 'no-role' };
  const { AttachedPolicies = [] } = await iam.send(
    new ListAttachedRolePoliciesCommand({ RoleName: roleName }),
  );
  if (!AttachedPolicies.some((p) => p.PolicyName === SSM_CORE)) {
    return { ok: false, reason: 'no-ssm-policy', roleName };
  }
  return { ok: true, roleName };
}

/**
 * Runs one shell command in the instance (SSM Run Command,
 * AWS-RunShellScript) and waits for its output.
 */
export async function flociRunCommand(
  instanceId,
  command,
  timeoutMs = 15 * 60_000,
) {
  const { Command } = await ssm.send(
    new SendCommandCommand({
      DocumentName: 'AWS-RunShellScript',
      InstanceIds: [instanceId],
      Parameters: { commands: [command] },
      Comment: 'Session Manager (FlipTheScript Labs)',
      // A real Session Manager shell has no per-command limit; installs
      // (dnf, pip) can take minutes, so allow up to 15.
      TimeoutSeconds: 900,
    }),
  );
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    await sleep(700);
    let inv;
    try {
      inv = await ssm.send(
        new GetCommandInvocationCommand({
          CommandId: Command.CommandId,
          InstanceId: instanceId,
        }),
      );
    } catch (e) {
      // The invocation can take a moment to be registered.
      if (e?.name === 'InvocationDoesNotExist' && Date.now() < deadline)
        continue;
      throw e;
    }
    if (!['Pending', 'InProgress', 'Delayed'].includes(inv.Status)) {
      return {
        status: inv.Status,
        code: inv.ResponseCode,
        stdout: inv.StandardOutputContent || '',
        stderr: inv.StandardErrorContent || '',
      };
    }
    if (Date.now() > deadline) {
      return {
        status: 'TimedOut',
        code: -1,
        stdout: '',
        stderr: 'The command is still running.',
      };
    }
  }
}
