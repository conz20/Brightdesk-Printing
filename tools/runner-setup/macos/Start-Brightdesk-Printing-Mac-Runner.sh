#!/usr/bin/env bash
set -Eeuo pipefail

REPOSITORY="conz20/Brightdesk-Printing"
RUNNER_VERSION="2.338.2"
RUNNER_SHA256="25a065af409ffa317ab4d5a3b614dd15fc9c40f2172bc1b35a1b1258e919a388"
RUNNER_ARCHIVE="actions-runner-osx-arm64-${RUNNER_VERSION}.tar.gz"
RUNNER_URL="https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/${RUNNER_ARCHIVE}"
RUNNER_NAME="Brightdesk-Brightdesk-Printing-Mac-ARM64"
RUNNER_LABELS="self-hosted,macOS,ARM64,brightdesk-printing-ci"
RUNNERS_ENDPOINT="repos/${REPOSITORY}/actions/runners?per_page=100"
RUNNER_DIR="${HOME}/.brightdesk-product-ci-runners/Brightdesk-Printing"

fail() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

command -v gh >/dev/null 2>&1 || fail "GitHub CLI (gh) is required. Install it and sign in as conz20."
command -v curl >/dev/null 2>&1 || fail "curl is required."
command -v shasum >/dev/null 2>&1 || fail "shasum is required."
command -v tar >/dev/null 2>&1 || fail "tar is required."

[[ "$(uname -s)" == "Darwin" ]] || fail "This runner setup is for macOS."
[[ "$(uname -m)" == "arm64" ]] || fail "This runner setup expects an Apple Silicon Mac."

gh auth status >/dev/null 2>&1 || fail "GitHub CLI is not signed in. Run gh auth login first."

if ! EXISTING_RUNNER="$(gh api "$RUNNERS_ENDPOINT" --jq ".runners[] | select(.name == \"$RUNNER_NAME\") | [.id, .status, ([.labels[].name] | join(\",\"))] | @tsv")"; then
  fail "Could not check existing Brightdesk Printing runner registrations. Check repository administrator access before continuing."
fi

mkdir -p "$RUNNER_DIR"
cd "$RUNNER_DIR"

if [[ -n "$EXISTING_RUNNER" ]]; then
  if [[ "$EXISTING_RUNNER" == *
  printf 'Downloading the pinned GitHub Actions runner %s...\n' "$RUNNER_VERSION"
  curl --fail --location --silent --show-error "$RUNNER_URL" --output "$RUNNER_ARCHIVE"
  printf '%s  %s\n' "$RUNNER_SHA256" "$RUNNER_ARCHIVE" | shasum -a 256 --check >/dev/null \
    || fail "Runner archive SHA-256 verification failed."
  tar -xzf "$RUNNER_ARCHIVE"
  rm -f "$RUNNER_ARCHIVE"
fi

if [[ ! -f ".runner" ]]; then
  printf 'Requesting a short-lived registration token for %s...\n' "$REPOSITORY"
  REGISTRATION_TOKEN="$(gh api --method POST "repos/$REPOSITORY/actions/runners/registration-token" --jq '.token')"
  [[ -n "$REGISTRATION_TOKEN" ]] || fail "GitHub did not return a runner registration token."

  ./config.sh \
    --url "https://github.com/$REPOSITORY" \
    --token "$REGISTRATION_TOKEN" \
    --name "$RUNNER_NAME" \
    --labels "$RUNNER_LABELS" \
    --unattended \
    --replace
  unset REGISTRATION_TOKEN
else
  printf 'Existing runner configuration found; reusing it.\n'
fi

if pgrep -f "$RUNNER_DIR/bin/Runner.Listener" >/dev/null 2>&1; then
  printf 'The Brightdesk Printing runner already appears to be running.\n'
  exit 0
fi

printf 'Starting the Brightdesk Printing Mac runner...\n'
nohup ./run.sh > runner.log 2>&1 < /dev/null &
RUNNER_PID=$!
printf 'Runner process started (PID %s).\n' "$RUNNER_PID"

for _ in $(seq 1 20); do
  RUNNER_STATE="$(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$RUNNER_NAME\") | .status" 2>/dev/null | head -n 1 || true)"
  if [[ "$RUNNER_STATE" == "online" ]]; then
    printf 'SUCCESS: %s is online and ready for Brightdesk Printing CI.\n' "$RUNNER_NAME"
    exit 0
  fi
  sleep 2
done

printf 'The runner has started but is not yet confirmed online. Recent log:\n'
tail -n 20 runner.log || true
exit 1
\n'* ]]; then
    fail "Multiple registered runners use the name '$RUNNER_NAME'. Review them in GitHub before continuing."
  fi

  IFS=
  printf 'Downloading the pinned GitHub Actions runner %s...\n' "$RUNNER_VERSION"
  curl --fail --location --silent --show-error "$RUNNER_URL" --output "$RUNNER_ARCHIVE"
  printf '%s  %s\n' "$RUNNER_SHA256" "$RUNNER_ARCHIVE" | shasum -a 256 --check >/dev/null \
    || fail "Runner archive SHA-256 verification failed."
  tar -xzf "$RUNNER_ARCHIVE"
  rm -f "$RUNNER_ARCHIVE"
fi

if [[ ! -f ".runner" ]]; then
  printf 'Requesting a short-lived registration token for %s...\n' "$REPOSITORY"
  REGISTRATION_TOKEN="$(gh api --method POST "repos/$REPOSITORY/actions/runners/registration-token" --jq '.token')"
  [[ -n "$REGISTRATION_TOKEN" ]] || fail "GitHub did not return a runner registration token."

  ./config.sh \
    --url "https://github.com/$REPOSITORY" \
    --token "$REGISTRATION_TOKEN" \
    --name "$RUNNER_NAME" \
    --labels "$RUNNER_LABELS" \
    --unattended \
    --replace
  unset REGISTRATION_TOKEN
else
  printf 'Existing runner configuration found; reusing it.\n'
fi

if pgrep -f "$RUNNER_DIR/bin/Runner.Listener" >/dev/null 2>&1; then
  printf 'The Brightdesk Printing runner already appears to be running.\n'
  exit 0
fi

printf 'Starting the Brightdesk Printing Mac runner...\n'
nohup ./run.sh > runner.log 2>&1 < /dev/null &
RUNNER_PID=$!
printf 'Runner process started (PID %s).\n' "$RUNNER_PID"

for _ in $(seq 1 20); do
  RUNNER_STATE="$(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$RUNNER_NAME\") | .status" 2>/dev/null | head -n 1 || true)"
  if [[ "$RUNNER_STATE" == "online" ]]; then
    printf 'SUCCESS: %s is online and ready for Brightdesk Printing CI.\n' "$RUNNER_NAME"
    exit 0
  fi
  sleep 2
done

printf 'The runner has started but is not yet confirmed online. Recent log:\n'
tail -n 20 runner.log || true
exit 1
\t' read -r EXISTING_RUNNER_ID EXISTING_RUNNER_STATUS EXISTING_RUNNER_LABELS <<< "$EXISTING_RUNNER"
  [[ -n "$EXISTING_RUNNER_ID" ]] || fail "GitHub returned incomplete runner registration details."
  [[ ",$EXISTING_RUNNER_LABELS," == *",brightdesk-printing-ci,"* ]] \
    || fail "The existing runner '$RUNNER_NAME' is missing its required brightdesk-printing-ci label. No changes were made."
fi

if [[ -f ".runner" ]]; then
  [[ -n "$EXISTING_RUNNER" ]] \
    || fail "A local runner configuration exists, but GitHub has no matching '$RUNNER_NAME' registration. Review the stale configuration; it was not overwritten."
  printf 'Existing Brightdesk Printing runner registration and dedicated label confirmed; reusing it.\n'
else
  [[ -z "$EXISTING_RUNNER" ]] \
    || fail "Runner '$RUNNER_NAME' is already registered to $REPOSITORY, but this Mac has no existing runner configuration. No existing runner configuration was overwritten; review the registered runner before proceeding."
fi

if [[ ! -x "./run.sh" ]]; then
  printf 'Downloading the pinned GitHub Actions runner %s...\n' "$RUNNER_VERSION"
  curl --fail --location --silent --show-error "$RUNNER_URL" --output "$RUNNER_ARCHIVE"
  printf '%s  %s\n' "$RUNNER_SHA256" "$RUNNER_ARCHIVE" | shasum -a 256 --check >/dev/null \
    || fail "Runner archive SHA-256 verification failed."
  tar -xzf "$RUNNER_ARCHIVE"
  rm -f "$RUNNER_ARCHIVE"
fi

if [[ ! -f ".runner" ]]; then
  printf 'Requesting a short-lived registration token for %s...\n' "$REPOSITORY"
  REGISTRATION_TOKEN="$(gh api --method POST "repos/$REPOSITORY/actions/runners/registration-token" --jq '.token')"
  [[ -n "$REGISTRATION_TOKEN" ]] || fail "GitHub did not return a runner registration token."

  ./config.sh \
    --url "https://github.com/$REPOSITORY" \
    --token "$REGISTRATION_TOKEN" \
    --name "$RUNNER_NAME" \
    --labels "$RUNNER_LABELS" \
    --unattended
  unset REGISTRATION_TOKEN
fi
if pgrep -f "$RUNNER_DIR/bin/Runner.Listener" >/dev/null 2>&1; then
  printf 'The Brightdesk Printing runner already appears to be running.\n'
  exit 0
fi

printf 'Starting the Brightdesk Printing Mac runner...\n'
nohup ./run.sh > runner.log 2>&1 < /dev/null &
RUNNER_PID=$!
printf 'Runner process started (PID %s).\n' "$RUNNER_PID"

for _ in $(seq 1 20); do
  RUNNER_STATE="$(gh api "repos/$REPOSITORY/actions/runners" --jq ".runners[] | select(.name == \"$RUNNER_NAME\") | .status" 2>/dev/null | head -n 1 || true)"
  if [[ "$RUNNER_STATE" == "online" ]]; then
    printf 'SUCCESS: %s is online and ready for Brightdesk Printing CI.\n' "$RUNNER_NAME"
    exit 0
  fi
  sleep 2
done

printf 'The runner has started but is not yet confirmed online. Recent log:\n'
tail -n 20 runner.log || true
exit 1
