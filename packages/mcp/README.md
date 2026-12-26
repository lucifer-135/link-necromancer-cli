# Link Necromancer MCP server

Use this stdio server to check a citation, look for a replacement or scan
links in a workspace. The tools are read-only. They never write files or
apply suggested fixes. Checking URLs can make network requests.

## Connect a client

From the repository root with Node.js 24 and pnpm, run:

```sh
pnpm install
pnpm build
```

For a client that accepts `mcpServers`, add this entry and replace both
absolute paths. The first points to the built server. The second is the
directory you want to scan, which can be a different checkout.

```json
{
  "mcpServers": {
    "link-necromancer": {
      "command": "node",
      "args": ["/path/to/link-necromancer-cli/packages/mcp/dist/server.js"],
      "env": {
        "NECRO_WORKSPACE_ROOT": "/path/to/project"
      }
    }
  }
}
```

Restart the client and list its tools. To check the workspace setting,
call `scan_path` with `{"path":"README.md"}` in a project with that file.

- `NECRO_WORKSPACE_ROOT` must point to an existing directory and takes
  precedence over the client's workspace roots. Omit it if your client
  supplies local roots through `roots/list`. If `scan_path` returns
  `WORKSPACE_ROOT_UNKNOWN`, set the absolute path or open a workspace in
  a client that advertises roots. The server never guesses from its
  working directory.
- `GITHUB_TOKEN` is optional. To authenticate GitHub API calls, pass it
  through your client's environment or secret store. Keep it out of
  shared configuration files.

## Tools

All arguments are strings. Use absolute HTTP or HTTPS URLs without
credentials. Dates accept an ISO 8601 date such as `2025-03-04` or a
date-time with an explicit offset.

| Tool | Required | Optional | Result |
| --- | --- | --- | --- |
| `check_link` | `url` | `linked_at` | A verdict and supporting evidence. Set `linked_at` to when the link was added for historical checks. |
| `resurrect_link` | `url` | `linked_at` | A link report and suggested fixes, when available. |
| `seance` | `url`, `date` | — | A comparison with the Wayback capture nearest that date, or the reason the comparison could not run. |
| `scan_path` | `path` | `changed_since` | Findings for a file or directory within the workspace. A Git ref limits the scan to added or changed lines and untracked files. |


## Errors

When a tool call fails, the result is marked as an error. Its text is a JSON object with a stable `code` and a `message` written for people, so a client can branch on the code instead of matching message text.

| Code | Meaning |
| --- | --- |
| `INVALID_ARGUMENT` | An argument is missing, unknown or not valid. This covers a wrong URL or date too. |
| `WORKSPACE_ROOT_UNKNOWN` | No workspace root is available, or `NECRO_WORKSPACE_ROOT` does not point to an existing directory. Set `NECRO_WORKSPACE_ROOT` or open a workspace in a client that advertises roots. |
| `PATH_OUTSIDE_WORKSPACE` | The path resolves outside the workspace root. Paths must stay inside the workspace. |
| `PATH_NOT_FOUND` | The path does not exist inside the workspace. |
| `NOT_A_GIT_REPO` | `changed_since` was given, but the workspace is not in a Git repository. |
| `UNKNOWN_REF` | `changed_since` does not name a commit in the repository. |
| `LIMIT_EXCEEDED` | A size or count limit was exceeded. See Limits below. |
| `BUSY` | Another `scan_path` call is still running. |
| `CONFIG_INVALID` | `necromancer.config.json` cannot be read or has a wrong value. |
| `TIMEOUT` | The tool did not finish within its deadline. Retrying may succeed. |
| `INTERNAL` | An unexpected error in the server. |

## Limits

Each tool has a deadline. A call that runs past it fails with `TIMEOUT`:

| Tool | Deadline |
| --- | --- |
| `check_link` | 60 seconds |
| `seance` | 60 seconds |
| `resurrect_link` | 90 seconds |
| `scan_path` | 300 seconds |

Other limits:

- Cached link results are kept in memory, up to 5,000 entries. Older entries are evicted when the cache is full.
- One `scan_path` call reads at most 1,000 files and 500 different addresses, and fails with `LIMIT_EXCEEDED` above that.
- One result lists at most 100 findings, with 5 places for each.
- Only one `scan_path` call runs at a time. A call made while another is running fails with `BUSY`.
- `scan_path` only reads files inside the workspace root, and only supported text file types. A single file that is too large is skipped, and the call does not fail.
