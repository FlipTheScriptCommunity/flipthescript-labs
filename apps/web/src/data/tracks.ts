export interface Guide {
  id: string;
  title: string;
  summary: string;
  /**
   * Path (under /public) to a self-contained static guide experience, e.g. a
   * pre-built interactive simulator. When set, the guide page embeds it in an
   * iframe instead of rendering the "coming soon" placeholder. Kept isolated
   * from the site's own RTL/dark theme on purpose — see
   * apps/web/guides/<guideId>/README.md for the source of the embedded bundle.
   */
  embedPath?: string;
  /**
   * The embedded guide can mirror what the student creates into Floci
   * running on their machine; shows the "real mode" panel on the guide page.
   * See src/lib/floci.ts.
   */
  floci?: boolean;
  /**
   * Short, plain-language paragraphs (Hebrew) explaining what the guide is
   * about and what students will practice. Rendered on the guide page above
   * the embedded content.
   */
  about?: string[];
}

/** A console a lab embeds: one of the track's guides, opened in lab mode. */
export interface LabConsole {
  id: string;
  label: string;
  /** The guide's bundle, with ?mode=lab (no guided tour inside the lab). */
  embedPath: string;
}

/**
 * Runs a lab in the student's own GitHub Codespace (free monthly quota) with
 * Floci inside it, instead of on their machine. The lab's sources, tasks and
 * checks live in the repo's top-level labs/ folder — see labs/README.md.
 */
export interface LabCodespace {
  /** "owner/repo" — must be public so usage bills the student, not us. */
  repo: string;
  /** Branch to open; omitted means the repo's default branch. */
  ref?: string;
  /** Dev container config inside the repo, for repos with several labs. */
  devcontainerPath?: string;
  /** AWS services the lab covers, shown on its card. */
  services: string[];
  /** Challenge titles (Hebrew), listed on the lab page in order. */
  challenges: string[];
}

/**
 * A hands-on lab (מעבדה): a multi-service challenge run against the
 * student's local Floci, with automatic checks of the real resources. The
 * tasks and their checks live in code — src/labs/<labId>.ts. A lab with
 * `codespace` set runs in a terminal in GitHub Codespaces instead.
 */
export interface Lab {
  id: string;
  title: string;
  summary: string;
  /** Short Hebrew paragraphs shown above the workspace. */
  about?: string[];
  /** The consoles the student switches between while working. */
  consoles: LabConsole[];
  /** When set, the page shows "Open lab" instead of the console workspace. */
  codespace?: LabCodespace;
}

/**
 * A learning track: step-by-step guides (הדרכות), the setup they need, and
 * hands-on labs (מעבדות) — multi-service challenges run against a local
 * Floci environment and checked automatically.
 */
export interface Track {
  id: string;
  title: string;
  description: string;
  /** Step-by-step guides, one per service. */
  guides: Guide[];
  /** Environment setup guides — the prerequisites for the track's labs. */
  setup: Guide[];
  labs: Lab[];
}

export const tracks: Track[] = [
  {
    id: 'aws-foundations',
    title: 'יסודות AWS',
    description:
      'הכירו את שירותי הליבה של AWS ובנו בסיס מעשי לענן — מחישוב ורשת ועד אבטחה וניהול משאבים.',
    guides: [
      {
        id: 'ec2',
        title: 'EC2',
        summary: 'הדרכה מעשית להקמה, חיבור וניהול של מכונות וירטואליות ב-EC2.',
        embedPath: '/guides/ec2/index.html',
        floci: true,
        about: [
          'EC2 (‏Elastic Compute Cloud) הוא אחד השירותים המרכזיים ביותר ב-AWS. הוא מאפשר להקים ולהפעיל שרתים וירטואליים בענן ("מכונות" או Instances) תוך דקות, בלי לקנות או להחזיק חומרה פיזית משלכם. כמעט כל שירות שדורש שרת שרץ ברקע — מאתרי אינטרנט ועד מודלים של AI — בסופו של דבר רץ על מכונות מהסוג הזה.',
          'בהדרכה האינטראקטיבית הזו תתרגלו את תהליך יצירת מכונת EC2 בדיוק כפי שהוא נראה במסוף האמיתי של AWS: בחירת מערכת הפעלה (AMI), סוג מכונה, מפתח התחברות, הגדרות רשת ואבטחה, ונפח אחסון. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב, כך שאפשר ללמוד תוך כדי עשייה — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
      {
        id: 's3',
        title: 'S3',
        summary: 'הדרכה מעשית ליצירת דלי אחסון ב-S3 והעלאת קובץ ראשון אליו.',
        embedPath: '/guides/s3/index.html',
        floci: true,
        about: [
          'S3 (‏Simple Storage Service) הוא שירות אחסון האובייקטים של AWS — המקום שבו שומרים קבצים (תמונות, גיבויים, לוגים, אתרים סטטיים ועוד) בענן, בלי להגביל כמות או לנהל שרתים משלכם. כל קובץ נשמר בתוך "דלי" (Bucket) שאתם יוצרים, עם שם ייחודי גלובלית ואזור משלו.',
          'בהדרכה האינטראקטיבית הזו תתרגלו את תהליך יצירת דלי S3 בדיוק כפי שהוא נראה במסוף האמיתי של AWS: שם הדלי והאזור, בעלות על אובייקטים, חסימת גישה ציבורית, ניהול גרסאות, תגיות והצפנת ברירת מחדל. לאחר יצירת הדלי תעלו אליו קובץ ראשון ותראו את פרטי האובייקט שנוצר. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
      {
        id: 'vpc',
        title: 'VPC',
        summary:
          'הדרכה מעשית ליצירת רשת וירטואלית (VPC) עם תת-רשתות, שערי אינטרנט ו-NAT.',
        embedPath: '/guides/vpc/index.html',
        about: [
          'VPC (‏Virtual Private Cloud) היא הרשת הפרטית והמבודדת שבתוכה רצים כמעט כל המשאבים שלכם ב-AWS — מכונות EC2, מסדי נתונים ועוד. בתוך VPC מחלקים את טווח הכתובות לתת-רשתות (Subnets) הפרוסות על פני אזורי זמינות שונים, וקובעים אילו מהן מחוברות לאינטרנט ("ציבוריות") ואילו מבודדות ממנו ("פרטיות").',
          'בהדרכה האינטראקטיבית הזו תתרגלו את תהליך יצירת VPC בדיוק כפי שהוא נראה במסוף האמיתי של AWS, כולל האפשרות המורחבת "VPC and more": טווח כתובות (CIDR), מספר אזורי זמינות ותת-רשתות, שערי NAT, נקודות קצה (VPC Endpoints) והגדרות DNS — עם מפה חזותית חיה שמתעדכנת בזמן אמת ומראה בדיוק מה ייווצר. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
      {
        id: 'iam',
        title: 'IAM',
        summary:
          'הדרכה מעשית ליצירת משתמש IAM, מתן הרשאות ובדיקה של מה שמותר לו לעשות.',
        embedPath: '/guides/iam/index.html',
        floci: true,
        about: [
          'IAM (‏Identity and Access Management) הוא השירות שקובע מי יכול להיכנס לחשבון ה-AWS שלכם ומה מותר לו לעשות בו. כל פעולה ב-AWS — הקמת שרת, קריאת קובץ מ-S3 או מחיקת מסד נתונים — נבדקת מול הרשאות IAM, ולכן זה אחד השירותים החשובים ביותר להבין, במיוחד בכל מה שקשור לאבטחה.',
          'בהדרכה האינטראקטיבית הזו תתרגלו את יצירת משתמש IAM בדיוק כפי שהיא נראית במסוף האמיתי של AWS: שם משתמש וגישה לקונסולה, מתן הרשאות דרך קבוצות או מדיניות (Policies), ובדיקה לפני יצירה. לאחר מכן תשתמשו בסימולטור הרשאות כדי לבדוק אילו פעולות המשתמש רשאי לבצע, ותראו איך הוספה והסרה של הרשאות משנות את התוצאה. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
      {
        id: 'rds',
        title: 'RDS',
        summary: 'הדרכה מעשית להקמת מסד נתונים מנוהל ב-RDS והתחברות אליו.',
        embedPath: '/guides/rds/index.html',
        about: [
          'RDS (‏Relational Database Service) הוא שירות מסדי הנתונים הרלציוניים המנוהלים של AWS. במקום להתקין ולתחזק בעצמכם MySQL או PostgreSQL על שרת, RDS דואג לחומרה, לגיבויים, לעדכוני אבטחה ולזמינות גבוהה — ואתם רק מתחברים ועובדים עם הנתונים.',
          'בהדרכה האינטראקטיבית הזו תתרגלו את יצירת מסד נתונים ב-RDS בדיוק כפי שהיא נראית במסוף האמיתי של AWS: בחירת מנוע ותבנית, זמינות (Multi-AZ), פרטי התחברות, גודל המכונה והאחסון, הגדרות רשת וגישה, גיבויים והצפנה — עם הערכת עלות חודשית שמתעדכנת בזמן אמת. לאחר היצירה תראו את כתובת ההתחברות (Endpoint) ואת הפקודה שמתחברת אל מסד הנתונים. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
      {
        id: 'lambda',
        title: 'Lambda',
        summary: 'הדרכה מעשית ליצירת פונקציית Lambda, כתיבת קוד והרצת בדיקה.',
        embedPath: '/guides/lambda/index.html',
        floci: true,
        about: [
          'Lambda הוא שירות המחשוב ללא שרתים (Serverless) של AWS: כותבים פונקציה, ו-AWS מריץ אותה רק כשמשהו מפעיל אותה — בקשת HTTP, קובץ שהועלה ל-S3, הודעה בתור ועוד. אין שרת לנהל, ומשלמים רק על זמן הריצה בפועל.',
          'בהדרכה האינטראקטיבית הזו תיצרו פונקציית Lambda בדיוק כפי שזה נראה במסוף האמיתי של AWS: שם, שפת תכנות (Runtime), ארכיטקטורה ותפקיד הרשאות. לאחר מכן תשנו את הקוד, תפרסו אותו (Deploy) ותריצו אותו עם אירוע בדיקה — והקוד באמת רץ, ישירות בדפדפן שלכם, ומחזיר תשובה ולוגים כמו ב-AWS. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
        ],
      },
    ],
    setup: [
      {
        id: 'floci-intro',
        title: 'Floci: ענן על המחשב שלכם',
        summary:
          'הכירו את Floci — שרת מקומי שמחקה את AWS ומאפשר לפתח מהר ובחינם.',
        embedPath: '/guides/floci-intro/index.html',
        about: [
          '"ענן" זה בסך הכול מחשבים של מישהו אחר, רחוקים. Floci מריץ עותק קטן שלהם — אצלכם. עם כמה שורות קוד תוכלו להפעיל שירותים של AWS בלי עלות, בלי לבזבז זמן ובלי לדאוג מחיוב לא צפוי בכרטיס האשראי.',
          'בהדרכה הזו תלמדו להפעיל את Floci בעזרת Docker, להפנות את פקודות ה-AWS CLI שלכם אל השרת המקומי, ולפתח ולבדוק יישומי ענן בלי סיכון.',
        ],
      },
    ],
    labs: [
      {
        id: 'image-info',
        title: 'פרטי תמונה אוטומטיים עם S3 ו-Lambda',
        summary:
          'מעלים תמונה ל-S3, ופונקציית Lambda מזהה אותה וכותבת את הפרטים שלה — לבד.',
        about: [
          'זו הארכיטקטורה ה"ללא שרתים" (Serverless) הקלאסית: קובץ שמגיע לבאקט מפעיל קוד, בלי ששום שרת מחכה ברקע. ככה עובדות בעולם האמיתי מערכות שמעבדות תמונות, מסמכים ולוגים.',
          'במעבדה תחברו בעצמכם S3 ו-Lambda על סביבת Floci שרצה אצלכם: תיצרו באקט ופונקציה, תחברו ביניהם טריגר, ותכתבו קוד שקורא כל תמונה שמועלית, מזהה את הסוג והמידות שלה, וכותב אותם כקובץ JSON. "בדיקת התקדמות" בודקת בכל שלב את המשאבים האמיתיים שיצרתם.',
        ],
        consoles: [
          {
            id: 's3',
            label: 'S3',
            embedPath: '/guides/s3/index.html?mode=lab',
          },
          {
            id: 'lambda',
            label: 'Lambda',
            embedPath: '/guides/lambda/index.html?mode=lab',
          },
        ],
      },
      {
        id: 'ec2-least-privilege',
        title: 'שרת EC2 עם הרשאות מינימליות',
        summary:
          'שרת שקורא מ-S3 בלי אף מפתח שמור, בלי פורט 22 פתוח — ורק את מה שמותר לו.',
        about: [
          'אחד הנושאים הכי חשובים במבחן AWS Solutions Architect Associate, ובעבודה האמיתית: איך נותנים לשרת גישה לשירותים אחרים בלי לשמור עליו מפתחות, ואיך מוודאים שגם אם מישהו ישתלט עליו — הוא לא יגיע לשום דבר רגיש.',
          'במעבדה תבנו את זה מאפס על Floci שרץ אצלכם, במצב שבו הרשאות IAM נאכפות כמו ב-AWS: באקט עם קבצים ציבוריים וסודיים, תפקיד IAM עם מדיניות Least Privilege שכתבתם בעצמכם, ושרת EC2 אמיתי בלי מפתח SSH ובלי פורט 22. תתחברו אליו עם Session Manager, תקראו את הקובץ הציבורי — ותראו איך הניסיון לקרוא את הסודי נחסם.',
        ],
        consoles: [
          {
            id: 's3',
            label: 'S3',
            embedPath: '/guides/s3/index.html?mode=lab',
          },
          {
            id: 'iam',
            label: 'IAM',
            embedPath: '/guides/iam/index.html?mode=lab',
          },
          {
            id: 'ec2',
            label: 'EC2',
            embedPath: '/guides/ec2/index.html?mode=lab',
          },
        ],
      },
      {
        id: 'serverless-pipeline',
        title: 'צינור הזמנות Serverless',
        summary:
          'מעבדה חיה בטרמינל: בונים צינור S3, SQS, Lambda ו-DynamoDB, ובסוף כותבים את הכול מחדש ב-Terraform.',
        about: [
          'במעבדה הזו עובדים כמו אנשי DevOps אמיתיים: עם טרמינל, AWS CLI ו-Terraform. תבנו צינור שמקבל קבצי הזמנה, מעביר אותם דרך תור, מעבד אותם בפונקציית Lambda ושומר אותם בטבלת DynamoDB. בדרך תלמדו על אירועים, תורים, טיפול בכישלונות ותשתית כקוד.',
          'המעבדה רצה ב-GitHub Codespaces, סביבת פיתוח מלאה בדפדפן, ומשתמשת ב-Floci, אמולטור שמתנהג כמו AWS. אין צורך בחשבון AWS או בכרטיס אשראי. כל אתגר נבדק אוטומטית עם הפקודה lab check, ואחרי שעובר נפתח האתגר הבא.',
        ],
        consoles: [],
        codespace: {
          repo: 'FlipTheScriptCommunity/flipthescript-labs',
          devcontainerPath:
            '.devcontainer/serverless-pipeline/devcontainer.json',
          services: ['S3', 'SQS', 'Lambda', 'DynamoDB', 'Terraform'],
          challenges: [
            'דלי S3 עם ניהול גרסאות',
            'תור SQS עם תור הודעות מתות',
            'התראות מ-S3 אל SQS',
            'טבלת DynamoDB להזמנות',
            'Lambda שמעבדת הזמנות',
            'הכול כקוד עם Terraform',
          ],
        },
      },
    ],
  },
  {
    id: 'devops-foundations',
    title: 'יסודות DevOps',
    description:
      'הכירו את כלי היסוד של DevOps — משורת הפקודה וניהול גרסאות ועד קונטיינרים, CI/CD ותשתית כקוד.',
    // Placeholders: without an embedPath the guide page shows "coming soon".
    guides: [
      {
        id: 'bash-linux',
        title: 'Bash ו-Linux',
        summary:
          'עבודה בטרמינל: ניווט בקבצים, הרשאות, תהליכים וכתיבת סקריפטים ראשונים.',
      },
      {
        id: 'git-github',
        title: 'Git ו-GitHub',
        summary:
          'ניהול גרסאות עם Git ועבודת צוות ב-GitHub: ענפים, commits ו-Pull Requests.',
      },
      {
        id: 'docker',
        title: 'Docker',
        summary:
          'אריזת אפליקציות בקונטיינרים: בניית images, הרצה וכתיבת Dockerfile.',
      },
      {
        id: 'github-actions',
        title: 'GitHub Actions',
        summary: 'אוטומציה של בדיקות, בנייה ופריסה (CI/CD) ישירות מתוך GitHub.',
      },
      {
        id: 'terraform',
        title: 'Terraform',
        summary: 'הגדרת תשתית כקוד (IaC): תכנון, יצירה ועדכון של משאבי ענן.',
      },
    ],
    setup: [],
    labs: [],
  },
];

/** "Create codespace" link; quickstart=1 resumes the student's existing one. */
export function getCodespaceUrl(codespace: LabCodespace): string {
  const ref = codespace.ref ? `/tree/${codespace.ref}` : '';
  const url = new URL(`https://codespaces.new/${codespace.repo}${ref}`);
  url.searchParams.set('quickstart', '1');
  if (codespace.devcontainerPath) {
    url.searchParams.set('devcontainer_path', codespace.devcontainerPath);
  }
  return url.toString();
}

export function getTrackById(trackId: string): Track | undefined {
  return tracks.find((track) => track.id === trackId);
}

export function getGuideById(
  trackId: string,
  guideId: string,
): Guide | undefined {
  const track = getTrackById(trackId);
  return [...(track?.guides ?? []), ...(track?.setup ?? [])].find(
    (guide) => guide.id === guideId,
  );
}

export function getLabById(trackId: string, labId: string): Lab | undefined {
  return getTrackById(trackId)?.labs.find((lab) => lab.id === labId);
}
