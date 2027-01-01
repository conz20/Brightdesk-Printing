#!/usr/bin/env bash
# Fetches the newest installer that a product's own build finished on its main branch.
# usage: fetch-installer.sh <product, such as To-Do> <win|mac|linux> <file ending> <folder>
set -euo pipefail

product=$1 system=$2 ending=$3 folder=$4
repository="repos/conz20/Brightdesk-$product/actions/artifacts"
wanted=$(printf 'brightdesk%s%s' "$product" "$system" | tr -d '-' | tr '[:upper:]' '[:lower:]')
mkdir -p "$folder"

# Only builds of the repository itself count: a copy of it can have a branch called main too.
gh api --paginate "$repository?per_page=100" --jq '.artifacts[]
  | select(.expired | not)
  | select(.workflow_run.head_branch == "main" and .workflow_run.head_repository_id == .workflow_run.repository_id)
  | [.created_at, .id, .workflow_run.head_sha, .name] | @tsv' |
  awk -F '\t' -v wanted="$wanted" '{ name = tolower($4); gsub("-", "", name); if (name == wanted) print }' |
  sort -r >"$folder/found.tsv"
[ -s "$folder/found.tsv" ] || { echo "$product has no finished $system installer." >&2; exit 1; }
IFS=$'\t' read -r made id commit name <"$folder/found.tsv"
echo "$name of $made, commit $commit"

# Only the installer itself has the version in its name.
gh api "$repository/$id/zip" >"$folder/installer.zip"
"$(command -v python3 || command -v python)" - "$folder" "$ending" <<'PYTHON'
import fnmatch, pathlib, shutil, sys, zipfile

folder, ending = pathlib.Path(sys.argv[1]), sys.argv[2]
with zipfile.ZipFile(folder / "installer.zip") as packed:
    for item in packed.infolist():
        name = pathlib.PurePosixPath(item.filename).name
        if fnmatch.fnmatchcase(name, f"[Bb]rightdesk-*[0-9]*.{ending}"):
            with packed.open(item) as source, open(folder / name, "wb") as target:
                shutil.copyfileobj(source, target)
PYTHON
rm "$folder/installer.zip" "$folder/found.tsv"
ls -l "$folder"
