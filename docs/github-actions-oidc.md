# GitHub Actions AWS authentication

## Prepared configuration

GitHub Actions uses OpenID Connect (OIDC) to request temporary AWS credentials.
Terraform uses the existing `token.actions.githubusercontent.com` provider and defines the workflow roles below.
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
| `rsmbtv-sync-ski-status` | Read and write conditions manifests, reports, forecasts, and history under `ski-status/`. |
| `rsmbtv-sync-ski-driving` | Read and write the manifest and report and camera snapshots under `ski-status/driving/`. |
| `rsmbtv-release` | Read Amplify app and job status. Start `release-preview` and `main` jobs. Write proofs under `release-validations/`. |

Each sync role can list the bucket prefixes in its policy. The temperature and tornado roles can invalidate the data CloudFront distribution.
CloudFront serves the data bucket. Both ski manifests use a 60-second cache lifetime.

The temperature and tornado workflows require a role variable and the CloudFront distribution ID before checkout.
After their uploads succeed, they request CloudFront invalidation.
Each ski workflow runs when its role variable is set.

## Deploy and switch

1. Configure the Terraform AWS profile. [Provider configuration](../infra/providers.tf)
2. Check ownership of existing mail records before you review the plan. [Mail state procedure](email-dns.md#adopt-existing-records)
3. Review the plan for the workflow roles, their policies, and any other pending infrastructure changes.
4. Apply the reviewed plan through the repository's infrastructure procedure.
5. Read the `github_data_sync_role_arns` Terraform output.
6. Set `AWS_TEMPERATURE_SYNC_ROLE_ARN` to the `temperatures` ARN in repository Actions variables.
7. Set `AWS_TORNADO_SYNC_ROLE_ARN` to the `tornadoes` ARN in repository Actions variables.
8. Set the `TEMP_DATA_CLOUDFRONT_ID` Actions secret from the `temperature_data_cloudfront_id` Terraform output.
9. Run **Sync Tornado Tracks** from `main`.
10. Run **Sync Temperatures** from `main` in recent and full modes.
11. Confirm OIDC authentication, S3 uploads, and the CloudFront invalidation request in each run.

### Enable ski-status sync

1. Verify the Terraform deployment. Set `AWS_SKI_STATUS_SYNC_ROLE_ARN` to the `ski-status` ARN from the Terraform output.
2. Run [Sync Ski Status](../.github/workflows/sync-ski-status.yml) on the candidate branch with `dry_run=true`.
   The verifier reads the candidate files from a temporary HTTP server. This run cannot publish data.
3. Check the commit ID, job summary and `ski-conditions-run` artifact.
   Compare the results with the [release criteria](../projects/ski-status/TODO.md#hosted-data-feeds).
4. To publish with GitHub Actions, run the workflow from `main` with `dry_run` off.
   Keep this publisher disabled while Lambda publishes the feed.
5. Check `manifest.json` and both snapshots in the data bucket. Hosted runs omit public diagnostic history.
   Use the workflow artifact for poll details. The scheduled collector keeps its journal private.
6. Verify the public files from the production and preview origins. Check the separate scheduled verification job.
7. After the next publication, follow `previousManifest` to the archived manifest.

[Ski-status publication](../projects/ski-status/readme.md#conditions-publication)

### Enable ski driving sync

1. Set `AWS_SKI_DRIVING_SYNC_ROLE_ARN` to the `ski-driving` ARN from the Terraform output.
2. To enable Utah data, set `UDOT_API_KEY` in repository Actions secrets.
3. Run **Sync Ski Driving** from `main`.
4. Open the manifest on the public data origin. [Public manifest](https://data.rsmb.tv/ski-status/driving/manifest.json)
5. Download each report and camera snapshot in the manifest.
6. Compare each snapshot's SHA-256 checksum with its file name.
7. Open **Driving coverage** on the hosted map. Check each provider status and the time of its last successful check.

[Driving publication](../projects/ski-status/readme.md#publish-driving-feeds), [Sync workflow](../.github/workflows/sync-ski-driving.yml)

### Enable the release role

Set `AWS_RELEASE_ROLE_ARN` to the `github_release_role_arn` output. Set `AMPLIFY_APP_ID` in repository Actions variables. [Release procedure](release-validation.md#activation)

The release job uses OIDC. Its `RELEASE_VALIDATION_BUCKET` value selects the data bucket.
The job writes each successful proof to `release-validations/{full-commit-sha}/{normalized-preview-job-id}.json`.
Production reads the proof from the data origin. The proof authorizes one revision and preview job for 24 hours.

The release role and its repository variables became active on November 5, 2026.
Each successful gated release verifies GitHub token exchange and scoped access to Amplify and S3.

Store role ARNs in repository variables.
Keep the existing account OIDC provider. Other repositories can depend on it.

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
