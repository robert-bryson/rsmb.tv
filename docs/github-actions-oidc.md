# GitHub Actions AWS authentication

## Prepared configuration

The account already has the `token.actions.githubusercontent.com` OIDC provider. Terraform reuses its ARN and defines three workflow roles.
The role trust requires this repository's `main` branch and the `sts.amazonaws.com` audience. Routine sync sessions last one hour. The temperature role permits up to three hours for a full archive repair; the workflow requests that duration only for the repair input. The production release role permits two hours for its preview, validation, and production builds.
See the [GitHub AWS OIDC guide](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).

| Role | Object permissions |
| --- | --- |
| `rsmbtv-sync-temperatures` | Read and write the six named temperature JSON files, daily observations, and ACIS cache |
| `rsmbtv-sync-tornadoes` | Read, write, and delete objects under `tornadoes/` |
| `rsmbtv-release` | Read Amplify app/job status, start `release-preview` and `main` jobs, and write validation proofs only under `release-validations/*` |

The two sync roles can list the necessary bucket prefixes and invalidate the data CloudFront distribution.
Neither sync role can write release proofs. The release role cannot modify temperature or tornado datasets, list the data bucket, or invalidate its distribution.
The private trip source bucket is outside all three policies.

Each sync workflow requires its OIDC role variable.

## Deploy and switch

1. Configure the Terraform AWS profile described in [providers.tf](../infra/providers.tf).
2. Follow the existing [mail state ownership checks](email-dns.md#adopt-existing-records) before reviewing the full infrastructure plan.
3. Review the plan for all three workflow roles, their policies, and any other pending infrastructure changes.
4. Apply the reviewed plan through the repository's infrastructure procedure.
5. Read the `github_data_sync_role_arns` Terraform output.
6. Set `AWS_TEMPERATURE_SYNC_ROLE_ARN` to the `temperatures` ARN in repository Actions variables.
7. Set `AWS_TORNADO_SYNC_ROLE_ARN` to the `tornadoes` ARN in repository Actions variables.
8. Set the `TEMP_DATA_CLOUDFRONT_ID` Actions secret from the `temperature_data_cloudfront_id` Terraform output.
9. Run each workflow from `main`. Confirm OIDC authentication, S3 uploads, and CloudFront invalidation.
10. Run both recent and full temperature syncs.

Activate the production release role separately through the [release guide](release-validation.md#activation).
Set `AWS_RELEASE_ROLE_ARN` from `github_release_role_arn` and set `AMPLIFY_APP_ID` in repository Actions variables.
The release job requires OIDC and has no legacy-key fallback.
Its `RELEASE_VALIDATION_BUCKET` environment value selects the data bucket for successful validation proofs.
Each proof is written to `release-validations/{full-commit-sha}/{normalized-preview-job-id}.json`; production reads it through the data CDN.
The proof expires for release authorization after 24 hours and cannot authorize another revision or preview build.
The release role and its repository variables were activated on 2026-11-05.
Mocked tests do not establish live role access. A successful gated release verifies the release role through GitHub's token exchange and the scoped Amplify/S3 operations.

The ARN values are configuration, not secrets. Keep private access keys out of repository variables.
Do not remove the existing account OIDC provider. Other repositories can depend on it.

## Sync cutover

The two sync roles and their repository variables were activated on 2026-12-01.
The initial runs uploaded data with OIDC. Cache invalidation was skipped because `TEMP_DATA_CLOUDFRONT_ID` was missing.
The follow-up runs use the configured distribution. [Tornado sync](https://github.com/robert-bryson/rsmb.tv/actions/runs/46735469966) · [Recent temperatures](https://github.com/robert-bryson/rsmb.tv/actions/runs/46735475700) · [Full temperatures](https://github.com/robert-bryson/rsmb.tv/actions/runs/46750337857)

### Retire the shared access key

1. Replace the shared key in local AWS profiles and other tools that use it.
2. Verify that those tools use the replacement credentials.
3. Deactivate the shared key in IAM.
4. Test the updated profiles and tools again.
5. Delete the deactivated key after those checks pass. [AWS key rotation guide](https://docs.aws.amazon.com/IAM/latest/UserGuide/id-credentials-access-keys-update.html)

## Local verification

The mocked Terraform suite verifies trust restrictions and project object permissions without AWS calls.
The workflow tests verify that each sync has one OIDC authentication step and has no legacy key references.
These checks do not verify token exchange or production upload permissions. The workflow runs above provide that verification.
