# Hosting

Tiffin runs as one Cloud Run service in `asia-south1`, with a private Cloud Storage bucket, a Firestore database,
a Cloud Tasks queue and the Sarvam key in Secret Manager. Images are built in Cloud Build.

Every command below starts from the repository root after:

```sh
gcloud config set project <your project>
. infra/env.sh
```

`infra/env.sh` derives every name from the active project, so nothing project-specific is stored here.

On Windows Git Bash, an argument value that starts with `/` (such as `/tmp/...`) is rewritten into a Windows path
before gcloud sees it. Prefix such commands with `MSYS2_ARG_CONV_EXCL="--update-env-vars"`.

## Data store: cloud or interim

The app keeps its spend ledger, rate limits and stories in Firestore when `STORE=cloud`. Until the server passes
the `tiffin` database id to the Firestore client, the service runs in an interim mode: `STORE=local` with data in
`/tmp/tiffin` and a single instance, so one ledger enforces the cap. In that mode the ledger and limits reset
whenever the instance restarts, so the cap is per instance lifetime, not overall. Switch to cloud when the server
supports it:

```sh
gcloud run services update $SERVICE --region=$REGION --max-instances=2 \
  --update-env-vars=STORE=cloud --remove-env-vars=TIFFIN_DATA_DIR
```

Interim mode, if it is ever needed again:

```sh
MSYS2_ARG_CONV_EXCL="--update-env-vars" gcloud run services update $SERVICE --region=$REGION --max-instances=1 \
  --update-env-vars="STORE=local,TIFFIN_DATA_DIR=/tmp/tiffin"
```

## What exists

| Resource | Name | Settings |
| --- | --- | --- |
| Cloud Run service | `tiffin` | 1 vCPU, 512 MiB, 0 to 2 instances (1 in interim mode, below), 40 requests per instance, 300 s request timeout, CPU only during requests |
| Artifact Registry | `tiffin` (Docker) | keeps the 3 newest images, deletes the rest after a day |
| Cloud Storage | `tiffin-<project number>` | private: public access prevention enforced, uniform access, no soft delete; `tmp/` and `_build/` deleted after a day |
| Firestore | database `tiffin`, native mode | separate from the project's `(default)` database |
| Cloud Tasks | `tiffin-stories` | 2 attempts, 2 at a time, 1 per second |
| Secret Manager | `tiffin-sarvam-key` | read only by `tiffin-run` |
| Service accounts | `tiffin-run` | Firestore user on database `tiffin` only; object admin on the bucket; secret reader on the one secret; task enqueuer on the one queue; may sign tasks as `tiffin-tasks` |
| | `tiffin-tasks` | identity Cloud Tasks uses to call the worker; invoker on `tiffin` |
| | `tiffin-build` | log writer; pushes to the `tiffin` repository; reads `_build/` in the bucket |

The service allows unauthenticated requests because it is a public website. `POST /api/worker/story` must check
the identity token itself and accept only `tiffin-tasks`.

## First-time setup

```sh
gcloud services enable firestore.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com cloudtasks.googleapis.com

gcloud artifacts repositories create $REPO --repository-format=docker --location=$REGION
gcloud artifacts repositories set-cleanup-policies $REPO --location=$REGION --policy=infra/ar-cleanup.json --no-dry-run

gcloud storage buckets create gs://$BUCKET --location=$REGION --uniform-bucket-level-access \
  --public-access-prevention --soft-delete-duration=0
gcloud storage buckets update gs://$BUCKET --lifecycle-file=infra/bucket-lifecycle.json
# Only the owner keeps access: drop the editor and viewer defaults so no other workload in the project can read audio.
for b in projectEditor:legacyBucketOwner projectEditor:legacyObjectOwner projectViewer:legacyBucketReader projectViewer:legacyObjectReader; do
  gcloud storage buckets remove-iam-policy-binding gs://$BUCKET --member="${b%%:*}:$PROJECT_ID" --role="roles/storage.${b#*:}" --condition=None
done

gcloud firestore databases create --database=$FIRESTORE_DB --location=$REGION --type=firestore-native

gcloud tasks queues create $QUEUE --location=$REGION --max-attempts=2 --max-concurrent-dispatches=2 \
  --max-dispatches-per-second=1 --min-backoff=10s

# The key goes in through standard input, never as an argument.
grep '^SARVAM_API_KEY=' .env | cut -d= -f2- | tr -d '\r\n' | \
  gcloud secrets create $SECRET --replication-policy=user-managed --locations=$REGION --data-file=-

gcloud iam service-accounts create tiffin-run --display-name="Tiffin app"
gcloud iam service-accounts create tiffin-tasks --display-name="Tiffin task sender"
gcloud iam service-accounts create tiffin-build --display-name="Tiffin image builds"

gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$RUN_SA" --role=roles/datastore.user \
  --condition="expression=resource.name==\"projects/$PROJECT_ID/databases/$FIRESTORE_DB\",title=tiffin-db-only"
gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$BUILD_SA" --role=roles/logging.logWriter --condition=None
gcloud storage buckets add-iam-policy-binding gs://$BUCKET --member="serviceAccount:$RUN_SA" --role=roles/storage.objectAdmin
gcloud storage buckets add-iam-policy-binding gs://$BUCKET --member="serviceAccount:$BUILD_SA" --role=roles/storage.objectViewer \
  --condition="expression=resource.name.startsWith(\"projects/_/buckets/$BUCKET/objects/_build/\"),title=build-source-only"
gcloud secrets add-iam-policy-binding $SECRET --member="serviceAccount:$RUN_SA" --role=roles/secretmanager.secretAccessor
gcloud tasks queues add-iam-policy-binding $QUEUE --location=$REGION --member="serviceAccount:$RUN_SA" --role=roles/cloudtasks.enqueuer
gcloud iam service-accounts add-iam-policy-binding $TASKS_SA --member="serviceAccount:$RUN_SA" --role=roles/iam.serviceAccountUser
gcloud artifacts repositories add-iam-policy-binding $REPO --location=$REGION --member="serviceAccount:$BUILD_SA" --role=roles/artifactregistry.writer
```

First deploy, with the full configuration (later deploys only change the image):

```sh
TAG=$(date +%Y%m%d-%H%M%S)
CLOUDSDK_LIB="$(gcloud info --format='value(installation.sdk_root)')/lib" \
  "$(gcloud info --format='value(basic.python_location)')" -I infra/list-upload.py   # check the upload first
gcloud builds submit . --config=infra/cloudbuild.yaml --ignore-file=infra/gcloudignore --region=$REGION \
  --service-account="projects/$PROJECT_ID/serviceAccounts/$BUILD_SA" --gcs-source-staging-dir="gs://$BUCKET/_build/source" \
  --substitutions="_IMAGE=$IMAGE,_TAG=$TAG"

SALT=$(node -e "process.stdout.write(require('crypto').randomBytes(18).toString('base64url'))")
gcloud run deploy $SERVICE --image=$IMAGE:$TAG --region=$REGION --service-account=$RUN_SA --allow-unauthenticated \
  --min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi --concurrency=40 --timeout=300 --cpu-throttling \
  --set-secrets=SARVAM_API_KEY=$SECRET:latest \
  --set-env-vars="STORE=cloud,SPEND_CAP_CREDITS=100,SPEND_KILL_SWITCH=false,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,FIRESTORE_DATABASE=$FIRESTORE_DB,STORAGE_BUCKET=$BUCKET,TASKS_LOCATION=$REGION,TASKS_QUEUE=$QUEUE,TASKS_SERVICE_ACCOUNT=$TASKS_SA,VISITOR_SALT=$SALT" \
  --labels=app=tiffin
URL=$(gcloud run services describe $SERVICE --region=$REGION --format='value(status.url)')
gcloud run services update $SERVICE --region=$REGION --update-env-vars="WORKER_URL=$URL/api/worker/story"
gcloud run services add-iam-policy-binding $SERVICE --region=$REGION --member="serviceAccount:$TASKS_SA" --role=roles/run.invoker
```

## Deploy

```sh
scripts/deploy.sh [commit]      # default HEAD
```

It exports the commit with `git archive` into a scratch folder, so uncommitted work in the checkout never ships.
There it generates types, runs the type check, tests and build, lists the upload and stops if anything private is in
it, builds in Cloud Build, deploys the image (tagged `<commit>-<time>`) with the existing configuration and requests
`/`, `/listen` and `/api/status`.

Change a setting without a new image, for example the spending cap:

```sh
gcloud run services update $SERVICE --region=$REGION --update-env-vars=SPEND_CAP_CREDITS=300
```

Invite codes (needed only to create a private story, not for `/listen`) should not pass through a command line,
where shell history and gcloud's own log keep them. Make one into a git-ignored file, then paste it into the Cloud
Run console: service `tiffin`, Edit and deploy new revision, Variables, `INVITE_CODES` (several separated by commas).

```sh
node -e "process.stdout.write(require('crypto').randomBytes(9).toString('base64url'))" > .scratch/invite-code.txt
```

Rotate the Sarvam key (new version, then a new revision picks it up):

```sh
grep '^SARVAM_API_KEY=' .env | cut -d= -f2- | tr -d '\r\n' | gcloud secrets versions add $SECRET --data-file=-
gcloud run services update $SERVICE --region=$REGION --update-labels=key-rotated=$(date +%Y%m%d%H%M)
```

## Roll back

```sh
gcloud run revisions list --service=$SERVICE --region=$REGION --limit=5
gcloud run services update-traffic $SERVICE --region=$REGION --to-revisions=<revision>=100
# Back to the newest revision afterwards:
gcloud run services update-traffic $SERVICE --region=$REGION --to-latest
```

## Stop spending

From the mildest to the strongest. Each takes effect within a minute.

```sh
# 1. Refuse every paid Sarvam call; the site stays up and says live features are paused.
gcloud run services update $SERVICE --region=$REGION --update-env-vars=SPEND_KILL_SWITCH=true
#    Undo: --update-env-vars=SPEND_KILL_SWITCH=false

# 2. Stop queued story processing.
gcloud tasks queues pause $QUEUE --location=$REGION          # undo: gcloud tasks queues resume ...

# 3. Take the site off the internet (requests get 403) while keeping everything.
gcloud run services remove-iam-policy-binding $SERVICE --region=$REGION --member=allUsers --role=roles/run.invoker
#    Undo: gcloud run services add-iam-policy-binding $SERVICE --region=$REGION --member=allUsers --role=roles/run.invoker
```

The Sarvam key can also be revoked from the Sarvam dashboard.

## Tear down

Removes everything listed above and nothing else. The APIs stay enabled because other work in the project may use
Cloud Run, Artifact Registry and Cloud Storage; enabled APIs cost nothing.

```sh
gcloud run services delete $SERVICE --region=$REGION --quiet
gcloud tasks queues delete $QUEUE --location=$REGION --quiet
gcloud firestore databases delete --database=$FIRESTORE_DB --quiet
gcloud storage rm --recursive gs://$BUCKET
gcloud artifacts repositories delete $REPO --location=$REGION --quiet
gcloud secrets delete $SECRET --quiet
gcloud projects remove-iam-policy-binding $PROJECT_ID --member="serviceAccount:$RUN_SA" --role=roles/datastore.user --all
gcloud projects remove-iam-policy-binding $PROJECT_ID --member="serviceAccount:$BUILD_SA" --role=roles/logging.logWriter --all
for sa in $RUN_SA $TASKS_SA $BUILD_SA; do gcloud iam service-accounts delete $sa --quiet; done
```

## Cost

Cloud Run bills only while requests run, and scales to zero. Expected use during the hackathon (a few thousand
requests, image builds, a few hundred MB of images and audio, a few thousand Firestore operations) sits inside the
monthly free tiers or costs a few rupees. The upper bound is both instances kept busy around the clock by abusive
traffic: `asia-south1` is a Tier 1 region, so one busy instance (1 vCPU, 0.5 GiB) costs about US$2.20 a day, and
both together about US$4.40 a day, before the free tier. Sarvam spending is limited separately by `SPEND_CAP_CREDITS`.
