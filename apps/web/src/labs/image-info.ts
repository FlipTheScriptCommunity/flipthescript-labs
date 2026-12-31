import {
  GetBucketLocationCommand,
  GetBucketNotificationConfigurationCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { GetFunctionCommand } from '@aws-sdk/client-lambda';
import { FilterLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';
import { getImageInfo } from '@/lib/image-header';
import type { CheckContext, CheckResult, LabDefinition } from './types';

// The "image details" lab: S3 → Lambda. Uploading an image to uploads/ in a
// bucket triggers the image-info function, which reads the image's type and
// dimensions from its header and writes them as JSON to processed/.
//
// Fixed names keep the checks simple and the instructions concrete.
const BUCKET_PREFIX = 'photos-';
const FUNCTION_NAME = 'image-info';
const REGION = 'us-east-1';
const UPLOADS = 'uploads/';
const PROCESSED = 'processed/';
const REJECTED = 'rejected/';
const IMAGE_KEY = /\.(png|jpe?g|gif)$/i;

const code = (text: string) => '`' + text + '`';
const ok = (message: string): CheckResult => ({ ok: true, message });
const fail = (message: string): CheckResult => ({ ok: false, message });
const needEarlierSteps = fail('קודם השלימו את השלבים הקודמים.');

const fileName = (key: string) => key.split('/').pop() || key;

// "Doesn't exist (yet)": by error name, or a bare 404 from any service.
const notFound = (e: unknown) =>
  (e as Error).name === 'ResourceNotFoundException' ||
  (e as { $metadata?: { httpStatusCode?: number } }).$metadata
    ?.httpStatusCode === 404;

async function listKeys(ctx: CheckContext, bucket: string, prefix: string) {
  const res = await ctx.s3.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix }),
  );
  return (res.Contents || [])
    .filter((o) => o.Key && !o.Key.endsWith('/'))
    .sort(
      (a, b) =>
        (b.LastModified?.getTime() ?? 0) - (a.LastModified?.getTime() ?? 0),
    )
    .map((o) => o.Key as string);
}

// A bucket's region: HeadBucket reports it in a header; GetBucketLocation
// reports it in the body (empty meaning us-east-1). null when neither says.
async function bucketRegion(
  ctx: CheckContext,
  bucket: string,
  listed?: string,
) {
  if (listed) return listed;
  const head = await ctx.s3
    .send(new HeadBucketCommand({ Bucket: bucket }))
    .catch(() => null);
  if (head?.BucketRegion) return head.BucketRegion;
  const loc = await ctx.s3
    .send(new GetBucketLocationCommand({ Bucket: bucket }))
    .catch(() => null);
  return loc ? loc.LocationConstraint || REGION : null;
}

async function readObject(ctx: CheckContext, bucket: string, key: string) {
  try {
    const res = await ctx.s3.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    return res.Body ? await res.Body.transformToByteArray() : null;
  } catch {
    return null;
  }
}

// ---- the code students paste into the Lambda console ------------------------
// Plain strings (no template literals inside) so they read exactly as shown.

const LOG_EVENT_CODE = [
  'export const handler = async (event) => {',
  '  console.log(JSON.stringify(event, null, 2));',
  '  return { ok: true };',
  '};',
  '',
].join('\n');

const GET_IMAGE_INFO = [
  '// Reads the image type and size straight from the first bytes of the file —',
  '// no image library needed. Supports PNG, GIF and JPEG.',
  'function getImageInfo(b) {',
  '  if (!b || b.length < 10) return null; // empty or too short to be an image',
  '  // PNG: 8-byte signature, then the IHDR chunk with width and height',
  '  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {',
  '    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);',
  "    return { type: 'png', width: view.getUint32(16), height: view.getUint32(20) };",
  '  }',
  '  // GIF: "GIF8", then width and height as little-endian 16-bit numbers',
  '  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {',
  "    return { type: 'gif', width: b[6] | (b[7] << 8), height: b[8] | (b[9] << 8) };",
  '  }',
  '  // JPEG: walk the segments until a "start of frame" (SOF) marker',
  '  if (b[0] === 0xff && b[1] === 0xd8) {',
  '    let i = 2;',
  '    while (i + 8 < b.length) {',
  '      if (b[i] !== 0xff) { i++; continue; }',
  '      const marker = b[i + 1];',
  '      if (marker === 0xff) { i++; continue; }',
  '      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {',
  "        return { type: 'jpeg', height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };",
  '      }',
  '      i += 2 + ((b[i + 2] << 8) | b[i + 3]);',
  '    }',
  '  }',
  '  return null;',
  '}',
  '',
].join('\n');

const ARN_PLACEHOLDER = 'PASTE-YOUR-BUCKET-ARN-HERE';

// The whole function; the student only fills in BUCKET_ARN.
const imageInfoCode = (arn: string) =>
  [
    "import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';",
    '',
    '// 👇 Paste your bucket ARN here (S3 → your bucket → Properties), between the quotes',
    `const BUCKET_ARN = '${arn}';`,
    '',
    '// An S3 ARN is "arn:aws:s3:::" followed by the bucket name',
    "const OUTPUT_BUCKET = BUCKET_ARN.split(':::')[1];",
    '',
    '// No endpoint or keys here: inside Lambda, the SDK finds them by itself —',
    '// on real AWS, and on Floci too.',
    'const s3 = new S3Client({});',
    '',
    'export const handler = async (event) => {',
    "  if (!BUCKET_ARN.startsWith('arn:aws:s3:::')) {",
    "    console.log('BUCKET_ARN is not set: paste your bucket ARN, then Deploy');",
    '    return;',
    '  }',
    '  for (const record of event.Records) {',
    '    // Which file was uploaded — S3 tells us in the event',
    '    const bucket = record.s3.bucket.name;',
    '    // S3 sends the key URL-encoded (a space arrives as "+")',
    "    const key = decodeURIComponent(record.s3.object.key.replace(/\\+/g, ' '));",
    '',
    '    // 1. Read the image from S3',
    '    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));',
    '    const bytes = await res.Body.transformToByteArray();',
    '',
    '    // 2. Work out its type and size',
    '    const info = getImageInfo(bytes);',
    '    console.log(key, info);',
    '',
    '    // 3. Save the details as JSON in processed/',
    '    await s3.send(new PutObjectCommand({',
    '      Bucket: OUTPUT_BUCKET,',
    "      Key: 'processed/' + key.split('/').pop() + '.json',",
    '      Body: JSON.stringify({ key, ...info, bytes: bytes.length }, null, 2),',
    "      ContentType: 'application/json',",
    '    }));',
    '  }',
    '};',
    '',
    GET_IMAGE_INFO,
  ].join('\n');

const IMAGE_INFO_SKELETON = imageInfoCode(ARN_PLACEHOLDER);

const REJECT_SOLUTION = [
  "import { S3Client, GetObjectCommand, PutObjectCommand, CopyObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';",
  '',
  'const s3 = new S3Client({});',
  '',
  'export const handler = async (event) => {',
  '  for (const record of event.Records) {',
  '    const bucket = record.s3.bucket.name;',
  "    const key = decodeURIComponent(record.s3.object.key.replace(/\\+/g, ' '));",
  "    const name = key.split('/').pop();",
  '',
  '    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));',
  '    const bytes = await res.Body.transformToByteArray();',
  '    const info = getImageInfo(bytes);',
  '',
  '    if (!info) {',
  '      // Not an image: S3 has no "move" — copy it to rejected/, then delete it',
  '      await s3.send(new CopyObjectCommand({',
  '        Bucket: bucket,',
  "        CopySource: bucket + '/' + encodeURIComponent(key),",
  "        Key: 'rejected/' + name,",
  '      }));',
  '      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));',
  "      console.log('Rejected', key);",
  '      continue;',
  '    }',
  '',
  '    await s3.send(new PutObjectCommand({',
  '      Bucket: bucket,',
  "      Key: 'processed/' + name + '.json',",
  '      Body: JSON.stringify({ key, ...info, bytes: bytes.length }, null, 2),',
  "      ContentType: 'application/json',",
  '    }));',
  '  }',
  '};',
  '',
  GET_IMAGE_INFO,
].join('\n');

// ---- the lab ---------------------------------------------------------------

export const imageInfoLab: LabDefinition = {
  id: 'image-info',
  cli: {
    intro:
      'כל מה שבניתם בקונסולה קיים באמת — ואפשר לראות אותו גם מהטרמינל, עם ה-AWS CLI. בעולם האמיתי ככה עובדים רוב הזמן: פקודות וסקריפטים, לא קליקים. הריצו את הפקודות האלה בטרמינל (ב-Windows — בטרמינל של WSL):',
    commands: [
      {
        label: 'כל הקבצים בבאקט — התמונות ב-uploads/ והתוצאות ב-processed/:',
        aws: 's3 ls s3://{bucket}/ --recursive',
      },
      {
        label: 'התוצאה שהפונקציה כתבה (JSON עם פרטי התמונה):',
        aws: 's3 cp s3://{bucket}/{processedKey} -',
      },
      {
        label: 'הפונקציה — רק השדות שמעניינים אותנו, בעזרת --query:',
        aws: `lambda get-function-configuration --function-name ${FUNCTION_NAME} --query "{Runtime:Runtime,Handler:Handler,State:State,Memory:MemorySize}" --output table`,
      },
      {
        label: 'הטריגר: מה S3 מפעיל כשמגיע קובץ חדש:',
        aws: 's3api get-bucket-notification-configuration --bucket {bucket}',
      },
      {
        label: 'הלוגים של הפונקציה מהשעה האחרונה — מה שראיתם ב-Monitor:',
        aws: `logs tail /aws/lambda/${FUNCTION_NAME} --since 1h`,
      },
    ],
  },
  completeMessage:
    'בניתם מערכת Serverless אמיתית: S3 מפעיל Lambda, והיא מעבדת כל תמונה לבד.',
  tasks: [
    {
      id: 'bucket',
      title: 'יוצרים באקט לתמונות',
      body: [
        'בקונסולת S3 צרו באקט ששמו מתחיל ב-`photos-` (למשל `photos-<השם-שלכם>`), באזור `us-east-1`.',
      ],
      hint: 'שם של באקט חייב להיות ייחודי בכל AWS — לכן מוסיפים לו משהו אישי. והאזור חשוב: הפונקציה תהיה ב-`us-east-1`, וטריגר של S3 עובד רק בתוך אותו אזור.',
      async check(ctx) {
        const { Buckets = [] } = await ctx.s3.send(new ListBucketsCommand({}));
        const candidates = Buckets.filter((b) =>
          b.Name?.startsWith(BUCKET_PREFIX),
        );
        if (!candidates.length) {
          return fail('לא נמצא באקט ששמו מתחיל ב-' + code(BUCKET_PREFIX) + '.');
        }
        const regions = await Promise.all(
          candidates.map((b) =>
            bucketRegion(ctx, b.Name as string, b.BucketRegion),
          ),
        );
        // Prefer a bucket known to be in us-east-1; accept one whose region
        // can't be determined rather than fail the student on our account.
        const pick =
          candidates.findIndex((_, i) => regions[i] === REGION) >= 0
            ? candidates.findIndex((_, i) => regions[i] === REGION)
            : regions.findIndex((r) => r === null);
        if (pick >= 0) {
          const name = candidates[pick].Name as string;
          ctx.found.bucket = name;
          return ok('נמצא הבאקט ' + code(name) + ' ב-' + code(REGION) + '.');
        }
        return fail(
          'הבאקט ' +
            code(candidates[0].Name as string) +
            ' נמצא ב-' +
            code(regions[0] as string) +
            ', לא ב-' +
            code(REGION) +
            '. צרו באקט חדש באזור ' +
            code(REGION) +
            '.',
        );
      },
    },
    {
      id: 'function',
      title: 'יוצרים פונקציית Lambda',
      body: [
        'בקונסולת Lambda צרו פונקציה בשם `image-info`, עם `Node.js 22.x`.',
        'בלשונית `Code` החליפו את קוד ברירת המחדל בקוד הזה ולחצו `Deploy`. כרגע הפונקציה רק מדפיסה את האירוע שהיא מקבלת — ככה נראה בדיוק מה S3 שולח לה. בשלב 5 נחליף אותו בקוד האמיתי.',
      ],
      snippets: [{ label: 'הקוד (index.mjs):', code: LOG_EVENT_CODE }],
      async check(ctx) {
        try {
          const { Configuration: c } = await ctx.lambda.send(
            new GetFunctionCommand({ FunctionName: FUNCTION_NAME }),
          );
          if (!c?.Runtime?.startsWith('nodejs')) {
            return fail(
              'הפונקציה ' +
                code(FUNCTION_NAME) +
                ' קיימת, אבל לא ב-Node.js. צרו אותה מחדש עם ' +
                code('Node.js 22.x') +
                '.',
            );
          }
          ctx.found.functionArn = c.FunctionArn ?? '';
          return ok('נמצאה הפונקציה ' + code(FUNCTION_NAME) + '.');
        } catch (e) {
          if (notFound(e)) {
            return fail('לא נמצאה פונקציה בשם ' + code(FUNCTION_NAME) + '.');
          }
          throw e;
        }
      },
    },
    {
      id: 'trigger',
      title: 'מחברים טריגר מ-S3',
      body: [
        'בדף הפונקציה לחצו `Add trigger`, בחרו `S3` ואת הבאקט שלכם, אירוע `All object create events`, ו-Prefix: `uploads/`.',
        'מעכשיו, כל קובץ שיעלה לתיקייה `uploads/` יפעיל את הפונקציה.',
      ],
      hint: 'למה `uploads/`? הפונקציה תכתוב קבצים לאותו באקט (ל-`processed/`). בלי Prefix, כל קובץ שהיא כותבת היה מפעיל אותה שוב — לולאה אינסופית שמנפחת את החשבון. זו טעות אמיתית ויקרה, ובגללה הקונסולה מבקשת לאשר את תיבת "Recursive invocation".',
      async check(ctx) {
        const { bucket, functionArn } = ctx.found;
        if (!bucket || !functionArn) return needEarlierSteps;
        const conf = await ctx.s3.send(
          new GetBucketNotificationConfigurationCommand({ Bucket: bucket }),
        );
        const mine = (conf.LambdaFunctionConfigurations || []).filter(
          (l) => l.LambdaFunctionArn === functionArn,
        );
        if (!mine.length) {
          return fail(
            'לבאקט ' +
              code(bucket) +
              ' עדיין אין טריגר שמפעיל את ' +
              code(FUNCTION_NAME) +
              '.',
          );
        }
        const onCreate = mine.filter((l) =>
          (l.Events || []).some((e) => e.startsWith('s3:ObjectCreated')),
        );
        if (!onCreate.length) {
          return fail(
            'הטריגר קיים, אבל לא על יצירת קבצים. בחרו ' +
              code('All object create events') +
              '.',
          );
        }
        const prefixOf = (l: (typeof onCreate)[number]) =>
          l.Filter?.Key?.FilterRules?.find(
            (r) => r.Name?.toLowerCase() === 'prefix',
          )?.Value;
        if (!onCreate.some((l) => prefixOf(l) === UPLOADS)) {
          return fail(
            'הטריגר קיים, אבל בלי Prefix ' +
              code(UPLOADS) +
              '. בלעדיו, הקבצים שהפונקציה תכתוב יפעילו אותה שוב ושוב (ראו רמז). הוסיפו טריגר עם ה-Prefix.',
          );
        }
        return ok(
          'הבאקט מפעיל את ' +
            code(FUNCTION_NAME) +
            ' על כל קובץ חדש ב-' +
            code(UPLOADS) +
            '.',
        );
      },
    },
    {
      id: 'first-run',
      title: 'מעלים תמונה ורואים שהפונקציה רצה',
      body: [
        'עברו לקונסולת S3, פתחו את הבאקט והעלו תמונה (PNG, JPEG או GIF) עם Key prefix: `uploads/`.',
        'חזרו לפונקציה ופתחו את לשונית `Monitor` — שם תראו את האירוע ש-S3 שלח: שם הבאקט, שם הקובץ והגודל שלו. אף אחד לא לחץ על `Test` — הפונקציה רצה לבד.',
      ],
      hint: 'הריצה הראשונה של פונקציה יכולה לקחת עד דקה — Floci מוריד את סביבת ההרצה של Node.js. אם אחרי דקה עדיין אין לוגים, לחצו `Refresh` ב-Monitor.',
      async check(ctx) {
        const { bucket } = ctx.found;
        if (!bucket) return needEarlierSteps;
        const images = (await listKeys(ctx, bucket, UPLOADS)).filter((k) =>
          IMAGE_KEY.test(k),
        );
        if (!images.length) {
          return fail('עוד אין תמונה ב-' + code(bucket + '/' + UPLOADS) + '.');
        }
        try {
          const res = await ctx.logs.send(
            new FilterLogEventsCommand({
              logGroupName: '/aws/lambda/' + FUNCTION_NAME,
              startTime: Date.now() - 24 * 60 * 60 * 1000,
            }),
          );
          if (
            (res.events || []).some((e) => e.message?.includes('ObjectCreated'))
          ) {
            return ok('הפונקציה רצה לבד וקיבלה את האירוע מ-S3. 🎉');
          }
          return fail(
            'הפונקציה רצה, אבל בלוגים אין אירוע מ-S3. ודאו שעשיתם ' +
              code('Deploy') +
              ' לקוד שמדפיס את האירוע (שלב 2), והעלו תמונה נוספת.',
          );
        } catch (e) {
          if (notFound(e)) {
            return fail(
              'לפונקציה עוד אין לוגים — היא לא רצה. ודאו שהתמונה הועלתה ל-' +
                code(UPLOADS) +
                ' ושהטריגר מחובר. הריצה הראשונה יכולה לקחת עד דקה.',
            );
          }
          throw e;
        }
      },
    },
    {
      id: 'image-info',
      title: 'כותבים את פרטי התמונה',
      body: [
        'עכשיו הקוד האמיתי: הפונקציה תקרא את התמונה, תזהה את הסוג והמידות שלה, ותשמור אותם כקובץ JSON בתיקייה `processed/`. הקוד כבר כתוב — חסר בו רק דבר אחד: לאיזה באקט לשמור את התוצאה.',
        'בקונסולת S3, היכנסו לבאקט שלכם ← לשונית `Properties`, והעתיקו את ה-`Amazon Resource Name (ARN)`. ARN הוא ה"כתובת" הייחודית של כל משאב ב-AWS — כך שירותים מזהים זה את זה. של באקט הוא נראה כך: `arn:aws:s3:::photos-dana`.',
        'העתיקו את הקוד שלמטה והדביקו אותו בלשונית `Code` של הפונקציה, במקום הקוד שכבר יש שם. אחר כך הדביקו את ה-ARN בשורה `BUCKET_ARN`, במקום `PASTE-YOUR-BUCKET-ARN-HERE` (בין הגרשיים).',
        'לחצו `Deploy` והעלו תמונה חדשה ל-`uploads/`. אחרי כמה שניות תופיע בבאקט תיקייה `processed/`, ובה קובץ JSON עם פרטי התמונה. אפשר לפתוח אותו עם `Open`.',
      ],
      snippets: [{ label: 'הקוד (index.mjs):', code: IMAGE_INFO_SKELETON }],
      hint: 'סקרנים מה הקוד עושה? שלושה צעדים, מסומנים בהערות 1-2-3: קורא את התמונה מ-S3 (`GetObjectCommand`), מחשב את הסוג והמידות (`getImageInfo`, בסוף הקוד), ושומר JSON חדש (`PutObjectCommand`). ואם משהו לא עובד: אחרי כל שינוי בקוד צריך `Deploy`, ואז להעלות תמונה חדשה.',
      solution: {
        label: 'כך נראית השורה עם ARN (עם שם הבאקט שלכם):',
        code: "const BUCKET_ARN = 'arn:aws:s3:::photos-dana';",
      },
      async check(ctx) {
        const { bucket } = ctx.found;
        if (!bucket) return needEarlierSteps;
        const images = (await listKeys(ctx, bucket, UPLOADS))
          .filter((k) => IMAGE_KEY.test(k))
          .slice(0, 10);
        let lastProblem = '';
        for (const key of images) {
          const outKey = PROCESSED + fileName(key) + '.json';
          const out = await readObject(ctx, bucket, outKey);
          if (!out) continue;
          let written: { type?: string; width?: number; height?: number };
          try {
            written = JSON.parse(new TextDecoder().decode(out));
          } catch {
            lastProblem =
              'הקובץ ' + code(outKey) + ' קיים, אבל הוא לא JSON תקין.';
            continue;
          }
          const image = await readObject(ctx, bucket, key);
          const expected = image && getImageInfo(image);
          if (!expected) continue; // a format our parser doesn't cover
          if (
            written.type === expected.type &&
            written.width === expected.width &&
            written.height === expected.height
          ) {
            ctx.found.processedKey = outKey;
            return ok(
              code(outKey) +
                ': ' +
                expected.type +
                ', ' +
                expected.width +
                '×' +
                expected.height +
                ' — בדיוק כמו בתמונה. הפונקציה עובדת! 🎉',
            );
          }
          lastProblem =
            'ב-' +
            code(outKey) +
            ' כתוב ' +
            code(
              JSON.stringify({
                type: written.type,
                width: written.width,
                height: written.height,
              }),
            ) +
            ', אבל התמונה היא ' +
            code(JSON.stringify(expected)) +
            '.';
        }
        if (lastProblem) return fail(lastProblem);
        // Nothing written: the function's latest log lines usually say why.
        const logs = await ctx.logs
          .send(
            new FilterLogEventsCommand({
              logGroupName: '/aws/lambda/' + FUNCTION_NAME,
              startTime: Date.now() - 60 * 60 * 1000,
            }),
          )
          .then((r) => (r.events || []).map((e) => e.message || '').join('\n'))
          .catch(() => '');
        const recent = logs.slice(-4000);
        if (recent.includes('BUCKET_ARN is not set')) {
          return fail(
            'הפונקציה רצה, אבל ה-ARN עוד לא הודבק: בשורה ' +
              code('BUCKET_ARN') +
              ' עדיין כתוב ' +
              code(ARN_PLACEHOLDER) +
              '. הדביקו את ה-ARN מ-' +
              code('Properties') +
              ' של הבאקט, ' +
              code('Deploy') +
              ', והעלו תמונה חדשה.',
          );
        }
        if (/NoSuchBucket|specified bucket does not exist/i.test(recent)) {
          return fail(
            'הפונקציה ניסתה לשמור לבאקט שלא קיים — כנראה יש טעות ב-ARN. העתיקו אותו שוב מ-' +
              code('Properties') +
              ' (הוא צריך להיות בדיוק ' +
              code('arn:aws:s3:::' + bucket) +
              '), ' +
              code('Deploy') +
              ', והעלו תמונה חדשה.',
          );
        }
        if (/SyntaxError/.test(recent)) {
          return fail(
            'יש שגיאת תחביר בקוד (' +
              code('SyntaxError') +
              ') — כנראה נמחק גרש או סוגר כשהדבקתם את ה-ARN. ודאו שהשורה נראית כך: ' +
              code(`const BUCKET_ARN = 'arn:aws:s3:::${bucket}';`) +
              '.',
          );
        }
        return fail(
          'עוד לא נמצא קובץ ב-' +
            code(PROCESSED) +
            ' לאף תמונה ב-' +
            code(UPLOADS) +
            '. ודאו שהדבקתם את הקוד ואת ה-ARN ולחצתם ' +
            code('Deploy') +
            ', ואז העלו תמונה חדשה — הפונקציה מטפלת רק בקבצים שמועלים אחרי ה-Deploy.',
        );
      },
    },
    {
      id: 'reject',
      bonus: true,
      title: 'דוחים קבצים שאינם תמונה',
      body: [
        'מערכות אמיתיות בודקות מה המשתמשים מעלים. כשהקובץ אינו תמונה (`getImageInfo` מחזירה `null`), העבירו אותו ל-`rejected/` במקום לכתוב JSON.',
        'ב-S3 אין "העברה": מעתיקים (`CopyObjectCommand`) ואז מוחקים (`DeleteObjectCommand`). נסו עם קובץ טקסט.',
      ],
      hint: 'אל תשכחו להוסיף את הפקודות החדשות ל-`import` בראש הקובץ.',
      solution: { label: 'פתרון מלא:', code: REJECT_SOLUTION },
      async check(ctx) {
        const { bucket } = ctx.found;
        if (!bucket) return needEarlierSteps;
        const rejected = await listKeys(ctx, bucket, REJECTED);
        if (!rejected.length) {
          return fail('עוד אין קבצים ב-' + code(REJECTED) + '.');
        }
        const uploads = new Set(await listKeys(ctx, bucket, UPLOADS));
        const moved = rejected.find((k) => !uploads.has(UPLOADS + fileName(k)));
        if (!moved) {
          return fail(
            'הקובץ הועתק ל-' +
              code(REJECTED) +
              ', אבל עדיין נמצא גם ב-' +
              code(UPLOADS) +
              ' — חסרה המחיקה.',
          );
        }
        return ok(code(moved) + ' נדחה והועבר. 👏');
      },
    },
  ],
};
