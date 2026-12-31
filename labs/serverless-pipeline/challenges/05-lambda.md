<div dir="rtl">

# אתגר 5: Lambda שמעבדת הזמנות

## הסיפור

זה הרגע שבו הכול מתחבר. פונקציית **Lambda** תקרא הודעות מהתור, תוריד את קובץ ההזמנה מ-S3 ותשמור אותו בטבלה.
הקוד כבר כתוב בקובץ `lambda/process_order/handler.py`. התפקיד שלכם, כאנשי DevOps, הוא **לארוז, לפרוס ולחבר** אותו.

## המשימה

1. **תפקיד IAM**: צרו Role שפונקציית Lambda יכולה "ללבוש" (trust policy עבור `lambda.amazonaws.com`).
2. **הפונקציה**: צרו פונקציה בשם `process-order`:
   - סביבת ריצה `python3.12`
   - handler: `handler.handler`
   - משתנה סביבה `TABLE_NAME` עם הערך `Orders`
   - הקוד: הקובץ `handler.py` ארוז ב-zip
3. **החיבור לתור**: צרו **Event Source Mapping** מהתור `orders` לפונקציה.

## איך תדעו שהצלחתם?

```bash
lab check
```

הבדיקה מעלה הזמנה אמיתית לדלי ומחכה שתופיע בטבלה. זו בדיקה של הצינור כולו, מקצה לקצה.

## נסו בעצמכם

```bash
aws s3 cp samples/order-1002.json s3://orders-inbox/
aws dynamodb scan --table-name Orders
```

## כשמשהו לא עובד

```bash
aws logs tail /aws/lambda/process-order --since 10m
```

## כדאי לדעת

- Floci מריץ את הפונקציה בקונטיינר Docker אמיתי עם סביבת הריצה הרשמית של AWS. ההפעלה הראשונה לוקחת קצת זמן.
- הודעה שהפונקציה נכשלה בעיבוד שלה חוזרת לתור, ואחרי 3 ניסיונות עוברת ל-`orders-dlq`. זה המנגנון שבניתם באתגר 2!
- ב-AWS האמיתי התפקיד צריך גם הרשאות: קריאה מ-S3 ומ-SQS וכתיבה ל-DynamoDB. נסו לנסח מדיניות עם **הרשאות מינימליות** (least privilege), גם אם Floci לא אוכף אותה.

</div>
