// Roles, shared by both modes: the trust policies the "Create role" wizard
// writes, validation the real console runs before it calls IAM, a readable
// summary of a policy document — and, for simulation mode, a small in-browser
// stand-in for IAM's role calls.
import { ACCOUNT_ID, MANAGED_POLICIES } from './data';

// The services the wizard's "Use case" list offers.
export const SERVICES = [
  {
    value: 'ec2.amazonaws.com',
    label: 'EC2',
    useCase: 'EC2',
    description: 'Allows EC2 instances to call AWS services on your behalf.',
  },
  {
    value: 'lambda.amazonaws.com',
    label: 'Lambda',
    useCase: 'Lambda',
    description: 'Allows Lambda functions to call AWS services on your behalf.',
  },
];

export const trustPolicyFor = (service) => ({
  Version: '2012-10-17',
  Statement: [
    {
      Effect: 'Allow',
      Principal: { Service: service },
      Action: 'sts:AssumeRole',
    },
  ],
});

const asList = (v) =>
  v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];

// "AWS Service: ec2" — the Roles table's "Trusted entities" column.
export function trustedEntitiesOf(trust) {
  const out = [];
  for (const s of asList(trust?.Statement)) {
    const p = s.Principal || {};
    if (p === '*') out.push('Anyone');
    for (const svc of asList(p.Service))
      out.push(`AWS Service: ${svc.replace('.amazonaws.com', '')}`);
    for (const a of asList(p.AWS)) out.push(`Account: ${a}`);
    for (const f of asList(p.Federated)) out.push(`Identity Provider: ${f}`);
  }
  return out.join(', ') || '-';
}

// IAM's own rules for role names (and inline policy names).
export function validateName(name, kind = 'Role name') {
  if (!name) return `${kind} is required.`;
  if (name.length > (kind === 'Role name' ? 64 : 128)) {
    return `${kind} must be ${kind === 'Role name' ? 64 : 128} characters or fewer.`;
  }
  if (!/^[\w+=,.@-]+$/.test(name)) {
    return 'Use alphanumeric and +=,.@-_ characters. Spaces are not allowed.';
  }
  return null;
}

// What the console's policy editor flags before it lets you continue. IAM
// checks the document again when it is saved.
export function validatePolicyDocument(text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { errors: [`Syntax error: ${e.message}`] };
  }
  const errors = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return {
      errors: [
        'The policy must be a JSON object: { "Version": ..., "Statement": [...] }',
      ],
    };
  }
  if (doc.Version !== '2012-10-17' && doc.Version !== '2008-10-17') {
    errors.push('Missing or invalid Version: use "Version": "2012-10-17".');
  }
  const statements = asList(doc.Statement);
  if (!statements.length)
    errors.push('The policy needs at least one Statement.');
  statements.forEach((s, i) => {
    const n = `Statement ${i + 1}`;
    if (!s || typeof s !== 'object') {
      errors.push(`${n}: must be an object.`);
      return;
    }
    if (s.Effect !== 'Allow' && s.Effect !== 'Deny') {
      errors.push(`${n}: Effect must be "Allow" or "Deny".`);
    }
    const actions = asList(s.Action ?? s.NotAction);
    if (!actions.length)
      errors.push(`${n}: add at least one Action (e.g. "s3:GetObject").`);
    for (const a of actions) {
      if (
        typeof a !== 'string' ||
        (a !== '*' && !/^[a-z0-9-]+:[\w*?]+$/i.test(a))
      ) {
        errors.push(
          `${n}: "${a}" is not a valid action. Actions look like service:Action, e.g. "s3:GetObject".`,
        );
      }
    }
    const resources = asList(s.Resource ?? s.NotResource);
    if (!resources.length)
      errors.push(`${n}: add at least one Resource (an ARN, or "*").`);
    for (const r of resources) {
      if (typeof r !== 'string' || (r !== '*' && !r.startsWith('arn:'))) {
        errors.push(
          `${n}: "${r}" is not a valid resource. Resources are ARNs, e.g. "arn:aws:s3:::my-bucket/*".`,
        );
      }
    }
  });
  return { doc, errors };
}

// One row per statement, for the review screen and the policy view.
export const summarizePolicy = (doc) =>
  asList(doc?.Statement).map((s, i) => ({
    key: s.Sid || `Statement ${i + 1}`,
    effect: s.Effect,
    actions: asList(s.Action ?? s.NotAction),
    notAction: s.Action === undefined && s.NotAction !== undefined,
    resources: asList(s.Resource ?? s.NotResource),
    condition: s.Condition ? JSON.stringify(s.Condition) : '',
  }));

// The console's starting point for "Create inline policy" → JSON.
export const INLINE_POLICY_TEMPLATE = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "Statement1",
      "Effect": "Allow",
      "Action": [],
      "Resource": []
    }
  ]
}`;

// ---- simulation mode: roles kept in this browser ----------------------------------------

const policyArn = (name) => `arn:aws:iam::aws:policy/${name}`;

export const SIM_POLICIES = MANAGED_POLICIES.map((p) => ({
  name: p.name,
  arn: policyArn(p.name),
  type: 'AWS managed',
  description: p.description || '',
}));

const randomId = () =>
  'AROA' +
  Array.from(
    { length: 17 },
    () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[Math.floor(Math.random() * 32)],
  ).join('');

export function simCreateRole(
  roles,
  { name, description, service, policyArns },
) {
  if (roles.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Role with name ${name} already exists.`);
  }
  const trustPolicy = trustPolicyFor(service);
  const role = {
    name,
    arn: `arn:aws:iam::${ACCOUNT_ID}:role/${name}`,
    roleId: randomId(),
    path: '/',
    description: description || '',
    createdAt: new Date().toISOString(),
    maxSessionDuration: 3600,
    trustPolicy,
    trustedEntities: trustedEntitiesOf(trustPolicy),
    managed: SIM_POLICIES.filter((p) => policyArns.includes(p.arn)).map(
      ({ name: n, arn, type }) => ({ name: n, arn, type }),
    ),
    inline: [],
    instanceProfiles:
      service === 'ec2.amazonaws.com'
        ? [{ name, arn: `arn:aws:iam::${ACCOUNT_ID}:instance-profile/${name}` }]
        : [],
  };
  return [...roles, role].sort((a, b) => a.name.localeCompare(b.name));
}

export const simUpdateRole = (roles, name, change) =>
  roles.map((r) => (r.name === name ? { ...r, ...change(r) } : r));
