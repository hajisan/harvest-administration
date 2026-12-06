#!/usr/bin/env bash
# Sets the Status field of issues in the user-owned GitHub Project.
#
# Usage: set-project-status.sh <status> <issue-number>...
# Env:   GH_TOKEN (classic token with the "project" scope), REPOSITORY (owner/name),
#        PROJECT_OWNER (user login), PROJECT_NUMBER.
# Issues that are not in the project yet are added first.
# GraphQL variables like $login are meant literally, not expanded by the shell.
# shellcheck disable=SC2016
set -euo pipefail

status="$1"
shift
owner="${REPOSITORY%%/*}"
repo="${REPOSITORY#*/}"

project=$(gh api graphql \
  -f login="$PROJECT_OWNER" -F number="$PROJECT_NUMBER" -f query='
  query($login: String!, $number: Int!) {
    user(login: $login) {
      projectV2(number: $number) {
        id
        field(name: "Status") {
          ... on ProjectV2SingleSelectField { id options { id name } }
        }
      }
    }
  }')
project_id=$(jq -r '.data.user.projectV2.id' <<<"$project")
field_id=$(jq -r '.data.user.projectV2.field.id' <<<"$project")
option_id=$(jq -r --arg s "$status" '.data.user.projectV2.field.options[] | select(.name == $s) | .id' <<<"$project")
if [[ -z "$option_id" ]]; then
  echo "::error::Status option '$status' not found in project $PROJECT_NUMBER"
  exit 1
fi

for number in "$@"; do
  if [[ ! "$number" =~ ^[0-9]+$ ]]; then
    echo "::warning::Skipping invalid issue number '$number'"
    continue
  fi

  issue=$(gh api graphql \
    -f owner="$owner" -f repo="$repo" -F number="$number" -f query='
    query($owner: String!, $repo: String!, $number: Int!) {
      repository(owner: $owner, name: $repo) {
        issue(number: $number) {
          id
          projectItems(first: 20) { nodes { id project { id } } }
        }
      }
    }' 2>/dev/null) || { echo "::warning::#$number is not an issue, skipped"; continue; }

  issue_id=$(jq -r '.data.repository.issue.id // empty' <<<"$issue")
  if [[ -z "$issue_id" ]]; then
    echo "::warning::#$number is not an issue, skipped"
    continue
  fi
  item_id=$(jq -r --arg p "$project_id" '.data.repository.issue.projectItems.nodes[] | select(.project.id == $p) | .id' <<<"$issue")

  if [[ -z "$item_id" ]]; then
    item_id=$(gh api graphql -f project="$project_id" -f content="$issue_id" -f query='
      mutation($project: ID!, $content: ID!) {
        addProjectV2ItemById(input: {projectId: $project, contentId: $content}) { item { id } }
      }' --jq '.data.addProjectV2ItemById.item.id')
  fi

  gh api graphql -f project="$project_id" -f item="$item_id" -f field="$field_id" -f option="$option_id" -f query='
    mutation($project: ID!, $item: ID!, $field: ID!, $option: String!) {
      updateProjectV2ItemFieldValue(input: {
        projectId: $project, itemId: $item, fieldId: $field,
        value: {singleSelectOptionId: $option}
      }) { projectV2Item { id } }
    }' >/dev/null
  echo "#$number -> $status"
done
