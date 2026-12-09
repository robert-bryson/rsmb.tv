locals {
  github_oidc_host = "token.actions.githubusercontent.com"
  github_oidc_arn  = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/${local.github_oidc_host}"
  ski_conditions_objects = [
    "ski-status/manifest.json", "ski-status/manifest-*.json",
    "ski-status/reports-*.json", "ski-status/forecasts-*.json", "ski-status/history/*",
  ]
  ski_driving_objects = [
    "ski-status/driving/manifest.json", "ski-status/driving/reports-*.json", "ski-status/driving/cameras-*.json",
  ]
  github_cdn_sync_jobs = {
    temperatures = {
      objects  = ["stateRecords.json", "countyRecords.json", "climateTrends.json", "summary.json", "recentRecords.json", "stations.json", "daily/*", "cache/*"]
      prefixes = ["", "daily/", "daily/*", "cache/", "cache/*"]
      actions  = ["s3:GetObject", "s3:PutObject"]
    }
    tornadoes = {
      objects  = ["tornadoes/*"]
      prefixes = ["tornadoes/*"]
      actions  = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    }
  }
  github_ski_sync_jobs = {
    ski-status = {
      objects  = local.ski_conditions_objects
      prefixes = local.ski_conditions_objects
      actions  = ["s3:GetObject", "s3:PutObject"]
    }
    ski-driving = {
      objects  = local.ski_driving_objects
      prefixes = local.ski_driving_objects
      actions  = ["s3:GetObject", "s3:PutObject"]
    }
  }
  github_sync_jobs = merge(local.github_cdn_sync_jobs, local.github_ski_sync_jobs)
  github_sync_s3_statements = {
    for key, job in local.github_sync_jobs : key => [
      {
        Sid      = "ListProjectData"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = [aws_s3_bucket.temperature_data.arn]
        Condition = {
          StringLike = { "s3:prefix" = job.prefixes }
        }
      },
      {
        Sid      = "UpdateProjectData"
        Effect   = "Allow"
        Action   = job.actions
        Resource = [for object in job.objects : "${aws_s3_bucket.temperature_data.arn}/${object}"]
      },
    ]
  }
}

# Reuse the account's existing GitHub OIDC provider. Do not recreate or import it here.
resource "aws_iam_role" "github_data_sync" {
  for_each             = local.github_sync_jobs
  name                 = "rsmbtv-sync-${each.key}"
  max_session_duration = each.key == "temperatures" ? 10800 : 3600
  tags                 = local.common_tags
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = local.github_oidc_arn }
      Condition = {
        StringEquals = {
          "${local.github_oidc_host}:aud" = "sts.amazonaws.com"
          "${local.github_oidc_host}:sub" = "repo:robert-bryson/rsmb.tv:ref:refs/heads/main"
        }
      }
    }]
  })
}

resource "aws_iam_role_policy" "github_data_sync" {
  for_each = local.github_cdn_sync_jobs
  name     = "sync-${each.key}"
  role     = aws_iam_role.github_data_sync[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(local.github_sync_s3_statements[each.key], [{
      Sid      = "InvalidateProjectCDN"
      Effect   = "Allow"
      Action   = ["cloudfront:CreateInvalidation"]
      Resource = [aws_cloudfront_distribution.temperature_data.arn]
    }])
  })
}

# Ski manifests expire in the CDN cache. Deploy these roles independently of CloudFront changes.
resource "aws_iam_role_policy" "github_ski_sync" {
  for_each = local.github_ski_sync_jobs
  name     = "sync-${each.key}"
  role     = aws_iam_role.github_data_sync[each.key].id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = local.github_sync_s3_statements[each.key]
  })
}

moved {
  from = aws_iam_role_policy.github_data_sync["ski-status"]
  to   = aws_iam_role_policy.github_ski_sync["ski-status"]
}

moved {
  from = aws_iam_role_policy.github_data_sync["ski-driving"]
  to   = aws_iam_role_policy.github_ski_sync["ski-driving"]
}

output "github_data_sync_role_arns" {
  description = "Set AWS_TEMPERATURE_SYNC_ROLE_ARN, AWS_TORNADO_SYNC_ROLE_ARN, AWS_SKI_STATUS_SYNC_ROLE_ARN, and AWS_SKI_DRIVING_SYNC_ROLE_ARN after deployment."
  value       = { for job, role in aws_iam_role.github_data_sync : job => role.arn }
}

resource "aws_iam_role" "github_release" {
  name                 = "rsmbtv-release"
  max_session_duration = 7200
  tags                 = local.common_tags
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = local.github_oidc_arn }
      Condition = { StringEquals = {
        "${local.github_oidc_host}:aud" = "sts.amazonaws.com"
        "${local.github_oidc_host}:sub" = "repo:robert-bryson/rsmb.tv:ref:refs/heads/main"
      } }
    }]
  })
}

resource "aws_iam_role_policy" "github_release" {
  name = "validate-preview-and-release"
  role = aws_iam_role.github_release.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["amplify:GetApp"], Resource = aws_amplify_app.rsmbtv.arn },
      { Effect = "Allow", Action = ["s3:PutObject"], Resource = "${aws_s3_bucket.temperature_data.arn}/release-validations/*" },
      {
        Effect   = "Allow"
        Action   = ["amplify:StartJob", "amplify:GetJob"]
        Resource = [for branch in ["main", "release-preview"] : "${aws_amplify_app.rsmbtv.arn}/branches/${branch}/jobs/*"]
      },
    ]
  })
}

output "github_release_role_arn" {
  description = "Set AWS_RELEASE_ROLE_ARN and AMPLIFY_APP_ID repository variables before enabling gated releases."
  value       = aws_iam_role.github_release.arn
}
