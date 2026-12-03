#!/usr/bin/env bash
# One-time setup so that a push to build/quiz-app publishes the site after the tests pass (.github/workflows/deploy.yml).
#
# Run it once in Google Cloud Shell, in the project folder that has .env.production.local:
#   cd ~/code-orbit- && git pull && bash scripts/setup-github-deploy.sh
# It is safe to run again: it skips what exists and fixes what changed. Run it again after you change
# .env.production.local, so GitHub publishes with the new settings.
#
# It sets up keyless sign-in (Workload Identity Federation): Google accepts short-lived GitHub tokens, but only from
# the repository alimokhtaridz1-stack/code-orbit-, the branch build/quiz-app, the workflow deploy.yml and a push or a
# manual run. No key file, no GitHub secret. It never prints the settings file. It never reads or changes the teacher code.
set -euo pipefail

PROJECT_ID=code-orbit-8545e
PROJECT_NUMBER=175922670367
REPO=alimokhtaridz1-stack/code-orbit-
OWNER=alimokhtaridz1-stack
BRANCH_REF=refs/heads/build/quiz-app
SA_NAME=github-deploy
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
POOL=github
PROVIDER=code-orbit
ENV_SECRET=CODE_ORBIT_ENV_PRODUCTION
TEACHER_SECRET=TEACHER_INVITE_CODE
# The account the quiz server, its triggers, its daily job and its builds run as (2nd-gen functions default).
RUNTIME_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
# The App Engine default account: a functions publish also checks that the deployer may act as it.
APPSPOT_SA="${PROJECT_ID}@appspot.gserviceaccount.com"
ENV_FILE=.env.production.local

ATTRIBUTE_MAPPING="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_owner=assertion.repository_owner,attribute.ref=assertion.ref"
ATTRIBUTE_CONDITION="assertion.repository == '${REPO}' && assertion.repository_owner == '${OWNER}' && assertion.ref == '${BRANCH_REF}' && assertion.job_workflow_ref == '${REPO}/.github/workflows/deploy.yml@${BRANCH_REF}' && assertion.event_name in ['push', 'workflow_dispatch']"

say() { printf '%s\n' "$*"; }
stop() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

command -v gcloud >/dev/null || stop "gcloud is missing. Run this in Google Cloud Shell."
[ -f firebase.json ] || stop "run this in the project folder (cd ~/code-orbit-)."
[ -s "$ENV_FILE" ] || stop "$ENV_FILE is missing or empty in this folder. Put the production settings there first (SETUP.md section 7)."

say "1/6 Project and Google Cloud services"
gcloud config set project "$PROJECT_ID" --quiet >/dev/null
gcloud services enable --project "$PROJECT_ID" \
  iamcredentials.googleapis.com sts.googleapis.com secretmanager.googleapis.com cloudresourcemanager.googleapis.com \
  firebasehosting.googleapis.com cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com eventarc.googleapis.com cloudscheduler.googleapis.com firestore.googleapis.com \
  firebaserules.googleapis.com
say "    services are on"

say "2/6 Service account $SA_NAME"
if gcloud iam service-accounts describe "$SA_EMAIL" --project "$PROJECT_ID" >/dev/null 2>&1; then
  say "    already there"
else
  gcloud iam service-accounts create "$SA_NAME" --project "$PROJECT_ID" --display-name="GitHub deploy" >/dev/null
  say "    created; waiting a moment for Google to see it"
  sleep 15
fi

say "3/6 What the service account may do"
# Project roles for: firebase deploy --only functions,firestore,hosting (2nd-gen functions with Firestore triggers,
# a scheduled function and a secret; Firestore rules, indexes and TTL field settings; Hosting).
ROLES=(
  roles/cloudfunctions.admin              # create and update the functions, and make the quiz calls public
  roles/run.admin                         # 2nd-gen functions are Cloud Run services; set who may call them
  roles/artifactregistry.admin            # function images, and the clean-up policy that --force sets
  roles/cloudbuild.builds.editor          # functions are built with Cloud Build
  roles/eventarc.admin                    # the Firestore triggers rankOnTry and rankOnQuiz
  roles/cloudscheduler.admin              # the daily job that starts cleanupOldTries
  roles/firebasehosting.admin             # publish the website
  roles/firebaserules.admin               # publish firestore.rules
  roles/datastore.indexAdmin              # Firestore indexes and field settings, including the TTL (automatic deletion) ones
  roles/secretmanager.viewer              # see that the teacher code secret exists and which version is latest (never its value)
  roles/serviceusage.serviceUsageConsumer # use and check the Google Cloud services above
  roles/firebase.viewer                   # the Firebase command line reads the project and its web app
)
for role in "${ROLES[@]}"; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:${SA_EMAIL}" --role="$role" \
    --condition=None --quiet >/dev/null
  say "    $role"
done
# Deploying functions means acting as the runtime account and the App Engine default account (the publish checks
# iam.serviceAccounts.actAs on both): allowed on those two accounts only, never project-wide.
for acting_sa in "$RUNTIME_SA" "$APPSPOT_SA"; do
  gcloud iam service-accounts add-iam-policy-binding "$acting_sa" --project "$PROJECT_ID" \
    --member="serviceAccount:${SA_EMAIL}" --role=roles/iam.serviceAccountUser --quiet >/dev/null
done
say "    roles/iam.serviceAccountUser on the runtime account and the App Engine default account only"
# A deploy makes sure the runtime account may read the teacher code: it may manage that one secret only.
# This role could also read or change the code, but the workflow never does: it only lets the deploy keep access right.
if gcloud secrets describe "$TEACHER_SECRET" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets add-iam-policy-binding "$TEACHER_SECRET" --project "$PROJECT_ID" \
    --member="serviceAccount:${SA_EMAIL}" --role=roles/secretmanager.admin --quiet >/dev/null
  say "    roles/secretmanager.admin on the secret $TEACHER_SECRET only"
else
  say "    note: the secret $TEACHER_SECRET does not exist yet. Set the teacher code (SETUP.md 8.1), then run this again."
fi

say "4/6 Keyless sign-in from GitHub (pool $POOL, provider $PROVIDER)"
pool_state=$(gcloud iam workload-identity-pools describe "$POOL" --project "$PROJECT_ID" --location=global --format='value(state)' 2>/dev/null || true)
if [ -z "$pool_state" ]; then
  gcloud iam workload-identity-pools create "$POOL" --project "$PROJECT_ID" --location=global \
    --display-name="GitHub" >/dev/null
  say "    pool created"
elif [ "$pool_state" = "DELETED" ]; then
  gcloud iam workload-identity-pools undelete "$POOL" --project "$PROJECT_ID" --location=global >/dev/null
  say "    pool restored"
else
  say "    pool already there"
fi
provider_state=$(gcloud iam workload-identity-pools providers describe "$PROVIDER" --project "$PROJECT_ID" --location=global \
  --workload-identity-pool="$POOL" --format='value(state)' 2>/dev/null || true)
if [ "$provider_state" = "DELETED" ]; then
  gcloud iam workload-identity-pools providers undelete "$PROVIDER" --project "$PROJECT_ID" --location=global \
    --workload-identity-pool="$POOL" >/dev/null
  provider_state=ACTIVE
fi
if [ -z "$provider_state" ]; then
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --project "$PROJECT_ID" --location=global \
    --workload-identity-pool="$POOL" --display-name="Code Orbit on GitHub" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="$ATTRIBUTE_MAPPING" --attribute-condition="$ATTRIBUTE_CONDITION" >/dev/null
  say "    provider created"
else
  # Re-applies the same rules, so a re-run fixes a changed provider.
  gcloud iam workload-identity-pools providers update-oidc "$PROVIDER" --project "$PROJECT_ID" --location=global \
    --workload-identity-pool="$POOL" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="$ATTRIBUTE_MAPPING" --attribute-condition="$ATTRIBUTE_CONDITION" >/dev/null
  say "    provider already there; rules checked"
fi

say "5/6 Let GitHub runs of $REPO act as $SA_NAME"
gcloud iam service-accounts add-iam-policy-binding "$SA_EMAIL" --project "$PROJECT_ID" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" \
  --role=roles/iam.workloadIdentityUser --quiet >/dev/null
say "    done"

say "6/6 Production settings in Secret Manager ($ENV_SECRET)"
if gcloud secrets describe "$ENV_SECRET" --project "$PROJECT_ID" >/dev/null 2>&1; then
  # Compares without printing: the settings go straight from Secret Manager into cmp.
  if gcloud secrets versions access latest --secret="$ENV_SECRET" --project "$PROJECT_ID" 2>/dev/null | cmp -s - "$ENV_FILE"; then
    say "    already up to date"
  else
    gcloud secrets versions add "$ENV_SECRET" --project "$PROJECT_ID" --data-file="$ENV_FILE" >/dev/null
    say "    new version saved"
  fi
else
  gcloud secrets create "$ENV_SECRET" --project "$PROJECT_ID" --replication-policy=automatic --data-file="$ENV_FILE" >/dev/null
  say "    saved"
fi
gcloud secrets add-iam-policy-binding "$ENV_SECRET" --project "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" --role=roles/secretmanager.secretAccessor --quiet >/dev/null
say "    $SA_NAME may read this one secret"

say "Done. Push to build/quiz-app, and the site updates after the tests pass."
