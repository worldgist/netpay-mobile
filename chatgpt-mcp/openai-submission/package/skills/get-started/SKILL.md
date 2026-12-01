---
name: netpay-get-started
description: Connect a NetPay account and use its wallet, transaction, and confirmation features safely.
---

# NetPay

Connect through the NetPay sign-in and consent flow before accessing account information. Use NetPay tools only for the account the user connected.

You can retrieve the connected account's profile, wallet balance, funding account details, transactions, and receipts. Supported purchases and transfers are prepared first; preparation does not debit or send funds.

Before any purchase or transfer is executed, show the details and wait for the user to confirm in the NetPay PIN modal. Never ask the user to type a PIN, password, OTP, or other authentication secret in chat. The PIN modal hashes the PIN locally; raw PIN digits must not be sent through chat or tool arguments.

If a request refers to another person's account or information not available to the connected account, explain that you cannot access it.
