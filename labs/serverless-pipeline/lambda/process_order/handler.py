"""מעבד הזמנות: מקבל הודעות מ-SQS על קבצים חדשים ב-S3 ושומר כל הזמנה ב-DynamoDB.

הקוד מוכן, ואין צורך לשנות אותו. המשימה שלכם היא לפרוס אותו ולחבר אותו.
"""

import json
import os
import urllib.parse

import boto3

# בתוך Floci, כתובת ה-endpoint מוזרקת לפונקציה אוטומטית.
s3 = boto3.client("s3")
table = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])


def handler(event, context):
    saved = 0
    for record in event["Records"]:  # כל רשומה היא הודעת SQS אחת
        body = json.loads(record["body"])
        # S3 שולח הודעת בדיקה s3:TestEvent בלי Records, ומדלגים עליה
        for s3_record in body.get("Records", []):
            bucket = s3_record["s3"]["bucket"]["name"]
            key = urllib.parse.unquote_plus(s3_record["s3"]["object"]["key"])
            order = json.loads(s3.get_object(Bucket=bucket, Key=key)["Body"].read())
            table.put_item(Item={
                "orderId": str(order["orderId"]),
                "customer": str(order.get("customer", "")),
                "total": str(order.get("total", "0")),
                "sourceKey": key,
            })
            print(f"saved order {order['orderId']} from s3://{bucket}/{key}")
            saved += 1
    return {"saved": saved}
