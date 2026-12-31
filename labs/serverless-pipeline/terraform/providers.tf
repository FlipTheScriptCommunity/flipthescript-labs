# הקובץ מוכן: הוא מחבר את Terraform ל-Floci במקום ל-AWS האמיתי.
# אין צורך לשנות אותו. את המשאבים כתבו בקובץ main.tf

terraform {
  required_version = ">= 1.6"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }
}

variable "floci_endpoint" {
  type    = string
  default = "http://localhost:4566"
}

provider "aws" {
  region     = "us-east-1"
  access_key = "test"
  secret_key = "test"

  s3_use_path_style           = true
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = true

  endpoints {
    dynamodb = var.floci_endpoint
    iam      = var.floci_endpoint
    lambda   = var.floci_endpoint
    s3       = var.floci_endpoint
    sqs      = var.floci_endpoint
    sts      = var.floci_endpoint
  }
}
