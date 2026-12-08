#!/usr/bin/env bash
# Starts (or updates) the public server on this host with compose.yml.
#
# Settings come from AWS SSM Parameter Store: every parameter under
# PARAMETER_PATH becomes an environment variable named after its last path
# segment. They are written to a private file in memory (/dev/shm) for
# `docker compose`, never to disk, and the file is removed on exit.
# TUNNEL_TOKEN is given only to cloudflared.
#
# Usage: IMAGE=<image> PARAMETER_PATH=</path/> AWS_REGION=<region> ./start.sh
set -euo pipefail

: "${IMAGE:?IMAGE is required}"
: "${PARAMETER_PATH:?PARAMETER_PATH is required}"
: "${AWS_REGION:?AWS_REGION is required}"

cd "$(dirname "$0")"
# SSM Run Command starts with a minimal PATH; the AWS CLI may be a snap.
export PATH="$PATH:/snap/bin"

ENV_FILE=$(mktemp -p /dev/shm app-env.XXXXXX)
chmod 600 "$ENV_FILE"
trap 'rm -f "$ENV_FILE"' EXIT
export IMAGE ENV_FILE

TUNNEL_TOKEN=""
while IFS=$'\t' read -r name value; do
  key=${name##*/}
  if [[ ! $key =~ ^[A-Z][A-Z0-9_]*$ ]]; then
    echo "Skipping parameter with an invalid name." >&2
    continue
  fi
  if [[ $key == TUNNEL_TOKEN ]]; then
    TUNNEL_TOKEN=$value
  else
    printf '%s=%s\n' "$key" "$value" >>"$ENV_FILE"
  fi
done < <(aws ssm get-parameters-by-path --region "$AWS_REGION" --path "$PARAMETER_PATH" \
  --recursive --with-decryption --query 'Parameters[].[Name,Value]' --output text)
export TUNNEL_TOKEN

docker compose pull --quiet
docker compose run --rm --no-deps --entrypoint node app scripts/db-migrate.mjs
docker compose up -d --wait --wait-timeout 180
docker image prune -f >/dev/null
echo "Deployed and healthy."
