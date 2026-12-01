# Submission readiness notes

## Status

This is a local draft ZIP only. It has not been uploaded or submitted. The package metadata, test prompts, and walkthrough are drafts; the test cases have not been executed with a reviewer account.

## Policy blocker

The NetPay MCP implementation can prepare paid airtime, mobile data, electricity, cable TV, and education PIN purchases, and it can prepare transfers between NetPay users. The current [OpenAI plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines/) state that plugins may conduct commerce only for physical goods and that selling digital products or services is not allowed. The implemented purchase features therefore appear incompatible with current directory commerce requirements. The package accurately declares commerce and does not hide these features. Do not submit this draft unless OpenAI confirms eligibility or the product is changed in a way that preserves user and platform policy requirements.

## Information and validation still needed

1. Select the verified OpenAI developer identity and organization that will own the listing. The package does not claim a legal publisher identity.
2. Provide the intended publication countries. No countries have been inferred from the service's regional focus.
3. Provide a reviewer account, sign-in instructions, and stable test data. Keep passwords, PINs, and other credentials outside this ZIP and enter reviewer credentials only in the submission dashboard.
4. Provide an accessible demo recording URL. The walkthrough below is a draft, not a recording.
5. Confirm that the published support, privacy, and terms pages are the correct official URLs and adequately cover the MCP OAuth connection, connected-account data access, tool calls, and service logging.
6. Provide a safe test environment and transaction test data. Do not confirm a live purchase or transfer during testing without explicit authorization and a suitable test account.
7. Run the positive and negative review cases end-to-end after the policy blocker and reviewer setup are resolved. Record actual results; none are claimed here.

## Draft listing text

**Short description:** View your NetPay wallet and prepare transactions.

**Long description:** Connect your NetPay account to view your wallet balance, funding account details, recent transactions, and receipts. You can prepare airtime, mobile data, electricity, cable TV, and education PIN purchases, or prepare a transfer to another NetPay user. Purchases and transfers are executed only after you confirm in the NetPay PIN modal. Never share your PIN in chat.

## Draft review scenarios

The positive and negative prompts and expected behavior are in `plugin.json`. They are derived from the registered MCP tools and source behavior, but are **untested**. For the preparation scenario, supply only reviewer-approved test details and stop before PIN confirmation unless the reviewer account is explicitly safe for transaction testing.

## Draft demo walkthrough

1. Open the NetPay plugin and begin its OAuth connection.
2. Sign in to NetPay and review the consent screen before approving access.
3. Ask for the connected wallet balance and latest transactions; confirm that results are scoped to that account.
4. Ask for funding account details, if configured for the reviewer account.
5. In an approved test environment, prepare a supported purchase and inspect the recipient, amount, and pending confirmation in the NetPay modal.
6. Do not enter a PIN in chat. Confirm only when the reviewer has explicitly approved a transaction in the designated test environment; otherwise end the walkthrough before confirmation.
7. If a safe confirmed test transaction is available, retrieve its transaction details or receipt.
8. Disconnect the account and verify that the connection is revoked.

This is a proposed walkthrough only; it has not been recorded or executed end-to-end.
