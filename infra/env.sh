# Source this before any command in infra/README.md:  . infra/env.sh
# Everything is derived from the active gcloud project, so no project id is written in this repo.
export PROJECT_ID="$(gcloud config get-value project 2>/dev/null)"
export PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
export REGION=asia-south1
export SERVICE=tiffin
export REPO=tiffin
export IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/app"
export BUCKET="tiffin-$PROJECT_NUMBER"
export FIRESTORE_DB=tiffin
export QUEUE=tiffin-stories
export SECRET=tiffin-sarvam-key
export RUN_SA="tiffin-run@$PROJECT_ID.iam.gserviceaccount.com"
export TASKS_SA="tiffin-tasks@$PROJECT_ID.iam.gserviceaccount.com"
export BUILD_SA="tiffin-build@$PROJECT_ID.iam.gserviceaccount.com"
