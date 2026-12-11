# Deploying the public server

How to run the server in public mode on a single Linux host, reached only through a Cloudflare Tunnel, with
`main` deployed from GitHub Actions. Values in `<angle brackets>` are yours to choose; none belong in this
repository.

```
MCP client → Cloudflare → Tunnel → host: cloudflared ─▶ app (no published ports)
                                         │               ├─ cache: Docker volume
                                         │               ├─ usage + feedback → Postgres
                                         │               ├─ upstream responses → object storage
                                         │               └─ logs → CloudWatch Logs
merge to main → CI passes → Actions: build image → GHCR
                          AWS sign-in (OIDC) → Systems Manager → host runs start.sh
```

## Files

| File | Role |
|---|---|
| [`compose.yml`](compose.yml) | The app (public mode, cache volume, no published ports) and `cloudflared` |
| [`start.sh`](start.sh) | Reads settings from Parameter Store into memory, migrates the database, starts the stack and waits until it is healthy |
| [`../.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | After CI passes on `main` (or by hand): builds and pushes the image, then runs `start.sh` on the host |

## One-time setup

### 1. Host

An ARM64 Linux host (the image is built for `linux/arm64`) with Docker, the AWS CLI and the Systems Manager
agent, and **no inbound ports open**. On AWS, an EC2 instance with an instance profile that allows
`AmazonSSMManagedInstanceCore`, reading your parameters and writing the containers' logs:

```json
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": ["ssm:GetParametersByPath", "ssm:GetParameters"],
    "Resource": "arn:aws:ssm:<region>:<account-id>:parameter/<parameter-path>/*" },
  { "Effect": "Allow", "Action": "kms:Decrypt", "Resource": "*",
    "Condition": { "StringEquals": { "kms:ViaService": "ssm.<region>.amazonaws.com" } } },
  { "Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
    "Resource": "arn:aws:logs:<region>:<account-id>:log-group:us-gov-public-data:*" } ] }
```

Then create the log group the containers write to. A new log group keeps its logs forever; set a retention
policy on it only if you want them deleted.

```sh
aws logs create-log-group --region <region> --log-group-name us-gov-public-data
```

Do both before the first deploy that uses this `compose.yml`: without them the database migration container
can't start, so the deploy stops and the running server is left as it was.

### 2. Settings in Parameter Store

One parameter per setting under `/<parameter-path>/`, named like the environment variable
(`/<parameter-path>/FRED_API_KEY`). Use `SecureString` for keys, tokens and `DATABASE_URL`. Set at least:

- `MCP_PUBLIC` = `1`
- `DATABASE_URL`, for usage logging and feedback (optional)
- `UPSTREAM_RESPONSES_BUCKET`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID` and
  `AWS_SECRET_ACCESS_KEY`, to store every upstream response body (optional; see below)
- `TUNNEL_TOKEN`, from step 3 (given only to `cloudflared`, never to the app)
- the API keys you want to serve (see [`.env.example`](../.env.example))
- `OTEL_EXPORTER_OTLP_ENDPOINT`, to export traces, metrics and logs over OTLP (optional; off when unset). The
  standard `OTEL_*` variables configure the rest, for example `OTEL_EXPORTER_OTLP_HEADERS` (a `SecureString`)
  for the backend's credentials. Enter values without quotes: they are copied into a Docker env file as is

#### Upstream response storage

With all five settings, every response body the server fetches is gzipped and stored in the bucket as
`responses/YYYY/MM/DD/<uuid>.gz` (UTC) after the tool call has returned. Each is a plain gzip file
(`Content-Type: application/gzip`), so downloads open as `.gz`; the upstream `Content-Type` is kept in the
object's `upstream-content-type` metadata. Its key is in the call's `tool_calls.sources[].responseKey`. API keys are removed
from bodies first. Objects never expire; the date prefix lets you add a retention rule later.

Any S3-compatible storage works. With [Neon Object Storage](https://neon.com/docs/storage/overview): create a
private bucket on the production branch, and a credential on that branch with only the `storage:write` scope.
The four `AWS_*` settings are the ones Neon's connection details give: the branch's S3 endpoint, its region (for
example `us-east-2`), the credential's token ID and its secret. Use `SecureString` for the secret. They reach only
the S3 client, so the host's own AWS role is never used for storage.

Uploads run four at a time from a queue of at most 64 MB of bodies. When the queue is full, responses are dropped,
and failed uploads are logged and dropped; neither affects tool calls. An upload that hasn't finished within
30 seconds, retries included, fails. On shutdown the server waits up to 8 seconds
for the queue to drain.

### 3. Cloudflare Tunnel

Create a tunnel (Cloudflared connector), store its token as `TUNNEL_TOKEN`, and add a public hostname whose
service is `http://app:8080`. To record city, region and timezone, turn on the **Add visitor location headers**
managed transform. Public mode trusts Cloudflare's headers, so the app must not be reachable any other way.

### 4. Deploy access

Allow GitHub Actions to sign in to AWS with OIDC (identity provider `token.actions.githubusercontent.com`,
audience `sts.amazonaws.com`) and create a role it can assume only from this repository's `production`
environment:

```json
{ "Version": "2012-10-17", "Statement": [{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::<account-id>:oidc-provider/token.actions.githubusercontent.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": { "StringEquals": {
    "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
    "token.actions.githubusercontent.com:sub": "repo:<owner>/<repo>:environment:production" } } }] }
```

The `sub` value must match what GitHub sends for your repository, which comes in two formats. Check yours with
`gh api repos/<owner>/<repo>/actions/oidc/customization/sub`: when it reports `"use_immutable_subject": true`,
use its `sub_claim_prefix` instead, for example
`repo:<owner>@<owner-id>/<repo>@<repo-id>:environment:production`. A mismatch fails the deploy with
"Not authorized to perform sts:AssumeRoleWithWebIdentity".

Its permissions: run shell commands on the one host, and read the result.

```json
{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": "ssm:SendCommand", "Resource": [
      "arn:aws:ec2:<region>:<account-id>:instance/<instance-id>",
      "arn:aws:ssm:<region>::document/AWS-RunShellScript" ] },
  { "Effect": "Allow", "Action": "ssm:GetCommandInvocation", "Resource": "*" } ] }
```

### 5. GitHub

Create an environment named `production` (Settings, then Environments) with these **secrets**. Secrets, not
variables: only secrets are masked in the public workflow logs.

| Secret | Value |
|---|---|
| `AWS_DEPLOY_ROLE_ARN` | The deploy role from step 4 |
| `AWS_REGION` | The host's region |
| `EC2_INSTANCE_ID` | The host |
| `PARAMETER_PATH` | `/<parameter-path>/` |

After the first image is pushed, make the package public (the repository's Packages, then Package settings),
so the host can pull it without credentials. The image holds no secrets.

## Deploying

Every merge to `main` deploys once CI passes on it. Pushes that CI skips (docs and Markdown only) don't
deploy. Images are tagged `sha-<commit>`. To roll back or redeploy, run the **Deploy** workflow by hand with a
commit, tag or branch; it must be on `main`. The workflow reports only whether the deploy succeeded; the host's output
stays in Systems Manager's command history.

On the host, `start.sh` pulls the image, runs `scripts/db-migrate.mjs` from it, starts both containers, waits
until the app's health check passes, and removes unused images. The response cache lives in the `cache`
volume, so it survives redeploys.

Both containers' output is in the `us-gov-public-data` log group, one stream per container
(`<container name>/<container id>`, so each deploy starts new streams). `docker logs` still works on the host
from Docker's local copy.
