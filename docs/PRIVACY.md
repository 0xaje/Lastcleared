# LastCleared privacy policy

Last updated 22 December 2026

## Where data lives

LastCleared runs on Atlassian Forge. Its application records use Forge storage for your installation. The app does not operate a separate application server or external database. Jira and Confluence content follows the permissions of the destination project or space.

## What the app records

The app stores device baselines, characteristics, limits, changes, question answers, evidence links, reviewer decisions and reasons, reopened reviews, settings and activity history. It also stores links to published records and markers used for monitoring and comment deduplication.

## People and free text

Structured identity fields use Atlassian account IDs. LastCleared looks up display names through Jira for screens and published records. Confluence pages can include reviewer and limit-owner names. Do not enter patient information or personal health data. Text entered in a reason, note or evidence field can be saved and reproduced in reports.

## How the app uses data

The app calculates changes since clearance and supports review, release checks and reporting. The ledger masks restricted issue keys but keeps numeric contributions in the calculation. Monitoring can post comments to Jira. When configured, Confluence can hold baselines, decision records and evidence summaries. Review the permissions on the destination space before publishing.

## Optional agent access

Rovo and MCP actions use the signed-in user’s permissions. When a site admin enables MCP and a user connects an external client, that client can receive tool results such as issue details, totals and review reasons. Review the client’s data handling before connecting. A what-if check saves nothing. A user with issue edit permission can use the draft tool to save an unassessed change. LastCleared does not sell data or use it to train models.

## Personal data reporting and erasure

The scheduled job normally reports stored account IDs to Atlassian weekly. When Atlassian reports a closed account, the app removes it from the reviewer list and replaces its ID with account-closed in structured records, including decisions. This preserves the numbers and reasons. The process does not rewrite free text, published pages, Jira comments or copies held by external clients.

## Logs

Operational logs include counts and error messages. Check diagnostic text for sensitive details before sharing logs.

## Reset and uninstall

Sample reset removes the sample records, including work attached to the sample device, and attempts to delete sample issues. Check failed deletions and remaining Confluence pages separately. Uninstalling does not remove Jira or Confluence content. Forge storage follows [Atlassian’s retention rules](https://developer.atlassian.com/platform/forge/runtime-reference/storage-api/).

## Contact

For questions about this policy, contact lastcleared.support@gmail.com.
