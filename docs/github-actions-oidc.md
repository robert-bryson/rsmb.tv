# GitHub Actions AWS authentication

## Prepared configuration

GitHub Actions uses OpenID Connect (OIDC) to request temporary AWS credentials.
Terraform uses the existing `token.actions.githubusercontent.com` provider and defines three workflow roles.
Each role has an Amazon Resource Name (ARN).
Each role's trust policy accepts tokens from this repository's `main` branch with the `sts.amazonaws.com` audience.
Routine sync sessions last one hour.
The temperature workflow requests three hours when it repairs the monthly archives.
The production release role permits two hours for preview, validation, and production builds.
See the [GitHub AWS OIDC guide](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).

| Role | Object permissions |
| --- | --- |
| `rsmbtv-sync-temperatures` | Read and write the six named temperature JSON files, daily observations, and ACIS cache |
| `rsmbtv-sync-tornadoes` | Read, write, and delete objects under `tornadoes/` |
| `rsmbtv-release` | Read Amplify app/job status, start `release-preview` and `main` jobs, and write validation proofs only under `release-validations/*` |

The two sync roles can list the necessary bucket prefixes and invalidate the data CloudFront distribution.
Neither sync role can write release proofs. The release role cannot modify temperature or tornado datasets, list the data bucket, or invalidate its distribution.
The private trip source bucket is outside all three policies.

Each sync workflow checks its role variable and the CloudFront distribution ID before it checks out the repository.
The workflow fails if either setting is empty.
After the uploads succeed, the workflow requests CloudFront invalidation.

## Deploy and switch

1. Configure the Terraform AWS profile described in [providers.tf](../infra/providers.tf).
2. Follow the existing [mail state ownership checks](email-dns.md#adopt-existing-records) before reviewing the full infrastructure plan.
3. Review the plan for all three workflow roles, their policies, and any other pending infrastructure changes.
4. Apply the reviewed plan through the repository's infrastructure procedure.
5. Read the `github_data_sync_role_arns` Terraform output.
6. Set `AWS_TEMPERATURE_SYNC_ROLE_ARN` to the `temperatures` ARN in repository Actions variables.
7. Set `AWS_TORNADO_SYNC_ROLE_ARN` to the `tornadoes` ARN in repository Actions variables.
8. Set the `TEMP_DATA_CLOUDFRONT_ID` Actions secret from the `temperature_data_cloudfront_id` Terraform output.
9. Run **Sync Tornado Tracks** from `main`.
10. Run **Sync Temperatures** from `main` in recent and full modes.
11. Confirm OIDC authentication, S3 uploads, and the CloudFront invalidation request in each run.

Activate the production release role separately through the [release guide](release-validation.md#activation).
Set `AWS_RELEASE_ROLE_ARN` from the `github_release_role_arn` Terraform output.
Set `AMPLIFY_APP_ID` in repository Actions variables.
The release job requires OIDC and has no legacy-key fallback.
Its `RELEASE_VALIDATION_BUCKET` environment value selects the data bucket for successful validation proofs.
Each proof is written to `release-validations/{full-commit-sha}/{normalized-preview-job-id}.json`; production reads it through the data CDN.
The proof expires for release authorization after 24 hours and cannot authorize another revision or preview build.
The release role and its repository variables were activated on 2026-11-05.
Mocked tests do not establish live role access. A successful gated release verifies the release role through GitHub's token exchange and the scoped Amplify/S3 operations.

The ARN values are configuration, not secrets. Keep private access keys out of repository variables.
Do not remove the existing account OIDC provider. Other repositories can depend on it.

## Sync cutover

The sync workflows switched to OIDC on 2026-12-01. The review records the live sync checks and shared access key deletion. [December 1 review](reviews/2026-12-01-sync-oidc-review.md)

### Retire the shared access key

1. Replace the shared access key in local AWS profiles and other tools that use it.
2. Verify that those tools use the replacement credentials.
3. Deactivate the shared access key in AWS Identity and Access Management (IAM).
4. Test the updated profiles and tools again.
5. Delete the deactivated key after those checks pass. [AWS key rotation guide](https://docs.aws.amazon.com/IAM/latest/UserGuide/id-credentials-access-keys-update.html)

## Local verification

The mocked Terraform suite verifies trust restrictions and project object permissions without AWS calls.
The workflow tests check the OIDC step, required configuration, and invalidation paths.
Use a live workflow run to verify token exchange and production upload permissions.
