#!/usr/bin/env bash
# Builds one commit in a clean export (never the working folder), checks it, builds the image in Cloud Build and
# deploys it to the existing Cloud Run service. Configuration (env vars, secret, limits) is left as it is.
#   scripts/deploy.sh [commit]      default: HEAD
# Deployment files that are not committed yet (Dockerfile, .dockerignore, infra/) are copied in from the folder.
set -euo pipefail
cd "$(dirname "$0")/.."
. infra/env.sh

SHA="$(git rev-parse --short "${1:-HEAD}")"
WORK="${BUILD_DIR:-.scratch/C/build-$SHA}"

link_modules() {
  if [ "${OS:-}" = "Windows_NT" ]; then cmd //c mklink //J "$(cygpath -w "$WORK/node_modules")" "$(cygpath -w "$PWD/node_modules")" > /dev/null
  else ln -s "$PWD/node_modules" "$WORK/node_modules"; fi
}
cleanup() {
  # Remove the link itself first, so deleting the export can never reach the real node_modules.
  if [ -e "$WORK/node_modules" ]; then
    if [ "${OS:-}" = "Windows_NT" ]; then cmd //c rmdir "$(cygpath -w "$WORK/node_modules")"; else rm "$WORK/node_modules"; fi
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

rm -rf "$WORK" && mkdir -p "$WORK"
git archive "$SHA" | tar -x -C "$WORK"
for f in Dockerfile .dockerignore infra; do
  if [ ! -e "$WORK/$f" ]; then cp -r "$f" "$WORK/"; echo "Not committed, copied from the folder: $f"; fi
done
link_modules

(
  cd "$WORK"
  export NEXT_TELEMETRY_DISABLED=1
  npx next typegen
  npx tsc --noEmit & types=$!
  # Other work on the same computer can slow a test down, so each one gets more than the usual five seconds.
  npx vitest run --testTimeout=30000 & tests=$!
  wait "$types"; wait "$tests"
  npx next build
  # Read by path at run time, so the build can leave it out without an error; voice notes then never start.
  test -f .next/standalone/node_modules/@google-cloud/tasks/build/protos/protos.json
  # Lists the exact upload with gcloud's own code and stops if anything private is in it.
  CLOUDSDK_LIB="$(gcloud info --format='value(installation.sdk_root)')/lib" \
    "$(gcloud info --format='value(basic.python_location)')" -I infra/list-upload.py | tail -2
)

TAG="$SHA-$(date +%Y%m%d-%H%M%S)"
gcloud builds submit "$WORK" --config="$WORK/infra/cloudbuild.yaml" --ignore-file=infra/gcloudignore \
  --region="$REGION" --service-account="projects/$PROJECT_ID/serviceAccounts/$BUILD_SA" \
  --gcs-source-staging-dir="gs://$BUCKET/_build/source" \
  --substitutions="_IMAGE=$IMAGE,_TAG=$TAG" --project="$PROJECT_ID"

gcloud run deploy "$SERVICE" --image="$IMAGE:$TAG" --region="$REGION" --project="$PROJECT_ID"

URL="$(gcloud run services describe "$SERVICE" --region="$REGION" --project="$PROJECT_ID" --format='value(status.url)')"
for path in / /listen /api/status; do
  printf '%s -> ' "$path"; curl -s -o /dev/null -w '%{http_code} in %{time_total}s\n' "$URL$path"
done
echo "Deployed $TAG (commit $SHA) to $URL"
