import {
  GetObjectCommand,
  HeadBucketCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  ListRolePoliciesCommand,
  GetRoleCommand,
  ListAttachedRolePoliciesCommand,
  ListInstanceProfilesForRoleCommand,
  SimulatePrincipalPolicyCommand,
} from '@aws-sdk/client-iam';
import { FilterLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';
import {
  DescribeImagesCommand,
  DescribeInstanceAttributeCommand,
  DescribeInstancesCommand,
  DescribeSecurityGroupsCommand,
  type Instance,
} from '@aws-sdk/client-ec2';
import {
  GetCommandInvocationCommand,
  ListCommandsCommand,
  SendCommandCommand,
} from '@aws-sdk/client-ssm';
import { FLOCI_ENDPOINT } from '@/lib/floci';
import type {
  CheckContext,
  CheckResult,
  LabDefinition,
  LabQuizQuestion,
} from './types';

// The "least privilege" lab (SAA): an EC2 server that reads from S3 with an
// IAM role instead of access keys, allowed to read public/ and nothing else,
// reached through Session Manager instead of SSH. Floci enforces IAM, so the
// denied read is a real AccessDenied from S3, not a simulation.
//
// Fixed names keep the checks simple and the instructions concrete.
const BUCKET_PREFIX = 'company-';
const PUBLIC_KEY = 'public/welcome.txt';
const SECRET_KEY = 'secret/salaries.txt';
const ROLE_NAME = 'app-server-role';
const INSTANCE_NAME = 'app-server';
const SSM_POLICY = 'AmazonSSMManagedInstanceCore';
const REGION = 'us-east-1';
// A bucket the role must not reach (it needn't exist: the simulator only
// evaluates policies).
const OTHER_BUCKET = 'another-team-bucket';

const code = (text: string) => '`' + text + '`';
const ok = (message: string): CheckResult => ({ ok: true, message });
const fail = (message: string): CheckResult => ({ ok: false, message });
const needEarlierSteps = fail('קודם השלימו את השלבים הקודמים.');

// "Doesn't exist (yet)": by error name, or a bare 404 from any service.
const notFound = (e: unknown) =>
  /NotFound|NoSuch/.test((e as Error).name) ||
  (e as { $metadata?: { httpStatusCode?: number } }).$metadata
    ?.httpStatusCode === 404;

const asList = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

// IAM hands policy documents back URL-encoded.
function decodePolicy(doc?: string): {
  Statement?: Array<Record<string, unknown>> | Record<string, unknown>;
} | null {
  if (!doc) return null;
  let decoded = doc;
  try {
    decoded = decodeURIComponent(doc);
  } catch {
    // not URL-encoded
  }
  for (const text of [doc, decoded]) {
    try {
      return JSON.parse(text);
    } catch {
      // try the decoded form
    }
  }
  return null;
}

const objectArn = (bucket: string, key: string) =>
  `arn:aws:s3:::${bucket}/${key}`;

// ---- S3 ------------------------------------------------------------------------------

async function readText(ctx: CheckContext, bucket: string, key: string) {
  try {
    const res = await ctx.s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    return res.Body ? (await res.Body.transformToString()).trim() : '';
  } catch {
    return null;
  }
}

// ---- IAM -----------------------------------------------------------------------------

type Decision = 'allowed' | 'explicitDeny' | 'implicitDeny';

// What IAM decides for the role doing `action` on `resource`, from its
// policies alone — the same question the IAM policy simulator answers.
async function simulate(
  ctx: CheckContext,
  roleArn: string,
  action: string,
  resource: string,
): Promise<Decision> {
  const res = await ctx.iam.send(
    new SimulatePrincipalPolicyCommand({
      PolicySourceArn: roleArn,
      ActionNames: [action],
      ResourceArns: [resource],
    }),
  );
  return (
    (res.EvaluationResults?.[0]?.EvalDecision as Decision) || 'implicitDeny'
  );
}

async function attachedPolicies(ctx: CheckContext) {
  const res = await ctx.iam.send(
    new ListAttachedRolePoliciesCommand({ RoleName: ROLE_NAME }),
  );
  return (res.AttachedPolicies || []).map((p) => p.PolicyName || '');
}

// ---- SSM: what the student ran in Session Manager ----------------------------------

interface RanCommand {
  script: string;
  status: string;
  stdout: string;
  stderr: string;
}

// The commands run on the instance, newest first, with their output. Session
// Manager in the EC2 guide sends each command through SSM Run Command, so
// they're all in the instance's command history.
async function commandHistory(
  ctx: CheckContext,
  instanceId: string,
): Promise<RanCommand[]> {
  const res = await ctx.ssm.send(
    new ListCommandsCommand({ InstanceId: instanceId }),
  );
  const commands = (res.Commands || [])
    .sort(
      (a, b) =>
        (b.RequestedDateTime?.getTime() ?? 0) -
        (a.RequestedDateTime?.getTime() ?? 0),
    )
    .slice(0, 30);
  return Promise.all(
    commands.map(async (c) => {
      const script = (c.Parameters?.commands || []).join('\n');
      try {
        const inv = await ctx.ssm.send(
          new GetCommandInvocationCommand({
            CommandId: c.CommandId,
            InstanceId: instanceId,
          }),
        );
        return {
          script,
          status: inv.Status || '',
          stdout: inv.StandardOutputContent || '',
          stderr: inv.StandardErrorContent || '',
        };
      } catch {
        return { script, status: c.Status || '', stdout: '', stderr: '' };
      }
    }),
  );
}

const DENIED = /AccessDenied|Forbidden|\(403\)/i;

// What became of the instance's user data (the AWS CLI install). Floci runs
// it right after launch and streams its output to CloudWatch Logs, to the
// log group /aws/ec2/<instance-id>.
async function userDataReport(
  ctx: CheckContext,
  instanceId: string,
  // 'launch': the instance check waits for the install; 'command': a command
  // in Session Manager failed because aws isn't there.
  asking: 'launch' | 'command' = 'command',
): Promise<string> {
  const attr = await ctx.ec2
    .send(
      new DescribeInstanceAttributeCommand({
        InstanceId: instanceId,
        Attribute: 'userData',
      }),
    )
    .catch(() => null);
  if (attr && !attr.UserData?.Value) {
    return (
      'לשרת אין User data — הסקריפט לא נשמר בהשקה, אז ה-AWS CLI לא הותקן. מחקו את השרת (' +
      code('Instance state → Terminate') +
      ') והשיקו אותו מחדש, עם הסקריפט בשדה ' +
      code('User data') +
      ' שב-' +
      code('Advanced details') +
      '.'
    );
  }
  const events = await ctx.logs
    .send(
      new FilterLogEventsCommand({ logGroupName: `/aws/ec2/${instanceId}` }),
    )
    .then((r) => r.events || [])
    .catch(() => []);
  const lines = events.map((e) => (e.message || '').trim()).filter(Boolean);
  const last = lines[lines.length - 1] || '';
  const failure = lines.find((l) =>
    /^Error|Curl error|Could not resolve|Failed to download|Cannot download|No match for argument|Cannot find a valid baseurl/i.test(
      l,
    ),
  );
  if (failure) {
    const network = /Curl error|resolve|download|baseurl|timed? ?out/i.test(
      failure,
    );
    return (
      'ההתקנה ב-User data נכשלה: ' +
      code(failure.slice(0, 200)) +
      (network
        ? '. נראה שלקונטיינר של השרת אין גישה לאינטרנט, ו-dnf לא מצליח להוריד את החבילה. בדקו בטרמינל (ב-Windows — בטרמינל של WSL) שקונטיינרים ב-Docker מגיעים לאינטרנט: ' +
          code(
            'docker run --rm amazonlinux:2023 curl -sI https://cdn.amazonlinux.com',
          ) +
          '. אחרי שזה עובד, השיקו את השרת מחדש.'
        : '. בדקו שהסקריפט הועתק במדויק, והשיקו את השרת מחדש.')
    );
  }
  if (asking === 'launch') {
    return (
      'השרת עלה, אבל ה-User data עדיין מתקין את ה-AWS CLI ברקע — זה לוקח דקה-שלוש אחרי ההשקה' +
      (last ? ' (השורה האחרונה בלוג: ' + code(last.slice(0, 120)) + ')' : '') +
      '. חכו קצת ולחצו שוב על "בדיקת התקדמות". גם ב-AWS אמיתי השרת מופיע כ-' +
      code('Running') +
      ' לפני שה-User data סיים.'
    );
  }
  if (lines.some((l) => /^Complete!/.test(l))) {
    return (
      'ה-User data סיים להתקין, ובכל זאת ' +
      code('aws') +
      ' לא נמצא. נסו ' +
      code('/usr/bin/aws --version') +
      ' בטרמינל.'
    );
  }
  return (
    'ה-AWS CLI עדיין מותקן ברקע (ה-User data רץ דקה-שלוש אחרי ההשקה' +
    (last ? '; השורה האחרונה בלוג: ' + code(last.slice(0, 120)) : '') +
    '). חכו קצת, הריצו ' +
    code('aws --version') +
    ', וכשהוא עונה — הריצו שוב את הפקודה.'
  );
}

// Whether the AWS CLI is installed on the instance: asks the instance itself
// (`command -v aws`) through SSM Run Command, like Session Manager does.
async function cliInstalled(ctx: CheckContext, instanceId: string) {
  try {
    const { Command } = await ctx.ssm.send(
      new SendCommandCommand({
        DocumentName: 'AWS-RunShellScript',
        InstanceIds: [instanceId],
        Parameters: { commands: ['command -v aws'] },
        Comment: 'FlipTheScript Labs progress check',
        TimeoutSeconds: 30,
      }),
    );
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const inv = await ctx.ssm
        .send(
          new GetCommandInvocationCommand({
            CommandId: Command?.CommandId,
            InstanceId: instanceId,
          }),
        )
        .catch(() => null);
      if (
        !inv ||
        ['Pending', 'InProgress', 'Delayed'].includes(inv.Status || '')
      ) {
        continue;
      }
      return (
        inv.Status === 'Success' && /aws/.test(inv.StandardOutputContent || '')
      );
    }
  } catch {
    // Can't ask the instance — don't block the student on it.
    return true;
  }
  return false;
}

// Why a command that should have printed a file didn't: the usual suspects,
// in plain Hebrew.
async function diagnose(
  ctx: CheckContext,
  instanceId: string,
  run: RanCommand,
): Promise<string> {
  const err = run.stderr;
  if (run.status === 'InProgress' || run.status === 'Pending') {
    return 'הפקודה עדיין רצה — חכו כמה שניות ובדקו שוב.';
  }
  if (/command not found|aws: not found/i.test(err)) {
    return userDataReport(ctx, instanceId);
  }
  if (/Unable to locate credentials/i.test(err)) {
    return (
      'לשרת אין מפתחות: לא מחובר אליו תפקיד. ב-EC2 בחרו את השרת → ' +
      code('Actions → Security → Modify IAM role') +
      ' → ' +
      code(ROLE_NAME) +
      '.'
    );
  }
  if (DENIED.test(err)) {
    return (
      'S3 סירב (' +
      code('403 Forbidden') +
      '): המדיניות של התפקיד לא מתירה את הקריאה הזו. חזרו לשלב 4.'
    );
  }
  if (/NoSuchBucket|NoSuchKey|\(404\)|Not Found/i.test(err)) {
    return 'S3 לא מצא את הבאקט או את הקובץ — בדקו את השם המדויק בפקודה (אותיות, מקפים, הנתיב).';
  }
  const first = (err || run.stdout).trim().split('\n')[0] || '';
  return first
    ? 'הפקודה החזירה: ' + code(first.slice(0, 200))
    : 'הפקודה לא הדפיסה כלום.';
}

// ---- the lab ---------------------------------------------------------------------------

const QUIZ: LabQuizQuestion[] = [
  {
    id: 'q-credentials',
    question:
      'אפליקציה שרצה על EC2 צריכה לקרוא קבצים מבאקט S3. מה הדרך המאובטחת ביותר לתת לה גישה?',
    options: [
      {
        id: 'keys-file',
        text: 'ליצור משתמש IAM ולשמור את ה-Access Keys שלו בקובץ הגדרות על השרת',
      },
      {
        id: 'role',
        text: 'לחבר לשרת IAM Role (דרך Instance Profile) עם הרשאות לבאקט',
      },
      { id: 'user-data', text: 'להעביר את ה-Access Keys לשרת דרך ה-User data' },
      { id: 'public', text: 'להפוך את הבאקט לציבורי' },
    ],
    answer: 'role',
    explanation:
      'תפקיד נותן לשרת מפתחות זמניים שמתחלפים לבד, ואין שום סוד ששמור על הדיסק או בקוד. מפתחות קבועים (גם ב-User data, שכל מי שיש לו גישה לשרת יכול לקרוא) הם הדבר הראשון שתוקף מחפש.',
  },
  {
    id: 'q-ssh',
    question:
      'מנהלי מערכת צריכים להתחבר לשרתי EC2 פרטיים. הדרישות: בלי לפתוח את פורט 22, בלי לנהל מפתחות SSH, ושכל סשן יתועד. מה הפתרון?',
    options: [
      { id: 'bastion', text: 'שרת Bastion עם SSH בסאבנט ציבורי' },
      { id: 'ssm', text: 'AWS Systems Manager Session Manager' },
      { id: 'open-22', text: 'Security Group שמתיר פורט 22 מ-0.0.0.0/0' },
      { id: 'rotate', text: 'החלפה תכופה של ה-Key Pairs' },
    ],
    answer: 'ssm',
    explanation:
      'Session Manager עובד דרך ה-API של AWS עם הרשאות IAM (בדיוק מה שעשיתם עם ' +
      code(SSM_POLICY) +
      '), בלי פורט פתוח ובלי מפתחות, וכל סשן אפשר לתעד ל-CloudWatch או ל-S3. Bastion עדיין דורש SSH ומפתחות.',
  },
  {
    id: 'q-implicit-deny',
    question:
      'למדיניות של תפקיד יש רק הצהרה אחת: Allow על ' +
      code('s3:GetObject') +
      ' עבור ' +
      code('arn:aws:s3:::company-data/public/*') +
      '. מה יקרה כשהשרת ינסה לקרוא את ' +
      code('company-data/secret/salaries.txt') +
      '?',
    options: [
      { id: 'allowed-action', text: 'תצליח — יש לתפקיד הרשאת s3:GetObject' },
      {
        id: 'implicit',
        text: 'תיחסם — שום הצהרה לא מתירה את המשאב הזה, ו-IAM חוסם כברירת מחדל (Implicit Deny)',
      },
      { id: 'same-bucket', text: 'תצליח — זה אותו באקט' },
      { id: 'need-deny', text: 'תיחסם רק אם נוסיף הצהרת Deny מפורשת' },
    ],
    answer: 'implicit',
    explanation:
      'ב-IAM כל מה שלא הותר במפורש — חסום. הרשאה היא תמיד צירוף של פעולה ומשאב: ' +
      code('GetObject') +
      ' על ' +
      code('public/*') +
      ' לא אומר כלום על ' +
      code('secret/') +
      '. Deny מפורש נחוץ רק כדי לגבור על Allow ממקום אחר.',
  },
  {
    id: 'q-imdsv2',
    question:
      'למה כדאי להגדיר בשרתים ' +
      code('Metadata version: V2 only (token required)') +
      '?',
    options: [
      { id: 'speed', text: 'כי IMDSv2 מהיר יותר' },
      {
        id: 'ssrf',
        text: 'כדי להקשות על גניבת המפתחות של התפקיד דרך התקפות SSRF',
      },
      { id: 'required-roles', text: 'כי בלי IMDSv2 אי אפשר לחבר תפקיד לשרת' },
      { id: 'cost', text: 'כדי לחסוך בעלויות' },
    ],
    answer: 'ssrf',
    explanation:
      'ב-IMDSv1 מספיקה בקשת GET פשוטה כדי לקבל את המפתחות — ואפליקציה עם חולשת SSRF יכולה להיות מנוצלת לשלוח אותה. IMDSv2 דורש קודם בקשת PUT לטוקן, שהתקפות כאלה בדרך כלל לא מצליחות לשלוח.',
  },
];

export const ec2LeastPrivilegeLab: LabDefinition = {
  id: 'ec2-least-privilege',
  cli: {
    intro:
      'כל מה שבניתם בשלוש הקונסולות קיים באמת — ואפשר לבדוק את כולו מהטרמינל, עם ה-AWS CLI. ככה עובדים בעולם האמיתי, וככה גם בודקים הרשאות לפני שמשהו נשבר. הריצו את הפקודות האלה בטרמינל (ב-Windows — בטרמינל של WSL):',
    commands: [
      {
        label: 'הקבצים בבאקט — הציבורי והסודי:',
        aws: 's3 ls s3://{bucket}/ --recursive',
      },
      {
        label: 'מי מורשה להשתמש בתפקיד (Trust Policy):',
        aws: `iam get-role --role-name ${ROLE_NAME} --query Role.AssumeRolePolicyDocument`,
      },
      {
        label: 'המדיניות שכתבתם בעצמכם:',
        aws: `iam get-role-policy --role-name ${ROLE_NAME} --policy-name {policyName} --query PolicyDocument`,
      },
      {
        label:
          'IAM Policy Simulator מהטרמינל: האם התפקיד יכול לקרוא כל אחד מהקבצים? (allowed / implicitDeny)',
        aws: `iam simulate-principal-policy --policy-source-arn {roleArn} --action-names s3:GetObject --resource-arns arn:aws:s3:::{bucket}/${PUBLIC_KEY} arn:aws:s3:::{bucket}/${SECRET_KEY} --query "EvaluationResults[].[EvalResourceName,EvalDecision]" --output table`,
      },
      {
        label: 'השרת: מצב, תפקיד, ו-IMDSv2 — בטבלה אחת:',
        aws: `ec2 describe-instances --instance-ids {instanceId} --query "Reservations[].Instances[].{Id:InstanceId,State:State.Name,Role:IamInstanceProfile.Arn,IMDS:MetadataOptions.HttpTokens,Key:KeyName}" --output table`,
      },
      {
        label: 'כל הפקודות שהרצתם ב-Session Manager — SSM שומר היסטוריה:',
        aws: 'ssm list-commands --instance-id {instanceId} --query "Commands[].Parameters.commands[0]"',
      },
      {
        label: 'והשרת עצמו? קונטיינר אמיתי ב-Docker שלכם:',
        shell: 'docker ps',
      },
    ],
  },
  completeMessage:
    'בניתם שרת כמו שבונים ב-AWS אמיתי: בלי מפתחות שמורים, בלי פורט 22 פתוח, ועם הרשאות שמתירות בדיוק את מה שהוא צריך — ולא ביט אחד יותר.',
  tasks: [
    {
      id: 'enforcement',
      title: 'מפעילים את Floci עם אכיפת הרשאות',
      body: [
        'במעבדה הזו נבנה שרת EC2 שמותר לו לקרוא קבצים מסוימים מ-S3 — ואסור לו לקרוא אחרים. כדי שה"אסור" יהיה אמיתי, Floci צריך לבדוק הרשאות IAM בכל בקשה, בדיוק כמו AWS.',
        'ב-AWS האמיתי זה תמיד דלוק. ב-Floci זה מופעל עם ההגדרה ' +
          code('FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true') +
          ', שכבר נמצאת בפקודת ההפעלה שבפאנל למעלה.',
        'אם הפעלתם את Floci לפני המעבדה הזו: עצרו אותו (Ctrl+C בטרמינל שבו הוא רץ), העתיקו מחדש את פקודת ההפעלה מהפאנל למעלה והריצו אותה. הבאקטים והפונקציות שיצרתם נשמרים.',
        'אל דאגה, האתר וההדרכות משתמשים במפתח המנהל של Floci (' +
          code('test') +
          '), שתמיד מורשה — האכיפה חלה רק על מה שתבנו כאן.',
      ],
      hint:
        'לחצו על "בדיקת התקדמות". אם השלב הזה נכשל, Floci רץ בלי אכיפה — כנראה מהפקודה הישנה. ודאו שבפקודה שהרצתם מופיע ' +
        code('FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true') +
        '.',
      check: async () => {
        // An access key Floci has never issued: refused when IAM is enforced,
        // waved through when it isn't.
        const stranger = new S3Client({
          region: REGION,
          endpoint: FLOCI_ENDPOINT,
          forcePathStyle: true,
          credentials: {
            accessKeyId: 'AKIAFTSLABSPROBE0000',
            secretAccessKey: 'not-a-real-secret-key',
          },
        });
        try {
          await stranger.send(new ListBucketsCommand({}));
        } catch (e) {
          const status = (e as { $metadata?: { httpStatusCode?: number } })
            .$metadata?.httpStatusCode;
          if (status) return ok('Floci אוכף הרשאות IAM — כמו AWS אמיתי. 🔒');
          throw e; // no answer at all: Floci isn't reachable
        }
        return fail(
          'Floci רץ בלי אכיפת הרשאות — כל בקשה עוברת. עצרו אותו והפעילו מחדש עם הפקודה מהפאנל למעלה (היא כוללת ' +
            code('FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED=true') +
            ').',
        );
      },
    },
    {
      id: 'bucket',
      title: 'באקט עם קבצים ציבוריים וסודיים',
      body: [
        'החברה שלנו שומרת קבצים בבאקט אחד: בתיקייה ' +
          code('public/') +
          ' קבצים שהאפליקציה צריכה להציג, ובתיקייה ' +
          code('secret/') +
          ' קבצים רגישים שלאפליקציה אין שום סיבה לגעת בהם.',
        'במחשב שלכם, צרו שני קובצי טקסט (למשל ב-Notepad): ' +
          code('welcome.txt') +
          ' עם משפט כלשהו, כמו "ברוכים הבאים!", ו-' +
          code('salaries.txt') +
          ' עם "מידע סודי".',
        'בקונסולת S3 (הלשונית למעלה): ' +
          code('Create bucket') +
          ', בשם שמתחיל ב-' +
          code(BUCKET_PREFIX) +
          ' (למשל ' +
          code('company-data-dana') +
          ') ובאזור ' +
          code(REGION) +
          '.',
        'היכנסו לבאקט, צרו תיקייה ' +
          code('public') +
          ' עם ' +
          code('Create folder') +
          ' והעלו אליה את ' +
          code('welcome.txt') +
          '. אחר כך צרו תיקייה ' +
          code('secret') +
          ' והעלו אליה את ' +
          code('salaries.txt') +
          '.',
      ],
      hint:
        'בסוף צריכים להיות בבאקט בדיוק שני הקבצים האלה: ' +
        code(PUBLIC_KEY) +
        ' ו-' +
        code(SECRET_KEY) +
        '. שמות הקבצים חשובים — הבדיקה (והפקודות בהמשך) מחפשות אותם בדיוק כך, באותיות קטנות.',
      check: async (ctx) => {
        const { Buckets = [] } = await ctx.s3.send(new ListBucketsCommand({}));
        const candidates = Buckets.map((b) => b.Name || '').filter((n) =>
          n.startsWith(BUCKET_PREFIX),
        );
        if (!candidates.length) {
          return fail(
            'לא מצאתי באקט שהשם שלו מתחיל ב-' + code(BUCKET_PREFIX) + '.',
          );
        }
        // The bucket that has the most of what we're after.
        let best = { bucket: '', hasPublic: false, hasSecret: false };
        for (const bucket of candidates) {
          const res = await ctx.s3.send(
            new ListObjectsV2Command({ Bucket: bucket }),
          );
          const keys = new Set((res.Contents || []).map((o) => o.Key));
          const found = {
            bucket,
            hasPublic: keys.has(PUBLIC_KEY),
            hasSecret: keys.has(SECRET_KEY),
          };
          const score = (f: typeof found) =>
            Number(f.hasPublic) + Number(f.hasSecret);
          if (!best.bucket || score(found) > score(best)) best = found;
        }
        const head = await ctx.s3
          .send(new HeadBucketCommand({ Bucket: best.bucket }))
          .catch(() => null);
        if (head?.BucketRegion && head.BucketRegion !== REGION) {
          return fail(
            'הבאקט ' +
              code(best.bucket) +
              ' נמצא ב-' +
              code(head.BucketRegion) +
              ' — צרו אותו מחדש ב-' +
              code(REGION) +
              ', האזור שבו נשיק את השרת.',
          );
        }
        if (!best.hasPublic || !best.hasSecret) {
          const missing = [
            !best.hasPublic && code(PUBLIC_KEY),
            !best.hasSecret && code(SECRET_KEY),
          ].filter(Boolean);
          return fail(
            'בבאקט ' + code(best.bucket) + ' חסר: ' + missing.join(' ו-') + '.',
          );
        }
        ctx.found.bucket = best.bucket;
        return ok(
          'הבאקט ' + code(best.bucket) + ' מוכן, עם קובץ ציבורי וקובץ סודי.',
        );
      },
    },
    {
      id: 'role',
      title: 'תפקיד IAM לשרת',
      body: [
        'השרת צריך מפתחות כדי לדבר עם S3. הדרך הלא נכונה: ליצור משתמש, להוריד Access Keys ולשמור אותם על השרת — מפתחות קבועים שיכולים לדלוף. הדרך הנכונה: IAM Role (תפקיד).',
        'תפקיד הוא "כובע" של הרשאות שאפשר לחבוש לזמן קצוב. כשמחברים תפקיד לשרת EC2, AWS נותן לשרת מפתחות זמניים שמתחלפים לבד כל כמה שעות — ואין סוד אחד ששמור על הדיסק.',
        'בקונסולת IAM (הלשונית למעלה), בתפריט הצד ' +
          code('Roles') +
          ' → ' +
          code('Create role') +
          ':',
        'שלב 1 — ' +
          code('Trusted entity type') +
          ': ' +
          code('AWS service') +
          ', וב-' +
          code('Service or use case') +
          ' בחרו ' +
          code('EC2') +
          '. כך קובעים "מי מורשה לחבוש את הכובע": שרתי EC2 בלבד. זה נקרא Trust Policy.',
        'שלב 2 — ' +
          code('Add permissions') +
          ': חפשו ' +
          code(SSM_POLICY) +
          ' וסמנו אותה. זו מדיניות מוכנה של AWS שמאפשרת לשרת לעבוד עם Session Manager — כך נתחבר אליו בלי SSH. אל תוסיפו שום מדיניות S3 מוכנה (כמו ' +
          code('AmazonS3ReadOnlyAccess') +
          ') — ניצור בשלב הבא בדיוק את מה שצריך.',
        'שלב 3 — ' +
          code('Role name') +
          ': ' +
          code(ROLE_NAME) +
          ', ואז ' +
          code('Create role') +
          '.',
      ],
      hint:
        'כשיוצרים תפקיד ל-EC2, הקונסולה יוצרת איתו גם Instance Profile באותו שם — "המעטפת" שבאמצעותה מחברים תפקיד לשרת. אפשר לראות את ה-ARN שלו בעמוד התפקיד, תחת ' +
        code('Instance profile ARN') +
        '.',
      check: async (ctx) => {
        let role;
        try {
          ({ Role: role } = await ctx.iam.send(
            new GetRoleCommand({ RoleName: ROLE_NAME }),
          ));
        } catch (e) {
          if (notFound(e)) {
            return fail(
              'לא מצאתי תפקיד בשם ' +
                code(ROLE_NAME) +
                ' (השם צריך להיות מדויק).',
            );
          }
          throw e;
        }
        if (!role?.Arn)
          return fail('לא מצאתי תפקיד בשם ' + code(ROLE_NAME) + '.');
        const trust = decodePolicy(role.AssumeRolePolicyDocument);
        const trustsEc2 = asList(trust?.Statement).some((s) => {
          const principal = (s.Principal || {}) as {
            Service?: string | string[];
          };
          return (
            s.Effect === 'Allow' &&
            asList(principal.Service).includes('ec2.amazonaws.com') &&
            asList(s.Action as string | string[]).includes('sts:AssumeRole')
          );
        });
        if (!trustsEc2) {
          return fail(
            'ה-Trust Policy של התפקיד לא מתיר ל-EC2 להשתמש בו. מחקו את התפקיד וצרו אותו מחדש עם ' +
              code('AWS service') +
              ' → ' +
              code('EC2') +
              '.',
          );
        }
        if (!(await attachedPolicies(ctx)).includes(SSM_POLICY)) {
          return fail(
            'לתפקיד חסרה המדיניות ' +
              code(SSM_POLICY) +
              '. בעמוד התפקיד: ' +
              code('Add permissions → Attach policies') +
              '.',
          );
        }
        const profiles = await ctx.iam.send(
          new ListInstanceProfilesForRoleCommand({ RoleName: ROLE_NAME }),
        );
        if (!profiles.InstanceProfiles?.length) {
          return fail(
            'לתפקיד אין Instance Profile, אז אי אפשר לחבר אותו לשרת. צרו את התפקיד מחדש דרך ' +
              code('Create role') +
              ' עם ' +
              code('EC2') +
              '.',
          );
        }
        ctx.found.roleArn = role.Arn;
        return ok(
          'התפקיד ' +
            code(ROLE_NAME) +
            ' מוכן: EC2 יכול להשתמש בו, ויש לו הרשאות ל-Session Manager.',
        );
      },
    },
    {
      id: 'policy',
      title: 'מדיניות הרשאות מינימליות (Least Privilege)',
      body: [
        'עכשיו ניתן לתפקיד גישה ל-S3 — אבל רק למה שהאפליקציה באמת צריכה: לקרוא קבצים מ-' +
          code('public/') +
          '. לא לכתוב, לא למחוק, ולא לגעת ב-' +
          code('secret/') +
          '. זה העיקרון החשוב ביותר באבטחת ענן: Least Privilege.',
        'בעמוד התפקיד, בלשונית ' +
          code('Permissions') +
          ': ' +
          code('Add permissions') +
          ' → ' +
          code('Create inline policy') +
          '. ייפתח עורך JSON. מדיניות IAM בנויה מהצהרות (Statement), ובכל אחת שלושה חלקים:',
        code('Effect') +
          ' — ' +
          code('Allow') +
          ' (להתיר) או ' +
          code('Deny') +
          ' (לחסום). ' +
          code('Action') +
          ' — מה מותר לעשות, בפורמט ' +
          code('service:Action') +
          '. קריאת קובץ מ-S3 היא ' +
          code('s3:GetObject') +
          '. ' +
          code('Resource') +
          ' — על מה, כ-ARN. ה-ARN של כל הקבצים בתיקייה ' +
          code('public/') +
          ' הוא ' +
          code('arn:aws:s3:::<שם-הבאקט>/public/*') +
          ' (ה-' +
          code('*') +
          ' אומר "כל קובץ").',
        'מחקו את מה שיש בעורך, הדביקו את התבנית למטה, והשלימו את שני ה-' +
          code('???') +
          ': את הפעולה, ואת ה-ARN עם שם הבאקט שלכם. אחר כך ' +
          code('Next') +
          ', תנו למדיניות שם (למשל ' +
          code('read-public-only') +
          ') ו-' +
          code('Create policy') +
          '.',
      ],
      snippets: [
        {
          label: 'תבנית למדיניות — השלימו את ה-???',
          code: `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadPublicFilesOnly",
      "Effect": "Allow",
      "Action": "???",
      "Resource": "???"
    }
  ]
}`,
        },
      ],
      hint:
        'הבדיקה שואלת את IAM Policy Simulator ארבע שאלות על התפקיד: האם מותר לקרוא את ' +
        code(PUBLIC_KEY) +
        ' (צריך: כן), את ' +
        code(SECRET_KEY) +
        ' (צריך: לא), לכתוב ל-' +
        code('public/') +
        ' (צריך: לא), ולקרוא מבאקט של צוות אחר (צריך: לא). טעות נפוצה: ' +
        code('Resource') +
        ' של כל הבאקט (' +
        code('arn:aws:s3:::<שם-הבאקט>/*') +
        ') — זה פותח גם את ' +
        code('secret/') +
        '.',
      solution: {
        label: 'המדיניות המלאה (החליפו את company-data-dana בשם הבאקט שלכם)',
        code: `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadPublicFilesOnly",
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::company-data-dana/public/*"
    }
  ]
}`,
      },
      check: async (ctx) => {
        const { bucket, roleArn } = ctx.found;
        if (!bucket || !roleArn) return needEarlierSteps;
        const can = (action: string, resource: string) =>
          simulate(ctx, roleArn, action, resource).then((d) => d === 'allowed');

        const broad = (await attachedPolicies(ctx)).filter(
          (p) => p !== SSM_POLICY,
        );
        const broadNote =
          broad.length === 1
            ? ' לתפקיד מחוברת גם המדיניות ' +
              code(broad[0]) +
              ', שנותנת יותר מדי — הסירו אותה (סמנו ← ' +
              code('Remove') +
              ').'
            : broad.length > 1
              ? ' לתפקיד מחוברות גם ' +
                broad.map(code).join(', ') +
                ', שנותנות יותר מדי — הסירו אותן (סמנו ← ' +
                code('Remove') +
                ').'
              : ' בדקו את ה-' +
                code('Resource') +
                ' במדיניות: הוא צריך להסתיים ב-' +
                code('/public/*') +
                '.';

        if (!(await can('s3:GetObject', objectArn(bucket, PUBLIC_KEY)))) {
          return fail(
            'התפקיד עדיין לא יכול לקרוא את ' +
              code(PUBLIC_KEY) +
              '. ודאו שיש מדיניות עם ' +
              code('"Action": "s3:GetObject"') +
              ' ו-' +
              code(`"Resource": "arn:aws:s3:::${bucket}/public/*"`) +
              '.',
          );
        }
        if (await can('s3:GetObject', objectArn(bucket, SECRET_KEY))) {
          return fail(
            'התפקיד יכול לקרוא גם את ' +
              code(SECRET_KEY) +
              ' — ההרשאה רחבה מדי.' +
              broadNote,
          );
        }
        if (
          (await can('s3:PutObject', objectArn(bucket, PUBLIC_KEY))) ||
          (await can('s3:DeleteObject', objectArn(bucket, PUBLIC_KEY)))
        ) {
          return fail(
            'התפקיד יכול לכתוב או למחוק קבצים ב-' +
              code('public/') +
              ', והשרת צריך רק לקרוא. השאירו ב-' +
              code('Action') +
              ' רק את ' +
              code('s3:GetObject') +
              ' (בלי ' +
              code('s3:*') +
              ').' +
              (broad.length ? broadNote : ''),
          );
        }
        if (await can('s3:GetObject', objectArn(OTHER_BUCKET, PUBLIC_KEY))) {
          return fail(
            'התפקיד יכול לקרוא גם מבאקטים אחרים. ה-' +
              code('Resource') +
              ' צריך לכלול את שם הבאקט שלכם, לא ' +
              code('*') +
              '.' +
              (broad.length ? broadNote : ''),
          );
        }
        const inline = await ctx.iam
          .send(new ListRolePoliciesCommand({ RoleName: ROLE_NAME }))
          .catch(() => null);
        if (inline?.PolicyNames?.[0])
          ctx.found.policyName = inline.PolicyNames[0];
        return ok(
          'מושלם: התפקיד יכול לקרוא רק את ' +
            code('public/') +
            ' בבאקט שלכם — שום דבר אחר. זה Least Privilege. ✂️',
        );
      },
    },
    {
      id: 'instance',
      title: 'שרת EC2 — בלי מפתח SSH ובלי פורט 22',
      body: [
        'בקונסולת EC2: ' +
          code('Launch instances') +
          '. ב-' +
          code('Name') +
          ' כתבו ' +
          code(INSTANCE_NAME) +
          ', ובחרו ' +
          code('Amazon Linux') +
          '.',
        code('Key pair') +
          ': בחרו ' +
          code('Proceed without a key pair') +
          '. בדרך כלל מפתח SSH הוא הדרך להיכנס לשרת — אבל נתחבר דרך Session Manager, ואז אין מפתח שאפשר לאבד או לגנוב.',
        code('Network settings') +
          ': הורידו את הסימון מ-' +
          code('Allow SSH traffic from') +
          '. בלי מפתח אין סיבה לפתוח את פורט 22 לעולם, ופורט סגור הוא פורט שאי אפשר לתקוף.',
        'פתחו את ' +
          code('Advanced details') +
          ' בתחתית: ב-' +
          code('IAM instance profile') +
          ' בחרו ' +
          code(ROLE_NAME) +
          ' (כאן השרת "חובש" את התפקיד), ובדקו ש-' +
          code('Metadata version') +
          ' הוא ' +
          code('V2 only (token required)') +
          '.',
        'עדיין ב-' +
          code('Advanced details') +
          ', בשדה ' +
          code('User data') +
          ' הדביקו את הסקריפט למטה. User data הוא סקריפט שרץ פעם אחת כשהשרת עולה — כאן הוא מתקין את ה-AWS CLI, הכלי שבעזרתו נדבר עם S3 מתוך השרת. לבסוף: ' +
          code('Launch instance') +
          '. שימו לב: גם אחרי שהשרת ' +
          code('Running') +
          ', ה-User data ממשיך לרוץ ברקע עוד דקה-שלוש, ו"בדיקת התקדמות" של השלב הזה תעבור רק כשהוא סיים.',
      ],
      snippets: [
        { label: 'User data', code: '#!/bin/bash\ndnf install -y awscli-2' },
      ],
      hint:
        'השרת הוא קונטיינר אמיתי ב-Docker שלכם, ובהשקה הראשונה Floci מוריד את האימג׳ של Amazon Linux — זה יכול לקחת דקה. ב-' +
        code('Instances') +
        ' חכו שה-' +
        code('Instance state') +
        ' יהיה ' +
        code('Running') +
        ' (כפתור הרענון מעדכן). שכחתם את התפקיד? אין צורך להשיק מחדש: בחרו את השרת ← ' +
        code('Actions → Security → Modify IAM role') +
        '.',
      check: async (ctx) => {
        if (!ctx.found.roleArn) return needEarlierSteps;
        const res = await ctx.ec2.send(
          new DescribeInstancesCommand({
            Filters: [
              { Name: 'tag:Name', Values: [INSTANCE_NAME] },
              {
                Name: 'instance-state-name',
                Values: ['pending', 'running', 'stopping', 'stopped'],
              },
            ],
          }),
        );
        const instances: Instance[] = (res.Reservations || []).flatMap(
          (r) => r.Instances || [],
        );
        if (!instances.length) {
          return fail(
            'לא מצאתי שרת בשם ' + code(INSTANCE_NAME) + ' (שדה ה-Name בהשקה).',
          );
        }
        const rank = (i: Instance) => (i.State?.Name === 'running' ? 1 : 0);
        const instance = instances.sort(
          (a, b) =>
            rank(b) - rank(a) ||
            (b.LaunchTime?.getTime() ?? 0) - (a.LaunchTime?.getTime() ?? 0),
        )[0];
        const id = code(instance.InstanceId || INSTANCE_NAME);

        const problems: string[] = [];
        if (!instance.IamInstanceProfile?.Arn?.endsWith('/' + ROLE_NAME)) {
          problems.push(
            'לא מחובר אליו התפקיד ' +
              code(ROLE_NAME) +
              ' — ' +
              code('Actions → Security → Modify IAM role') +
              '.',
          );
        }
        if (instance.KeyName) {
          problems.push(
            'הוא הושק עם מפתח SSH (' +
              code(instance.KeyName) +
              '). מחקו אותו (' +
              code('Terminate') +
              ') והשיקו מחדש עם ' +
              code('Proceed without a key pair') +
              '.',
          );
        }
        const groupIds = (instance.SecurityGroups || [])
          .map((g) => g.GroupId)
          .filter((g): g is string => Boolean(g));
        if (groupIds.length) {
          const groups = await ctx.ec2.send(
            new DescribeSecurityGroupsCommand({ GroupIds: groupIds }),
          );
          const opens22 = (groups.SecurityGroups || []).some((g) =>
            (g.IpPermissions || []).some(
              (p) =>
                p.IpProtocol === '-1' ||
                ((p.IpProtocol === 'tcp' || p.IpProtocol === '6') &&
                  (p.FromPort ?? 0) <= 22 &&
                  (p.ToPort ?? 65535) >= 22),
            ),
          );
          if (opens22) {
            problems.push(
              'ה-Security Group שלו פותח את פורט 22. השיקו מחדש בלי ' +
                code('Allow SSH traffic from') +
                '.',
            );
          }
        }
        if (instance.MetadataOptions?.HttpTokens !== 'required') {
          problems.push(
            'הוא מאפשר IMDSv1. השיקו מחדש עם ' +
              code('Metadata version: V2 only (token required)') +
              '.',
          );
        }
        if (instance.ImageId) {
          const image = await ctx.ec2
            .send(new DescribeImagesCommand({ ImageIds: [instance.ImageId] }))
            .then((r) => r.Images?.[0])
            .catch(() => undefined);
          const label = `${image?.Name || ''} ${image?.Description || ''} ${instance.ImageId}`;
          if (
            image &&
            !/al2023|amazon ?linux ?2023|amazonlinux2023/i.test(label)
          ) {
            problems.push(
              'הוא לא Amazon Linux 2023, והפקודה ' +
                code('dnf') +
                ' שב-User data לא תעבוד עליו. השיקו מחדש עם ' +
                code('Amazon Linux') +
                '.',
            );
          }
        }
        if (problems.length) {
          return fail('מצאתי את השרת ' + id + ', אבל: ' + problems.join(' '));
        }
        if (instance.State?.Name !== 'running') {
          return fail(
            'השרת ' +
              id +
              ' מוגדר נכון, אבל הוא במצב ' +
              code(instance.State?.Name || 'unknown') +
              '. חכו שיהיה ' +
              code('Running') +
              ' (או ' +
              code('Instance state → Start instance') +
              ').',
          );
        }
        ctx.found.instanceId = instance.InstanceId || '';
        if (!(await cliInstalled(ctx, ctx.found.instanceId))) {
          return fail(
            await userDataReport(ctx, ctx.found.instanceId, 'launch'),
          );
        }
        return ok(
          'השרת ' +
            id +
            ' רץ: עם תפקיד, בלי מפתח SSH, בלי פורט 22 ועם IMDSv2, וה-User data סיים להתקין את ה-AWS CLI. ככה נראה שרת מאובטח. 🛡️',
        );
      },
    },
    {
      id: 'read-public',
      title: 'מתחברים עם Session Manager וקוראים את הקובץ הציבורי',
      body: [
        'ב-' +
          code('Instances') +
          ' סמנו את ' +
          code(INSTANCE_NAME) +
          ' ← ' +
          code('Connect') +
          ' ← הלשונית ' +
          code('Session Manager') +
          ' ← ' +
          code('Connect') +
          '. נפתח טרמינל בתוך השרת — בלי SSH, בלי מפתח ובלי פורט פתוח: החיבור עובר דרך ה-API של AWS, וההרשאה לו מגיעה מ-' +
          code(SSM_POLICY) +
          ' שבתפקיד.',
        'קודם ודאו שה-AWS CLI הותקן (ה-User data רץ ברקע בדקות הראשונות):',
      ],
      snippets: [
        { label: 'בדיקה שה-CLI מותקן', code: 'aws --version' },
        {
          label: 'מי אני? (ה-CLI משתמש במפתחות הזמניים של התפקיד)',
          code: 'aws sts get-caller-identity',
        },
        {
          label:
            'קריאת הקובץ הציבורי — החליפו את company-data-dana בשם הבאקט שלכם',
          code: `aws s3 cp s3://company-data-dana/${PUBLIC_KEY} -`,
        },
      ],
      hint:
        'ב-' +
        code('get-caller-identity') +
        ' תראו ' +
        code(`assumed-role/${ROLE_NAME}`) +
        ' — הוכחה שהשרת עובד עם התפקיד ולא עם מפתחות קבועים. ה-' +
        code('-') +
        ' בסוף פקודת ה-' +
        code('cp') +
        ' אומר "הדפס למסך במקום לשמור לקובץ". כל פקודה בטרמינל רצה בנפרד, אז הקלידו כל אחת בשורה משלה.',
      check: async (ctx) => {
        const { bucket, instanceId } = ctx.found;
        if (!bucket || !instanceId) return needEarlierSteps;
        const history = await commandHistory(ctx, instanceId);
        const tries = history.filter((c) => c.script.includes(PUBLIC_KEY));
        if (!tries.length) {
          return fail(
            'עוד לא הרצתם בשרת פקודה שקוראת את ' +
              code(PUBLIC_KEY) +
              '. התחברו ב-Session Manager והריצו את פקודת ה-' +
              code('aws s3 cp') +
              '.',
          );
        }
        const content = await readText(ctx, bucket, PUBLIC_KEY);
        const printed = tries.find(
          (c) =>
            c.status === 'Success' &&
            !DENIED.test(c.stderr) &&
            (content ? c.stdout.includes(content.slice(0, 80)) : true),
        );
        if (printed) {
          return ok(
            'השרת קרא את ' +
              code(PUBLIC_KEY) +
              ' עם המפתחות הזמניים של התפקיד — בלי אף מפתח שמור. 📄',
          );
        }
        return fail(await diagnose(ctx, instanceId, tries[0]));
      },
    },
    {
      id: 'deny-secret',
      title: 'מנסים לקרוא את הקובץ הסודי — וצריך להיחסם',
      body: [
        'עכשיו הרגע שבשבילו בנינו הכול: נניח שתוקף השתלט על האפליקציה. מה הוא יכול לעשות עם ההרשאות של השרת? בואו ננסה לקרוא את הקובץ הסודי, מאותו טרמינל:',
        'אתם אמורים לקבל שגיאה עם ' +
          code('403') +
          ' / ' +
          code('Forbidden') +
          ' (או ' +
          code('AccessDenied') +
          '). זו הצלחה! S3 בדק את המדיניות של התפקיד, לא מצא שום הצהרה שמתירה את ' +
          code(SECRET_KEY) +
          ', וחסם. זה נקרא Implicit Deny: ב-IAM, כל מה שלא הותר במפורש — אסור.',
      ],
      snippets: [
        {
          label: 'ניסיון לקרוא את הקובץ הסודי — החליפו את שם הבאקט',
          code: `aws s3 cp s3://company-data-dana/${SECRET_KEY} -`,
        },
      ],
      hint:
        'נסו גם ' +
        code('aws s3 ls s3://<שם-הבאקט>/') +
        ' — גם זה ייחסם, כי לא נתנו ' +
        code('s3:ListBucket') +
        '. השרת יכול לקרוא קובץ שהוא יודע את שמו, אבל לא לרשום מה יש בבאקט. בדיוק מה שהאפליקציה צריכה, ולא יותר.',
      check: async (ctx) => {
        const { bucket, instanceId, roleArn } = ctx.found;
        if (!bucket || !instanceId || !roleArn) return needEarlierSteps;
        const history = await commandHistory(ctx, instanceId);
        const tries = history.filter((c) => c.script.includes(SECRET_KEY));
        if (!tries.length) {
          return fail(
            'עוד לא ניסיתם לקרוא את ' +
              code(SECRET_KEY) +
              ' מהשרת. הריצו את הפקודה ב-Session Manager.',
          );
        }
        const secret = await readText(ctx, bucket, SECRET_KEY);
        const leaked = tries.find(
          (c) =>
            c.status === 'Success' &&
            !DENIED.test(c.stderr) &&
            (secret ? c.stdout.includes(secret.slice(0, 80)) : false),
        );
        if (leaked) {
          // Policies that deny it, yet the read went through: Floci isn't
          // enforcing IAM. Otherwise the policies themselves allow it.
          const decision = await simulate(
            ctx,
            roleArn,
            's3:GetObject',
            objectArn(bucket, SECRET_KEY),
          );
          return fail(
            decision === 'allowed'
              ? 'אוי — השרת הצליח לקרוא את הקובץ הסודי! המדיניות של התפקיד מתירה יותר מדי. חזרו לשלב 4, תקנו, ונסו שוב.'
              : 'השרת הצליח לקרוא את הקובץ הסודי, למרות שהמדיניות שלכם נכונה — כלומר Floci רץ בלי אכיפת הרשאות. חזרו לשלב 1, הפעילו את Floci מחדש עם הפקודה מהפאנל, ונסו שוב.',
          );
        }
        if (tries.some((c) => DENIED.test(c.stderr))) {
          return ok(
            'נחסם! גם אם מישהו ישתלט על השרת, הקבצים הסודיים מוגנים. זה הכוח של Least Privilege. 🔐',
          );
        }
        return fail(await diagnose(ctx, instanceId, tries[0]));
      },
    },
    {
      id: 'imds',
      bonus: true,
      title: 'מאיפה השרת מקבל את המפתחות?',
      body: [
        'לא שמרנו שום מפתח על השרת, ובכל זאת ה-CLI הצליח להתחבר. הסוד: Instance Metadata Service (IMDS) — שירות בכתובת המיוחדת ' +
          code('169.254.169.254') +
          ' שזמין רק מתוך השרת, ומחזיר לו מידע על עצמו, כולל המפתחות הזמניים של התפקיד.',
        'כי בחרנו ' +
          code('V2 only') +
          ', צריך קודם לבקש טוקן (בקשת ' +
          code('PUT') +
          '), ורק איתו לבקש את המפתחות. הפקודה למטה עושה את שניהם בשורה אחת. הריצו אותה ב-Session Manager:',
        'תראו ' +
          code('AccessKeyId') +
          ', ' +
          code('SecretAccessKey') +
          ', ' +
          code('Token') +
          ' ו-' +
          code('Expiration') +
          ' — המפתחות פגים תוך שעות ומתחדשים לבד. (בשרת אמיתי, אל תדפיסו אותם למסך!) נסו גם את הפקודה השנייה, בלי טוקן: תקבלו ' +
          code('401') +
          ' — IMDSv1 חסום.',
      ],
      snippets: [
        {
          label: 'IMDSv2: טוקן, ואז המפתחות של התפקיד',
          code: `TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 300") && curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/iam/security-credentials/${ROLE_NAME}`,
        },
        {
          label: 'IMDSv1 (בלי טוקן) — צריך להיחסם',
          code: 'curl -s -o /dev/null -w "%{http_code}\\n" http://169.254.169.254/latest/meta-data/iam/security-credentials/',
        },
      ],
      check: async (ctx) => {
        const { instanceId } = ctx.found;
        if (!instanceId) return needEarlierSteps;
        const history = await commandHistory(ctx, instanceId);
        const got = history.find(
          (c) =>
            c.script.includes('security-credentials') &&
            c.stdout.includes('AccessKeyId'),
        );
        if (got) {
          return ok(
            'ראיתם את המפתחות הזמניים שהשרת מקבל מ-IMDS — ככה תפקיד "מגיע" לשרת. 🔑',
          );
        }
        const tried = history.find((c) =>
          c.script.includes('security-credentials'),
        );
        return fail(
          tried
            ? 'הפקודה רצה אבל לא החזירה מפתחות. ודאו שהעתקתם את פקודת ה-IMDSv2 במלואה (כולל ה-' +
                code('TOKEN') +
                '), ושהתפקיד מחובר לשרת.'
            : 'הריצו ב-Session Manager את פקודת ה-IMDSv2.',
        );
      },
    },
    {
      id: 'quiz',
      title: 'שאלות בסגנון מבחן SAA',
      body: [
        'מה שבניתם כאן מופיע הרבה במבחן AWS Solutions Architect Associate. ענו על השאלות — אחרי כל תשובה תראו אם צדקתם ולמה.',
      ],
      quiz: QUIZ,
      check: async (ctx) => {
        const answered = QUIZ.filter((q) => ctx.answers[q.id]);
        const wrong = answered.filter((q) => ctx.answers[q.id] !== q.answer);
        if (answered.length < QUIZ.length) {
          return fail(`עניתם על ${answered.length} מתוך ${QUIZ.length} שאלות.`);
        }
        if (wrong.length) {
          return fail(
            wrong.length === 1
              ? 'יש תשובה אחת שגויה — נסו אותה שוב.'
              : `יש ${wrong.length} תשובות שגויות — נסו אותן שוב.`,
          );
        }
        return ok('כל התשובות נכונות! אתם מוכנים לשאלות האלה במבחן. 🎓');
      },
    },
  ],
};
