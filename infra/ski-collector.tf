# Run npm run ski:bundle before planning an enabled collector.
variable "ski_collector_mode" {
  type        = string
  default     = "off"
  description = "Choose off, trial (private outputs), or hosted after disabling the hourly writer."
  validation {
    condition     = contains(["off", "trial", "hosted"], var.ski_collector_mode)
    error_message = "Expected off, trial or hosted."
  }
}

variable "ski_collector_archive" {
  type        = string
  default     = "../.cache/ski-collector/collector.zip"
  description = "Path to the built collector archive relative to the Terraform module."
}

locals {
  ski_enabled = var.ski_collector_mode != "off"
  ski_hosted  = var.ski_collector_mode == "hosted"
  ski_bundle  = "${path.module}/${var.ski_collector_archive}"
  ski_public  = [for key in local.ski_conditions_objects : key if !strcontains(key, "history/")]
  ski_name    = "rsmbtv-ski-collector"
}

resource "aws_s3_bucket" "ski_private" {
  count  = local.ski_enabled ? 1 : 0
  bucket = "rsmbtv-ski-private-${data.aws_caller_identity.current.account_id}"
  tags   = local.common_tags
}

resource "aws_s3_bucket_public_access_block" "ski_private" {
  count                   = local.ski_enabled ? 1 : 0
  bucket                  = aws_s3_bucket.ski_private[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_lifecycle_configuration" "ski_private" {
  count  = local.ski_enabled ? 1 : 0
  bucket = aws_s3_bucket.ski_private[0].id
  dynamic "rule" {
    for_each = toset(["trial", "hosted"])
    content {
      id     = "expire-${rule.value}-diagnostics"
      status = "Enabled"
      filter { prefix = "collector/${rule.value}/days/" }
      expiration { days = 30 }
    }
  }
}

resource "aws_cloudwatch_log_group" "ski_collector" {
  count             = local.ski_enabled ? 1 : 0
  name              = "/aws/lambda/${local.ski_name}"
  retention_in_days = 14
  tags              = local.common_tags
}

resource "aws_iam_role" "ski_collector" {
  count = local.ski_enabled ? 1 : 0
  name  = local.ski_name
  tags  = local.common_tags
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "ski_collector" {
  count = local.ski_enabled ? 1 : 0
  name  = "collect-ski-reports"
  role  = aws_iam_role.ski_collector[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      {
        Effect   = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.ski_collector[0].arn}:*"
      },
      {
        Effect    = "Allow", Action = "s3:ListBucket", Resource = aws_s3_bucket.ski_private[0].arn
        Condition = { StringLike = { "s3:prefix" = local.ski_hosted ? ["collector/hosted/*"] : ["collector/trial/*", "trial/*"] } }
      },
      {
        Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject"]
        Resource = [for key in(local.ski_hosted ? ["collector/hosted/*"] : ["collector/trial/*", "trial/*"]) :
        "${aws_s3_bucket.ski_private[0].arn}/${key}"]
      }
      ], [for statement in [
        {
          Effect    = "Allow", Action = "s3:ListBucket", Resource = aws_s3_bucket.temperature_data.arn
          Condition = { StringLike = { "s3:prefix" = local.ski_public } }
        },
        {
          Effect   = "Allow", Action = ["s3:GetObject", "s3:PutObject"]
          Resource = [for key in local.ski_public : "${aws_s3_bucket.temperature_data.arn}/${key}"]
        }
    ] : statement if local.ski_hosted])
  })
}

resource "aws_lambda_function" "ski_collector" {
  count                          = local.ski_enabled ? 1 : 0
  function_name                  = local.ski_name
  role                           = aws_iam_role.ski_collector[0].arn
  filename                       = local.ski_bundle
  source_code_hash               = filebase64sha256(local.ski_bundle)
  handler                        = "index.handler"
  runtime                        = "nodejs24.x"
  memory_size                    = 1024
  timeout                        = 240
  reserved_concurrent_executions = 1
  tags                           = local.common_tags
  environment {
    variables = {
      SKI_PRIVATE_BUCKET = aws_s3_bucket.ski_private[0].bucket
      SKI_PUBLIC_BUCKET  = local.ski_hosted ? aws_s3_bucket.temperature_data.bucket : ""
    }
  }
  depends_on = [aws_iam_role_policy.ski_collector, aws_s3_bucket_public_access_block.ski_private]
}

resource "aws_lambda_function_event_invoke_config" "ski_collector" {
  count                        = local.ski_enabled ? 1 : 0
  function_name                = aws_lambda_function.ski_collector[0].function_name
  maximum_event_age_in_seconds = 240
  maximum_retry_attempts       = 0
}

resource "aws_iam_role" "ski_scheduler" {
  count = local.ski_enabled ? 1 : 0
  name  = "${local.ski_name}-scheduler"
  tags  = local.common_tags
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow", Action = "sts:AssumeRole", Principal = { Service = "scheduler.amazonaws.com" }
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })
}

resource "aws_iam_role_policy" "ski_scheduler" {
  count = local.ski_enabled ? 1 : 0
  role  = aws_iam_role.ski_scheduler[0].id
  name  = "invoke-ski-collector"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.ski_collector[0].arn
    }]
  })
}

variable "ski_collector_paused" {
  type        = bool
  default     = false
  description = "Pause scheduled collection while retaining private state and diagnostics."
}

resource "aws_scheduler_schedule" "ski_collector" {
  count               = local.ski_enabled ? 1 : 0
  name                = local.ski_name
  state               = var.ski_collector_paused ? "DISABLED" : "ENABLED"
  schedule_expression = "cron(0/5 * * * ? *)"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.ski_collector[0].arn
    role_arn = aws_iam_role.ski_scheduler[0].arn
    input    = jsonencode({ scheduledAt = "<aws.scheduler.scheduled-time>" })
    retry_policy {
      maximum_event_age_in_seconds = 240
      maximum_retry_attempts       = 1
    }
  }
  depends_on = [aws_iam_role_policy.ski_scheduler, aws_lambda_function_event_invoke_config.ski_collector]
}

resource "aws_cloudwatch_metric_alarm" "ski_collector" {
  for_each = local.ski_enabled ? {
    Heartbeat        = { threshold = 1, op = "LessThanThreshold", stat = "Sum" }
    CurrentReports   = { threshold = 1, op = "LessThanThreshold", stat = "Maximum" }
    ProviderFailures = { threshold = 5, op = "GreaterThanOrEqualToThreshold", stat = "Sum" }
  } : {}
  alarm_name          = "${local.ski_name}-${each.key}"
  namespace           = "SkiStatus"
  metric_name         = each.key
  dimensions          = { Scope = var.ski_collector_mode }
  period              = 900
  evaluation_periods  = 1
  comparison_operator = each.value.op
  threshold           = each.value.threshold
  statistic           = each.value.stat
  treat_missing_data  = each.key == "Heartbeat" ? "breaching" : "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  tags                = local.common_tags
}

output "ski_private_bucket" {
  value = one(aws_s3_bucket.ski_private[*].bucket)
}

# A read-only identity for the daily coverage workflow. Scope it to dated audit files.
resource "aws_iam_role" "ski_coverage" {
  count              = local.ski_enabled ? 1 : 0
  name               = "rsmbtv-ski-coverage"
  tags               = local.common_tags
  assume_role_policy = aws_iam_role.github_data_sync["ski-status"].assume_role_policy
}

resource "aws_iam_role_policy" "ski_coverage" {
  count = local.ski_enabled ? 1 : 0
  name  = "read-ski-audits"
  role  = aws_iam_role.ski_coverage[0].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow", Action = "s3:ListBucket", Resource = aws_s3_bucket.ski_private[0].arn
        Condition = { StringLike = { "s3:prefix" = "collector/${var.ski_collector_mode}/days/*" } }
      },
      {
        Effect   = "Allow", Action = "s3:GetObject"
        Resource = "${aws_s3_bucket.ski_private[0].arn}/collector/${var.ski_collector_mode}/days/*"
      }
    ]
  })
}

output "ski_coverage_role_arn" {
  value = one(aws_iam_role.ski_coverage[*].arn)
}
