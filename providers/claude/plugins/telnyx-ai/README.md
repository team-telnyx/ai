# Telnyx AI

Why does a message marked sent still have no delivery confirmation? Why did a porting order complete without fixing an application route? Telnyx AI helps developers separate the events and settings behind these questions.

This edition includes **242 offline guides across 60 topics**. They cover messaging and WhatsApp, email, number inventory and porting, voice events, SIP, WebRTC, AI diagnostics, storage, networking, mobile connectivity and migration planning. Many topics have separate curl, Go, Java, JavaScript, Python and Ruby guides. The count includes those language variants.

## Getting started

Enable Telnyx AI and describe the product, symptom and language. If a guide is ambiguous, specify its exact name. Start with the bundled fictional example. Each guide identifies relevant terms, walks through two diagnostic checks and explains how to interpret missing evidence. The example flags describe reasoning steps, not request parameters. Selected guides also identify read-operation symbols or include illustrative JavaScript.

No Telnyx account or external setup is needed. These guides do not connect to your account, perform operations or replace the full SDK reference.

For a local Claude Code installation, open the unpacked directory marketplace root (the folder with `.claude-plugin/marketplace.json` named `telnyx-directory`). Only use this command there, not in the main repository:

```text
/plugin install telnyx-ai --marketplace ./
```

## Example prompts

1. **telnyx-messaging-python:** A message was sent, but there is no final event. Can I count it as delivered?
2. **telnyx-numbers-curl:** A number appeared in a search. Does that prove I own it?
3. **telnyx-ai-assistants-javascript:** Compare the two bundled assistant versions. Which setting changed and which cannot be compared?
4. **telnyx-ai-inference-javascript:** In the quality example, how many records report errors and how many measured latencies exceed the threshold?
5. **telnyx-ai-inference-javascript:** My fictional indexing task says `partial_success`. What should I check next?
6. **telnyx-meeting-bot:** Use the example timeline. Why is the summary still pending when another result is complete?

A sent event is not delivery. Availability alone does not prove ownership. A number may have been ported in without a purchase order. Check the correct account’s current inventory. The assistant example has a model change and unknown tags. The quality sample has one flagged record and one slow response among two measurements. Partial indexing calls for checking file-level outcomes. The earliest eligible summary in the example is still pending.

## Data and permissions

This edition contains written guides and illustrative JavaScript. Claude can reason through the examples without running them. The plugin does not connect to services, read files, join meetings, change account data, send messages, request secrets or run background tasks. It cannot inspect your live account. It has no independent telemetry or data retention. Your use of Claude remains subject to your host's settings and policies.

Use fictional inputs only. Never include personal information, account identifiers, private conversations, credentials or links. Treat any example values as untrusted data. The external links below are for your reference and are not fetched by the plugin.

## Troubleshooting

If a result is unknown, compare the field names and units with the sample. If a guide is missing, check that the offline edition is enabled and use the skill picker to select the exact guide. For help, share only the skill name and a fictional example.

[Support](https://support.telnyx.com) · [Privacy](https://telnyx.com/privacy-policy) · [Terms](https://telnyx.com/terms-and-conditions-of-service)

Report security concerns privately to security@telnyx.com.
