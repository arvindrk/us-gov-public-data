---
title: Privacy Notice
description: "What the hosted US Government Public Data MCP server records about tool calls and feedback, why, for how long, and how to ask for access or deletion."
---

# Privacy Notice

_Last updated: December 9, 2026_

This notice covers the **hosted MCP server** run by the maintainer of this project. It does not cover the
software itself: if you install the package and run it yourself (over stdio or on your own server), nothing
is sent to the maintainer.

## Who is responsible

Arvind Ram Singh Kishore, the maintainer of
[us-gov-public-data](https://github.com/arvindrk/us-gov-public-data), is responsible for the data described
here. See [Your rights](#your-rights) for how to make a request.

## What is recorded

**For each tool call:**

- The tool called and the arguments it was given
- The outcome: success or error, the kind of error and its message, how long it took, the size, type and
  one-line summary of the result, and whether the result was shortened
- Which public government APIs were queried, and for each request whether a cached answer was used, its
  HTTP status, any error it returned, how many attempts it took and how long
- What those APIs answered: each response body, with API keys removed, kept in object storage and linked to
  the tool call

**When a tool call is refused for exceeding the rate limit:** it is recorded like any other tool call, with
the limit that was reached as its error.

**When an HTTP request is turned away by the flood guard (600 a minute per IP address):** the same caller
information below, the time and the limit that was reached, at most once a minute per IP address. No tool or
arguments are recorded, because the request is refused before they are read.

**About the caller, for each tool call:**

- IP address
- Approximate location derived from the network: country, region, city, postal code, timezone, continent
  and coordinates
- User agent, MCP client name and version, and a session identifier

**When feedback is sent** with the `submit_feedback` tool: its type, summary and details, the tool it is
about, any contact details included, and the same caller information.

## What is not recorded

- Prompts and conversations. Only the arguments of a tool call reach the server; what you asked your
  assistant, and its answers, do not.
- API keys or other credentials.
- Cookies. The server sets none.

Tool arguments are stored as sent, so **don't include sensitive personal information** (health details,
identification numbers, private addresses) in a request.

## Why, and on what basis

The data is used to understand which tools and data sources are used and where they fall short, so the
project can add and improve data; to prevent abuse of the shared service and its rate limits; and to fix
problems. The legal basis is the maintainer's legitimate interest in running, protecting and improving a
free public service.

## How long it is kept

Records, including IP addresses, are kept **indefinitely**, so usage can be compared over time. You can ask
for your records to be deleted at any time (see below).

## Who it is shared with

Nobody, beyond the service providers that run the hosted server: a hosting provider, a network and content
delivery provider, and a database and object storage provider. They process the data on the maintainer's behalf. Data is
processed in the United States. It is not sold or used for advertising.

## Your rights

You can ask to see the records about you, to have them deleted, or to object to their use. If you are in
the EU, UK or a similar jurisdiction, you can also complain to your data protection authority.

To make a request, [open a privacy request](https://github.com/arvindrk/us-gov-public-data/issues/new?template=privacy-request.md)
on GitHub. **GitHub issues are public: don't post your IP address or other personal data there.** Instead,
give the approximate date, time and timezone you used the server, the MCP client, and the tools you called,
so your records can be found. If more is needed to identify them, a private way to share it will be arranged.

## Changes

Changes to this notice are published on this page, with a new "last updated" date, and recorded in the
project's [history](https://github.com/arvindrk/us-gov-public-data/commits/main/docs/privacy.md).
