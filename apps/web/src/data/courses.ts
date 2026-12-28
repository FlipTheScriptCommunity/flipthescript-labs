export interface Lab {
  id: string;
  title: string;
  summary: string;
  /**
   * Path (under /public) to a self-contained static lab experience, e.g. a
   * pre-built interactive simulator. When set, the lab page embeds it in an
   * iframe instead of rendering the "coming soon" placeholder. Kept isolated
   * from the site's own RTL/dark theme on purpose — see
   * apps/web/labs/<labId>/README.md for the source of the embedded bundle.
   */
  embedPath?: string;
  /**
   * Short, plain-language paragraphs (Hebrew) explaining what the lab is
   * about and what students will practice. Rendered on the lab page above
   * the embedded content.
   */
  about?: string[];
  /**
   * Hands-on lab that runs in the student's own GitHub Codespace (free
   * monthly quota) with Floci emulating AWS. When set, the lab page shows
   * "Sign in with GitHub" / "Open lab" instead of an embed. Lab sources live
   * in the repo's top-level labs/ folder — see labs/README.md.
   */
  codespace?: {
    /** "owner/repo" — must be public so usage bills the student, not us. */
    repo: string;
    /** Branch to open; omitted means the repo's default branch. */
    ref?: string;
    /** Dev container config inside the repo, for repos with several labs. */
    devcontainerPath?: string;
  };
  /** Challenge titles (Hebrew), listed on the lab page in order. */
  challenges?: string[];
}

export interface Course {
  id: string;
  title: string;
  description: string;
  labs: Lab[];
}

export const courses: Course[] = [
  {
    id: 'aws-foundations',
    title: 'AWS Foundations',
    description:
      'הכירו את שירותי הליבה של AWS ובנו בסיס מעשי לענן — מחישוב ורשת ועד אבטחה וניהול משאבים.',
    labs: [
      {
        id: 'ec2',
        title: 'EC2',
        summary: 'מעבדה מעשית להקמה, חיבור וניהול של מכונות וירטואליות ב-EC2.',
        embedPath: '/labs/ec2/index.html',
        about: [
          'EC2 (‏Elastic Compute Cloud) הוא אחד השירותים המרכזיים ביותר ב-AWS. הוא מאפשר להקים ולהפעיל שרתים וירטואליים בענן ("מכונות" או Instances) תוך דקות, בלי לקנות או להחזיק חומרה פיזית משלכם. כמעט כל שירות שדורש שרת שרץ ברקע — מאתרי אינטרנט ועד מודלים של AI — בסופו של דבר רץ על מכונות מסוג הזה.',
          'במעבדה האינטראקטיבית הזו תתרגלו את תהליך יצירת מכונת EC2 בדיוק כפי שהוא נראה במסוף האמיתי של AWS: בחירת מערכת הפעלה (AMI), סוג מכונה, מפתח התחברות, הגדרות רשת ואבטחה, ונפח אחסון. לכל שלב מצורף הסבר קופץ שמתאר מה הוא עושה ולמה הוא חשוב, כך שאפשר ללמוד תוך כדי עשייה — בסביבה מדומה שאינה מחוברת לחשבון AWS אמיתי וללא שום עלות.',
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
        codespace: {
          repo: 'ben-levi/flipthescript-labs',
          devcontainerPath:
            '.devcontainer/serverless-pipeline/devcontainer.json',
        },
        challenges: [
          'דלי S3 עם ניהול גרסאות',
          'תור SQS עם תור הודעות מתות',
          'התראות מ-S3 אל SQS',
          'טבלת DynamoDB להזמנות',
          'Lambda שמעבדת הזמנות',
          'הכול כקוד עם Terraform',
        ],
      },
    ],
  },
];

/** "Create codespace" link; quickstart=1 resumes the student's existing one. */
export function getCodespaceUrl(
  codespace: NonNullable<Lab['codespace']>,
): string {
  const ref = codespace.ref ? `/tree/${codespace.ref}` : '';
  const url = new URL(`https://codespaces.new/${codespace.repo}${ref}`);
  url.searchParams.set('quickstart', '1');
  if (codespace.devcontainerPath) {
    url.searchParams.set('devcontainer_path', codespace.devcontainerPath);
  }
  return url.toString();
}

export function getCourseById(courseId: string): Course | undefined {
  return courses.find((course) => course.id === courseId);
}

export function getLabById(courseId: string, labId: string): Lab | undefined {
  return getCourseById(courseId)?.labs.find((lab) => lab.id === labId);
}
