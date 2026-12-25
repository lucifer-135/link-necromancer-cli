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
