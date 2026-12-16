// Real mode for the IAM guide's Roles pages: every call here goes to Floci
// (the local AWS emulator) through the AWS SDK, the same calls the real IAM
// console makes. The Users wizard stays a simulation — only Roles are real.
import {
  IAMClient,
  paginateListRoles,
  paginateListPolicies,
  GetRoleCommand,
  CreateRoleCommand,
  DeleteRoleCommand,
  AttachRolePolicyCommand,
  DetachRolePolicyCommand,
  ListAttachedRolePoliciesCommand,
  ListRolePoliciesCommand,
  GetRolePolicyCommand,
  PutRolePolicyCommand,
  DeleteRolePolicyCommand,
  CreateInstanceProfileCommand,
  AddRoleToInstanceProfileCommand,
  ListInstanceProfilesForRoleCommand,
  RemoveRoleFromInstanceProfileCommand,
  DeleteInstanceProfileCommand,
} from '@aws-sdk/client-iam';
import { FLOCI_CREDENTIALS, FLOCI_ENDPOINT } from '../../_shared/floci-bridge';
import { trustPolicyFor, trustedEntitiesOf } from './roles';

export {
  subscribeToFlociStatus,
  reportActivity,
  reportFlociLost,
  isNetworkError,
  describeError,
} from '../../_shared/floci-bridge';

// IAM is global; its endpoint still signs as us-east-1.
const iam = new IAMClient({
  region: 'us-east-1',
  endpoint: FLOCI_ENDPOINT,
  credentials: FLOCI_CREDENTIALS,
});

// IAM hands policy documents back URL-encoded.
export function decodeDocument(doc) {
  if (!doc) return null;
  if (typeof doc === 'object') return doc;
  for (const text of [doc, safeDecode(doc)]) {
    try {
      return JSON.parse(text);
    } catch {
      // try the next form
    }
  }
  return null;
}
const safeDecode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const POLICY_TYPE = (arn) =>
  arn.startsWith('arn:aws:iam::aws:policy/')
    ? 'AWS managed'
    : 'Customer managed';

// ---- roles ---------------------------------------------------------------------------

export async function flociListRoles() {
  const roles = [];
  for await (const page of paginateListRoles({ client: iam }, {})) {
    for (const r of page.Roles || []) {
      const trust = decodeDocument(r.AssumeRolePolicyDocument);
      roles.push({
        name: r.RoleName,
        arn: r.Arn,
        path: r.Path,
        createdAt: r.CreateDate ? new Date(r.CreateDate).toISOString() : null,
        description: r.Description || '',
        trustedEntities: trustedEntitiesOf(trust),
      });
    }
  }
  return roles.sort((a, b) => a.name.localeCompare(b.name));
}

export async function flociLoadRole(name) {
  const [{ Role: r }, attached, inlineNames, profiles] = await Promise.all([
    iam.send(new GetRoleCommand({ RoleName: name })),
    iam.send(new ListAttachedRolePoliciesCommand({ RoleName: name })),
    iam.send(new ListRolePoliciesCommand({ RoleName: name })),
    iam.send(new ListInstanceProfilesForRoleCommand({ RoleName: name })),
  ]);
  const inline = await Promise.all(
    (inlineNames.PolicyNames || []).map(async (policyName) => {
      const res = await iam.send(
        new GetRolePolicyCommand({ RoleName: name, PolicyName: policyName }),
      );
      return { name: policyName, document: decodeDocument(res.PolicyDocument) };
    }),
  );
  const trustPolicy = decodeDocument(r.AssumeRolePolicyDocument);
  return {
    name: r.RoleName,
    arn: r.Arn,
    roleId: r.RoleId,
    path: r.Path,
    description: r.Description || '',
    createdAt: r.CreateDate ? new Date(r.CreateDate).toISOString() : null,
    maxSessionDuration: r.MaxSessionDuration || 3600,
    trustPolicy,
    trustedEntities: trustedEntitiesOf(trustPolicy),
    managed: (attached.AttachedPolicies || []).map((p) => ({
      name: p.PolicyName,
      arn: p.PolicyArn,
      type: POLICY_TYPE(p.PolicyArn),
    })),
    inline,
    instanceProfiles: (profiles.InstanceProfiles || []).map((p) => ({
      name: p.InstanceProfileName,
      arn: p.Arn,
    })),
  };
}

// "Create role": the role with its trust policy, the chosen permissions —
// and, for EC2, an instance profile of the same name holding the role, which
// is what the EC2 console's "IAM instance profile" list actually shows.
export async function flociCreateRole({
  name,
  description,
  service,
  policyArns,
}) {
  await iam.send(
    new CreateRoleCommand({
      RoleName: name,
      Description: description || undefined,
      AssumeRolePolicyDocument: JSON.stringify(trustPolicyFor(service)),
    }),
  );
  for (const arn of policyArns) {
    await iam.send(
      new AttachRolePolicyCommand({ RoleName: name, PolicyArn: arn }),
    );
  }
  if (service === 'ec2.amazonaws.com') {
    await iam.send(
      new CreateInstanceProfileCommand({ InstanceProfileName: name }),
    );
    await iam.send(
      new AddRoleToInstanceProfileCommand({
        InstanceProfileName: name,
        RoleName: name,
      }),
    );
  }
}

// Deleting a role in the console first takes everything off it: policies,
// inline policies, and its instance profiles (which it then deletes).
export async function flociDeleteRole(name) {
  const role = await flociLoadRole(name);
  for (const p of role.managed) {
    await iam.send(
      new DetachRolePolicyCommand({ RoleName: name, PolicyArn: p.arn }),
    );
  }
  for (const p of role.inline) {
    await iam.send(
      new DeleteRolePolicyCommand({ RoleName: name, PolicyName: p.name }),
    );
  }
  for (const p of role.instanceProfiles) {
    await iam.send(
      new RemoveRoleFromInstanceProfileCommand({
        InstanceProfileName: p.name,
        RoleName: name,
      }),
    );
    await iam.send(
      new DeleteInstanceProfileCommand({ InstanceProfileName: p.name }),
    );
  }
  await iam.send(new DeleteRoleCommand({ RoleName: name }));
}

// ---- permissions -----------------------------------------------------------------------

let policyCache = null;
// Every policy that can be attached — AWS managed (about 1,500) and the
// account's own. Loaded once per page; the table searches it locally.
export async function flociListPolicies() {
  if (policyCache) return policyCache;
  const policies = [];
  for await (const page of paginateListPolicies(
    { client: iam, pageSize: 1000 },
    { Scope: 'All', OnlyAttached: false },
  )) {
    for (const p of page.Policies || []) {
      policies.push({
        name: p.PolicyName,
        arn: p.Arn,
        type: POLICY_TYPE(p.Arn),
        description: p.Description || '',
        attachments: p.AttachmentCount || 0,
      });
    }
  }
  policyCache = policies.sort((a, b) => a.name.localeCompare(b.name));
  return policyCache;
}

export async function flociAttachPolicies(roleName, arns) {
  for (const arn of arns) {
    await iam.send(
      new AttachRolePolicyCommand({ RoleName: roleName, PolicyArn: arn }),
    );
  }
}

export const flociDetachPolicy = (roleName, arn) =>
  iam.send(new DetachRolePolicyCommand({ RoleName: roleName, PolicyArn: arn }));

export const flociPutInlinePolicy = (roleName, policyName, document) =>
  iam.send(
    new PutRolePolicyCommand({
      RoleName: roleName,
      PolicyName: policyName,
      PolicyDocument:
        typeof document === 'string' ? document : JSON.stringify(document),
    }),
  );

export const flociDeleteInlinePolicy = (roleName, policyName) =>
  iam.send(
    new DeleteRolePolicyCommand({ RoleName: roleName, PolicyName: policyName }),
  );
