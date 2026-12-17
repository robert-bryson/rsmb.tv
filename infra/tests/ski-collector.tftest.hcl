mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
}
variables {
  alert_email = "alerts@example.test"
  # Mock plans need a stable checksum input on infrastructure-only CI runners.
  ski_collector_archive = "tests/ski-collector.tftest.hcl"
}

run "off_by_default" {
  command = plan
  plan_options {
    target = [aws_scheduler_schedule.ski_collector]
  }
  assert {
    condition     = length(aws_scheduler_schedule.ski_collector) == 0
    error_message = "The collector must be opt-in."
  }
}

run "private_trial" {
  command = plan
  variables {
    ski_collector_mode = "trial"
  }
  plan_options {
    target = [aws_scheduler_schedule.ski_collector, aws_s3_bucket_lifecycle_configuration.ski_private]
  }
  assert {
    condition = (
      aws_lambda_function.ski_collector[0].environment[0].variables["SKI_PUBLIC_BUCKET"] == "" &&
      aws_s3_bucket_public_access_block.ski_private[0].restrict_public_buckets &&
      aws_lambda_function.ski_collector[0].reserved_concurrent_executions == 1 &&
      aws_scheduler_schedule.ski_collector[0].schedule_expression == "cron(0/5 * * * ? *)"
    )
    error_message = "A trial must have one writer, a private bucket and a five-minute schedule."
  }
}

run "hosted_can_pause" {
  command = plan
  variables {
    ski_collector_mode   = "hosted"
    ski_collector_paused = true
  }
  plan_options {
    target = [aws_scheduler_schedule.ski_collector]
  }
  assert {
    condition = (
      aws_scheduler_schedule.ski_collector[0].state == "DISABLED" &&
      aws_lambda_function.ski_collector[0].environment[0].variables["SKI_PUBLIC_BUCKET"] == aws_s3_bucket.temperature_data.bucket
    )
    error_message = "Do not destroy the collector to pause the schedule."
  }
}
