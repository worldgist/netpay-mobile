# NetPay plugin package draft

This ZIP connects the existing NetPay MCP service to the OpenAI plugin package format. It is a draft package, not an uploaded or submitted plugin.

## Package contents

- `plugin.json`: NetPay listing metadata, draft review scenarios, and release notes.
- `mcp.json`: the public Streamable HTTP MCP endpoint.
- `skills/get-started/SKILL.md`: verified account and PIN-modal usage guidance.
- `assets/`: NetPay logo files referenced by the manifest.
- `SUBMISSION-NOTES.md`: unverified requirements, policy concerns, and a draft walkthrough.

## Known behavior

The MCP service uses NetPay OAuth and exposes account reads, transaction history and receipts, transaction preparation, and an explicit confirmation flow. Purchase and transfer preparation does not debit the wallet. Execution requires confirmation in a NetPay PIN modal; raw PIN digits are not accepted through chat.

## Status

The manifest and package structure are drafts. Review cases have not been run end-to-end with a reviewer account. See `SUBMISSION-NOTES.md` before using this package.
