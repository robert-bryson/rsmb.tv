# AWS sync OIDC review for December 1, 2026

## Live cutover

Both sync workflows switched to OpenID Connect (OIDC) on December 1.
The first full temperature run authenticated and uploaded its data. The workflow skipped invalidation because `TEMP_DATA_CLOUDFRONT_ID` was empty. [Initial full temperature run](https://github.com/robert-bryson/rsmb.tv/actions/runs/46735090092)

GitHub now has the distribution ID for `data.rsmb.tv`. The next full temperature run published records for 48 states. CloudFront completed invalidation for all seven requested paths. [Full temperature verification](https://github.com/robert-bryson/rsmb.tv/actions/runs/46750337857)

Pull request #423 removed access key authentication from both workflows. The GitHub CLI deleted both access key secrets from GitHub Actions. The routine syncs passed after the merge. [Pull request](https://github.com/robert-bryson/rsmb.tv/pull/423) · [Recent temperatures](https://github.com/robert-bryson/rsmb.tv/actions/runs/46752852040) · [Tornado Tracks](https://github.com/robert-bryson/rsmb.tv/actions/runs/46752845988)

## Shared access key retirement

The local `rsmbtv` AWS CLI profile used the shared access key. The AWS CLI installed a new access key before deactivation.
On December 1, AWS Identity and Access Management (IAM) deleted the inactive shared access key. The new access key was the IAM user's only active access key.
The updated profile returned the expected AWS Security Token Service (STS) caller identity. It also read the Terraform state object's metadata in Amazon S3.

## Workflow review

A missing distribution ID let both workflows report success without requesting invalidation.
Both workflows now check their role variable and distribution ID before checkout.
The temperature workflow builds its path list by adding four paths in full mode.

Five regression cases check the required settings and exact invalidation paths for recent temperatures, full temperatures, and tornadoes.
All five cases failed before the fix and passed after it. They run the workflow shell commands with fixture settings and a stub AWS CLI.

All 3,612 Vitest tests and 18 Python temperature tests passed. V8 reported 89.05% line coverage for JavaScript and TypeScript.
ESLint, TypeScript, and documentation link checks passed.
