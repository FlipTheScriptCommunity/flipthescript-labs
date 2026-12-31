# אתגר 6: כתבו כאן את כל התשתית מאתגרים 1 עד 5 כקוד.
# השמות חייבים להיות זהים לאלה שבאתגרים.
#
# רשימת משאבים:
#   aws_s3_bucket                    הדלי orders-inbox
#   aws_s3_bucket_versioning         ניהול גרסאות לדלי
#   aws_sqs_queue                    התור orders-dlq
#   aws_sqs_queue                    התור orders עם redrive_policy
#   aws_s3_bucket_notification       התראה לתור על קבצי .json
#   aws_dynamodb_table               הטבלה Orders
#   aws_iam_role                     התפקיד של הפונקציה
#   data "archive_file"              אריזת lambda/process_order לקובץ zip
#   aws_lambda_function              הפונקציה process-order
#   aws_lambda_event_source_mapping  החיבור בין התור לפונקציה
#
# טיפ: הנתיב לקוד מתוך התיקייה הזו הוא "${path.module}/../lambda/process_order"
